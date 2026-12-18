const prisma = require('../config/prisma');
const path = require('path');
const fs = require('fs');
const archiver = require('archiver');
const { toResponse } = require('../utils/toResponse');
const { round2 } = require('../utils/money');
const { parseLineQty, computeLineAmount } = require('../utils/lineQty');
const { loadServiceClaimTypesMap, attachClaimTypes } = require('../utils/billingServiceClaimTypes');
const { resolveClaimFilePrice, DIRECT_PATIENT_KEY } = require('../utils/rateVersions');
const { streamFileToResponse, resolveFileStream } = require('../services/fileRetrieval');
const backupService = require('../services/backupService');
const autoSettlement = require('../services/autoSettlement');
const { loadConfig: loadBackupConfig } = require('../utils/backupConfig');
const fccPath = require('../utils/fccBackupPath');
const amountInWords = require('../utils/amountInWords');
const { reserveNextHospitalBillNumber, peekNextHospitalBillNumber } = require('../utils/hospitalBillSequence');
const { CATEGORY_KEYS, inferCategory } = require('../utils/finalBillCategories');
const renderHospitalFinalBillPdf = require('../utils/renderHospitalFinalBillPdf');
const { getUserHospitalId, getReferenceHospitalIds, getUserHospitalScope, getReferenceClaimWhere, claimUnderUserReference } = require('../utils/hospitalScope');
const { referenceClaimWhere, andWhere, applyEffectiveReferenceBy } = require('../utils/referenceVersions');
const { PREAUTH_SECTIONS, sanitizePreAuth } = require('../utils/preauth/fields');
const {
  pickPreAuthForm, describeTemplate, uploadPath, builtInBytes, layoutMatches,
  GIPSA, insurerNeedsTpa, gipsaApplies,
} = require('../utils/preauth/templates');
const { PDFDocument } = require('pdf-lib');
const renderPreAuthPdf = require('../utils/preauth/renderPreAuthPdf');
const { computeClaimDashboardAnalytics } = require('../utils/claimDashboardAnalytics');

// D.O.A is optional. A blank, unparseable, or pre-1970 value is stored as NULL
// rather than a bogus epoch date (e.g. an Excel blank cell that arrives as
// serial 0 → 1899-12-30). The bulk-import path has its own guard in parseDate.
const toAdmitDate = (val) => {
  if (!val) return null;
  const d = new Date(val);
  return (!isNaN(d.getTime()) && d.getFullYear() >= 1970) ? d : null;
};

// Per-claim write/read guard: true if this scoped user may NOT touch `claim`.
// Hospital users → their own hospital only (unchanged). Reference users → any
// hospital under their reference. Office/super users (no scope) → never blocked.
// Direct-patient claims (no hospital) are always off-limits to scoped users.
const claimOutOfScope = async (user, claim) => {
  const uid = getUserHospitalId(user);
  if (uid) return claim.hospitalId !== uid || claim.isDirectPatient;
  if (user?.referenceId) return !(await claimUnderUserReference(user, claim));
  return false;
};

// Claims list / export "Reference" filter (a reference name from the
// dropdown) → claims counted under that reference for their month.
const referenceFilterWhere = async (name) => {
  const master = await prisma.reference.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true, name: true },
  });
  return referenceClaimWhere(master || { name });
};

// Fire-and-forget: when claim(s) are settled, offload their files. The
// on-settled toggle, global enable, and disk-pressure gate are all enforced
// inside backupService.runBackup, so this just checks the toggle then runs.
// `claimId` may be a single id or a Prisma filter like { in: [...] }.
const maybeBackupSettledClaims = (claimId, userId) => {
  loadBackupConfig()
    .then((cfg) => {
      if (!cfg.bool('backup_enabled') || !cfg.bool('backup_trigger_on_settled')) return;
      return backupService.runBackup({
        trigger: 'on_settled',
        triggeredById: userId || null,
        fileFilter: { claimId },
      });
    })
    .catch(() => { /* never block the request on backup */ });
};

// createdBy/updatedBy are cheap (single-row FK join, 2 columns) so we
// include them on every claim response — the UI now shows an audit line
// on the detail page and the list will surface them on hover / export.
const auditorSelect = { select: { id: true, name: true } };

const claimInclude = {
  hospital: {
    select: {
      id: true, name: true, referenceBy: true, isDirect: true,
      address: true, phone: true,
      billingServices: {
        where: { isActive: true },
        include: { slabs: { orderBy: { rangeStart: 'asc' } } },
      },
    },
  },
  insuranceCompany: { select: { id: true, name: true, address: true, mobile: true, statusAutomation: true } },
  tpa: { select: { id: true, name: true, address: true, mobile: true, statusAutomation: true } },
  createdBy: auditorSelect,
  updatedBy: auditorSelect,
  // Lightweight summary of the linked Hospital Final Bill (if any) so the
  // Discharge tab can render the read-only amount + a "View/Edit Bill" link
  // without a separate round trip.
  finalBill: { select: { id: true, billNoFormatted: true, finalAmount: true } },
};

// Lean include used for list views — keeps everything `claimInclude` did
// EXCEPT `hospital.billingServices.slabs`. That nested relation balloons the
// per-row payload (50 claims × N services × M slabs each) and was the main
// reason `/api/claims?page=...` was slow. For super-admin we now compute
// `filePrice` server-side using one batched hospital fetch in `getClaims`.
const claimListInclude = {
  hospital: {
    select: { id: true, name: true, referenceBy: true, isDirect: true, address: true, phone: true },
  },
  insuranceCompany: { select: { id: true, name: true, address: true, mobile: true, statusAutomation: true } },
  tpa: { select: { id: true, name: true, address: true, mobile: true, statusAutomation: true } },
  createdBy: auditorSelect,
  updatedBy: auditorSelect,
};

const claimFullInclude = {
  ...claimInclude,
  documents: true,
  statusHistory: {
    orderBy: { changedAt: 'asc' },
    include: { changedBy: auditorSelect },
  },
};

// Builds the `versionsByHospital` map `resolveClaimFilePrice` expects:
// { [hospitalId]: [{ effectiveFromMonth, billingServices }] }. Fetches every
// HospitalRateVersion for the given hospital ids (each hospital currently has
// exactly one, the base version with effectiveFromMonth=null), filters each
// version's billingServices to active per_claim_slab/percentage rows (the
// only types calculateFilePrice reads — same filter the old flat fetch used),
// and attaches claim-type applicability from the BillingServiceName master.
// Also carries the global Direct Patient price master under
// DIRECT_PATIENT_KEY, which resolveClaimFilePrice uses for direct-patient
// claims in place of their reference hospital's rates.
const buildVersionsByHospital = async (hospitalIds) => {
  const versionsByHospital = {};
  const [versions, svcClaimTypes, directServices] = await Promise.all([
    hospitalIds.length ? prisma.hospitalRateVersion.findMany({
      where: { hospitalId: { in: hospitalIds } },
      select: {
        hospitalId: true,
        effectiveFromMonth: true,
        billingServices: {
          where: { isActive: true, billingType: { in: ['per_claim_slab', 'percentage'] } },
          include: { slabs: { orderBy: { rangeStart: 'asc' } } },
        },
      },
    }) : Promise.resolve([]),
    loadServiceClaimTypesMap(),
    prisma.directPatientBillingService.findMany({
      where: { isActive: true, billingType: { in: ['per_claim_slab', 'percentage'] } },
      include: { slabs: { orderBy: { rangeStart: 'asc' } } },
    }),
  ]);
  versionsByHospital[DIRECT_PATIENT_KEY] = [
    { effectiveFromMonth: null, billingServices: attachClaimTypes(directServices, svcClaimTypes) },
  ];
  for (const v of versions) {
    const billingServices = attachClaimTypes(v.billingServices, svcClaimTypes);
    (versionsByHospital[v.hospitalId] = versionsByHospital[v.hospitalId] || []).push({
      effectiveFromMonth: v.effectiveFromMonth,
      billingServices,
    });
  }
  return versionsByHospital;
};

exports.createClaim = async (req, res) => {
  try {
    const userHospitalId = getUserHospitalId(req.user);
    const isDirectPatient = !userHospitalId && !!req.body.isDirectPatient;
    const hospitalId = userHospitalId || req.body.hospital || null;

    if (!isDirectPatient && !hospitalId) {
      return res.status(400).json({ message: 'Hospital is required (or mark as Direct Patient)' });
    }

    const monthDate = new Date(req.body.month);
    const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const monthEnd = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 23, 59, 59, 999);
    const monthCount = await prisma.claim.count({
      where: { month: { gte: monthStart, lte: monthEnd } },
    });

    const initialStatus = req.body.status || 'admitted';
    const claim = await prisma.claim.create({
      data: {
        monthClaimNo: monthCount + 1,
        status: initialStatus,
        hospitalId,
        isDirectPatient,
        month: new Date(req.body.month),
        patientName: req.body.patientName,
        patientMobile: req.body.patientMobile || '',
        patientAddress: req.body.patientAddress || '',
        doctorName: req.body.doctorName || '',
        claimProcessBy: req.body.claimProcessBy || '',
        claimType: req.body.claimType,
        insuranceCompanyId: req.body.insuranceCompany || null,
        tpaId: req.body.tpa || null,
        policyNo: req.body.policyNo || '',
        policyType: req.body.policyType === 'corporate' ? 'corporate' : 'retail',
        corporateName: req.body.policyType === 'corporate' ? (req.body.corporateName || '') : '',
        employeeId: req.body.policyType === 'corporate' ? (req.body.employeeId || '') : '',
        clientId: req.body.clientId || '',
        ccnNo: req.body.ccnNo || '',
        dateOfAdmit: toAdmitDate(req.body.dateOfAdmit),
        dateOfDischarge: req.body.dateOfDischarge ? new Date(req.body.dateOfDischarge) : null,
        hospitalFinalBill: req.body.hospitalFinalBill || 0,
        mouDiscount: req.body.mouDiscount || 0,
        deduction: req.body.deduction || 0,
        finalApprovalAmount: req.body.finalApprovalAmount || 0,
        finalApprovalDate: req.body.finalApprovalDate ? new Date(req.body.finalApprovalDate) : null,
        fileReceivedDate: req.body.fileReceivedDate ? new Date(req.body.fileReceivedDate) : null,
        submitMode: req.body.submitMode || '',
        courierSubmitDate: req.body.courierSubmitDate ? new Date(req.body.courierSubmitDate) : null,
        onlineSubmitDate: req.body.onlineSubmitDate ? new Date(req.body.onlineSubmitDate) : null,
        courierCompanyName: req.body.courierCompanyName || '',
        podNumber: req.body.podNumber || '',
        settlementAmount: req.body.settlementAmount || 0,
        settlementAmountDeduction: req.body.settlementAmountDeduction || 0,
        mouDiscountOnSettlement: req.body.mouDiscountOnSettlement || 0,
        tds: req.body.tds || 0,
        bankTransferAmount: req.body.bankTransferAmount || 0,
        settlementDate: req.body.settlementDate ? new Date(req.body.settlementDate) : null,
        neftNo: req.body.neftNo || '',
        filePrice: req.body.filePrice || 0,
        treatmentType: req.body.treatmentType || '',
        diagnosis: req.body.diagnosis || '',
        surgeryName: req.body.surgeryName || '',
        preAuth: sanitizePreAuth(req.body.preAuth),
        remarks: req.body.remarks || '',
        rejectedReason: req.body.rejectedReason || '',
        createdById: req.user.id,
        updatedById: req.user.id,
        statusHistory: {
          create: { status: initialStatus, changedById: req.user.id },
        },
      },
      include: claimInclude,
    });
    invalidateDashboardCache();
    res.status(201).json(toResponse(claim));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Whitelist of supported sort options. Anything else falls back to the
// default "latest created first" ordering. Tie-breaker on `id` keeps
// pagination stable when many rows share the primary sort key (e.g. the
// auto-generated bulk-import batch all has the same DOA / month).
const CLAIM_SORT_MAP = {
  srNo_asc:        [{ srNo: 'asc' }],
  srNo_desc:       [{ srNo: 'desc' }],
  doa_asc:         [{ dateOfAdmit: 'asc' }, { id: 'asc' }],
  doa_desc:        [{ dateOfAdmit: 'desc' }, { id: 'desc' }],
  month_asc:       [{ month: 'asc' }, { id: 'asc' }],
  month_desc:      [{ month: 'desc' }, { id: 'desc' }],
  createdAt_asc:   [{ createdAt: 'asc' }],
  createdAt_desc:  [{ createdAt: 'desc' }],
};
const resolveClaimSort = (sortBy) => CLAIM_SORT_MAP[sortBy] || CLAIM_SORT_MAP.createdAt_desc;

exports.getClaims = async (req, res) => {
  try {
    const { hospital, insurance, status, claimType, claimProcessBy, month, dateFrom, dateTo, dateBasis, search, directPatient, reference, isBilled, dashboardFilter, page = 1, limit = 100, skipCount, includeTotals, idsOnly, sortBy } = req.query;
    const where = {};
    const orderBy = resolveClaimSort(sortBy);

    // A parent-hospital admin sees their own + all branch claims (read scope).
    const hospitalScope = await getUserHospitalScope(req.user);
    if (hospitalScope) {
      where.hospitalId = hospitalScope.length === 1 ? hospitalScope[0] : { in: hospitalScope };
      where.isDirectPatient = false;
      // Reference login: only the months each hospital was under them.
      const refWhere = await getReferenceClaimWhere(req.user);
      if (refWhere) andWhere(where, refWhere);
    } else if (directPatient === 'true') {
      where.isDirectPatient = true;
      if (hospital) where.hospitalId = hospital;
    } else if (directPatient === 'false') {
      where.isDirectPatient = false;
      if (hospital) where.hospitalId = hospital;
    } else if (hospital) {
      where.hospitalId = hospital;
    }

    // Reference filter — only meaningful for non-hospital users. Counts each
    // claim under the reference in effect for its month (a hospital's
    // reference can change from a given month, see referenceVersions.js),
    // matching by master id or name case-insensitively. Combines with any
    // hospitalId filter; excludes direct-patient claims (no hospital relation).
    if (reference && !hospitalScope) {
      andWhere(where, await referenceFilterWhere(reference));
    }

    if (insurance) where.insuranceCompanyId = insurance;
    if (status) {
      const statuses = String(status).split(',').map((s) => s.trim()).filter(Boolean);
      if (statuses.length === 1) where.status = statuses[0];
      else if (statuses.length > 1) where.status = { in: statuses };
    }
    if (isBilled === 'true') where.isBilled = true;
    else if (isBilled === 'false') where.isBilled = false;
    if (claimType) {
      const types = String(claimType).split(',').map((t) => t.trim()).filter(Boolean);
      if (types.length === 1) where.claimType = types[0];
      else if (types.length > 1) where.claimType = { in: types };
    }
    if (dashboardFilter) {
      const unpaidClause = [
        { status: { notIn: ['claim_rejected', 'settled', 'billed'] } },
        { settlementDate: null },
        { bankTransferAmount: { lte: 0 } },
      ];
      switch (dashboardFilter) {
        case 'final_approval_file_pending':
          andWhere(where, {
            claimType: { in: ['cashless', 'cashless_anywhere'] },
            fileReceivedDate: null,
            OR: [
              { status: { in: ['discharge_approved', 'claim_settlement_under_process', 'claim_settlement_approved', 'settled', 'billed'] } },
              { finalApprovalDate: { not: null } },
            ],
          });
          break;
        case 'file_not_submitted':
          andWhere(where, {
            status: { not: 'claim_rejected' },
            fileReceivedDate: { not: null },
            courierSubmitDate: null,
            onlineSubmitDate: null,
          });
          break;
        case 'preauth_no_bill':
          andWhere(where, {
            status: { in: ['admitted', 'pre_auth_claim_under_process', 'pre_auth_approved', 'enhancement_submitted', 'enhancement_under_process', 'enhancement_approved'] },
            hospitalFinalBill: { lte: 0 },
          });
          break;
        case 'billed_not_dispatched':
          andWhere(where, {
            AND: [
              ...unpaidClause,
              { hospitalFinalBill: { gt: 0 } },
              { courierSubmitDate: null },
              { onlineSubmitDate: null },
            ],
          });
          break;
        case 'dispatched_approval_pending':
          andWhere(where, {
            AND: [
              ...unpaidClause,
              { OR: [{ courierSubmitDate: { not: null } }, { onlineSubmitDate: { not: null } }] },
              { finalApprovalAmount: { lte: 0 } },
            ],
          });
          break;
        case 'approved_payment_pending':
          andWhere(where, {
            AND: [
              ...unpaidClause,
              { finalApprovalAmount: { gt: 0 } },
            ],
          });
          break;
        case 'journey_billed':
          andWhere(where, { hospitalFinalBill: { gt: 0 } });
          break;
        case 'journey_dispatched':
          andWhere(where, { OR: [{ courierSubmitDate: { not: null } }, { onlineSubmitDate: { not: null } }] });
          break;
        case 'journey_approved':
          andWhere(where, { finalApprovalAmount: { gt: 0 } });
          break;
        case 'journey_paid':
          andWhere(where, {
            status: { not: 'claim_rejected' },
            OR: [
              { status: { in: ['settled', 'billed'] } },
              { settlementDate: { not: null } },
              { bankTransferAmount: { gt: 0 } },
            ],
          });
          break;
        default:
          break;
      }
    }
    // Free-text "Claim Process By" filter — exact match, case-insensitive (the
    // self-learning dropdown feeds back the stored value verbatim).
    if (claimProcessBy) where.claimProcessBy = { equals: claimProcessBy, mode: 'insensitive' };
    if (month) {
      const d = new Date(month);
      where.month = {
        gte: new Date(d.getFullYear(), d.getMonth(), 1),
        lte: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999),
      };
    }
    if (!month && (dateFrom || dateTo)) {
      // The date range filters by admit month (default) or by settlement date,
      // depending on the report's chosen date basis.
      const dateField = dateBasis === 'settlement' ? 'settlementDate' : 'month';
      where[dateField] = {};
      if (dateFrom) {
        const d = new Date(dateFrom);
        d.setHours(0, 0, 0, 0);
        where[dateField].gte = d;
      }
      if (dateTo) {
        const d = new Date(dateTo);
        d.setHours(23, 59, 59, 999);
        where[dateField].lte = d;
      }
    }
    if (search) {
      const searchSr = Number(search);
      where.OR = [
        { patientName: { contains: search, mode: 'insensitive' } },
        { policyNo: { contains: search, mode: 'insensitive' } },
        { ccnNo: { contains: search, mode: 'insensitive' } },
        { clientId: { contains: search, mode: 'insensitive' } },
        { claimProcessBy: { contains: search, mode: 'insensitive' } },
        { hospital: { is: { name: { contains: search, mode: 'insensitive' } } } },
        { hospital: { is: { referenceBy: { contains: search, mode: 'insensitive' } } } },
        { hospital: { is: { reference: { is: { name: { contains: search, mode: 'insensitive' } } } } } },
        ...(Number.isInteger(searchSr) && searchSr > 0 ? [{ srNo: searchSr }] : []),
      ];
    }

    const isSuperAdmin = req.user?.role?.slug === 'super_admin';
    const skipTotal = skipCount === 'true' || skipCount === '1';

    // Lightweight path for the Claims Report bill-mode "select all across all
    // pages" action — returns only IDs for the current filter scope so the
    // client doesn't have to page through 100s of rows.
    if (idsOnly === 'true' || idsOnly === '1') {
      const idRows = await prisma.claim.findMany({
        where,
        select: { id: true },
        orderBy,
      });
      return res.json({ ids: idRows.map((r) => r.id) });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    // Always use the lean include for list queries — including
    // `hospital.billingServices.slabs` per row was joining hundreds of rows
    // per page and dominating response time. File price (super-admin only)
    // is now computed server-side using ONE batched hospital fetch below.
    const findManyP = prisma.claim.findMany({
      where,
      include: claimListInclude,
      orderBy,
      skip,
      take: parseInt(limit),
    });
    const [claims, total] = skipTotal
      ? [await findManyP, null]
      : await Promise.all([findManyP, prisma.claim.count({ where })]);

    await applyEffectiveReferenceBy(claims);
    const claimsData = toResponse(claims);
    const wantTotals = includeTotals === 'true' || includeTotals === '1';

    // Kick off the aggregate sums and the totals-scope priceRows fetch in
    // parallel — neither depends on the rendered page. Previously these
    // ran sequentially after the page query resolved and dominated the
    // Claims Report response time.
    const pageHospitalIds = isSuperAdmin
      ? [...new Set(claimsData.map((c) => c.hospitalId).filter(Boolean))]
      : [];
    const [agg, priceRows] = await Promise.all([
      wantTotals
        ? prisma.claim.aggregate({
            where,
            _sum: { hospitalFinalBill: true, finalApprovalAmount: true, bankTransferAmount: true, settlementAmount: true, tds: true },
          })
        : Promise.resolve(null),
      (wantTotals && isSuperAdmin)
        ? prisma.claim.findMany({
            where,
            select: {
              hospitalId: true,
              isDirectPatient: true,
              claimType: true,
              hospitalFinalBill: true,
              finalApprovalAmount: true,
              // NOTE: settlementAmount intentionally NOT selected here — the
              // pre-existing ternary this replaces never selected it either
              // (so `c.settlementAmount || 0` always resolved to 0 for this
              // totals aggregate). Preserved as-is for base-version
              // faithfulness; fixing that is out of scope for this task.
              month: true,
              filePrice: true,
              filePriceOverridden: true,
            },
          })
        : Promise.resolve(null),
    ]);

    // Union the hospital IDs across page + totals scope and resolve each
    // hospital's rate versions *once* for all of them — used to be one flat
    // billing-services fetch; now grouped per effective-dated version so the
    // resolver can pick the version in effect for each claim's month.
    const allHospitalIds = new Set(pageHospitalIds);
    if (priceRows) {
      for (const r of priceRows) if (r.hospitalId) allHospitalIds.add(r.hospitalId);
    }
    const versionsByHospital = isSuperAdmin ? await buildVersionsByHospital([...allHospitalIds]) : {};

    // For super-admin we need `filePrice` per row so the table column + export
    // can render without pulling billingServices in the row join.
    let stripped;
    if (isSuperAdmin) {
      stripped = claimsData.map((c) => ({
        ...c,
        filePrice: resolveClaimFilePrice(c, versionsByHospital),
      }));
    } else {
      stripped = claimsData.map(({ filePrice, isBilled, hospital, ...rest }) => ({
        ...rest,
        hospital: hospital ? (({ referenceBy, ...h }) => h)(hospital) : hospital,
      }));
    }

    // Aggregate sums for the matching filter scope (NOT the page) drive the
    // Claims Report summary cards. Reuses `agg`, `priceRows`, and
    // `versionsByHospital` computed above.
    let totals = null;
    if (wantTotals && agg) {
      totals = {
        hospitalFinalBill: agg._sum.hospitalFinalBill || 0,
        finalApprovalAmount: agg._sum.finalApprovalAmount || 0,
        bankTransferAmount: agg._sum.bankTransferAmount || 0,
        settlementAmount: agg._sum.settlementAmount || 0,
        tds: agg._sum.tds || 0,
      };
      if (isSuperAdmin && priceRows) {
        let totalFilePrice = 0;
        for (const c of priceRows) {
          totalFilePrice += resolveClaimFilePrice(c, versionsByHospital);
        }
        totals.filePrice = totalFilePrice;
      }
    }

    res.json({
      claims: stripped,
      total,
      page: parseInt(page),
      pages: total === null ? null : Math.ceil(total / parseInt(limit)),
      totals,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getClaim = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({
      where: { id: req.params.id },
      include: claimFullInclude,
    });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    const hospitalScope = await getUserHospitalScope(req.user);
    if (hospitalScope && (!hospitalScope.includes(claim.hospitalId) || claim.isDirectPatient)) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    if (req.user.referenceId && !(await claimUnderUserReference(req.user, claim))) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    await applyEffectiveReferenceBy(claim);

    // Attach each billing service's claim-type applicability (from the master)
    // so the client-side file-price calc can skip services that don't apply to
    // this claim's type. Mirrors the server-side calc used in the claims list.
    if (claim.hospital?.billingServices?.length) {
      const svcClaimTypes = await loadServiceClaimTypesMap();
      claim.hospital.billingServices = attachClaimTypes(claim.hospital.billingServices, svcClaimTypes);
    }

    // Also attach the hospital's rate versions (claimTypes applied the same
    // way as above) so the ClaimDetail live File Price preview can resolve
    // the version in effect for this claim's billing month, instead of
    // always pricing off the flat (current) service list. Direct-patient
    // claims price off the Direct Patient master instead.
    {
      const versionsByHospital = await buildVersionsByHospital(claim.hospitalId ? [claim.hospitalId] : []);
      const versions = versionsByHospital[claim.isDirectPatient ? DIRECT_PATIENT_KEY : claim.hospitalId] || [];
      claim.rateVersions = versions;
      if (claim.hospital) claim.hospital.rateVersions = versions;
    }

    res.json(toResponse(claim));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateClaim = async (req, res) => {
  try {
    // Fetch the claim and (if a status change is requested) the target
    // claim-status row in parallel. They're independent reads — running
    // them sequentially was costing an extra roundtrip per save.
    const wantsStatusChange = !!req.body.status;
    const [claim, targetStatus] = await Promise.all([
      prisma.claim.findUnique({ where: { id: req.params.id } }),
      wantsStatusChange
        ? prisma.claimStatus.findUnique({ where: { slug: req.body.status } })
        : Promise.resolve(null),
    ]);
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only update your own hospital's claims" });
    }

    // Only super admin can set super-admin-only statuses (e.g. 'billed').
    if (wantsStatusChange && targetStatus?.superAdminOnly && req.user?.role?.slug !== 'super_admin') {
      return res.status(403).json({ message: 'You do not have permission to set this status' });
    }

    const data = { updatedById: req.user.id };
    const dateFields = ['dateOfAdmit', 'dateOfDischarge', 'finalApprovalDate', 'fileReceivedDate', 'courierSubmitDate', 'onlineSubmitDate', 'settlementDate', 'month'];
    const allowed = [
      'status', 'patientName', 'patientMobile', 'patientAddress', 'doctorName', 'claimProcessBy', 'claimType',
      'policyNo', 'policyType', 'corporateName', 'employeeId', 'clientId', 'ccnNo', 'hospitalFinalBill', 'isHospitalBillGeneratedByUs', 'mouDiscount',
      'deduction', 'finalApprovalAmount', 'fileReceivedDate', 'submitMode',
      'courierSubmitDate', 'onlineSubmitDate', 'courierCompanyName', 'podNumber',
      'settlementAmount', 'settlementAmountDeduction', 'mouDiscountOnSettlement',
      'tds', 'tdsOverridden', 'bankTransferAmount', 'settlementDate', 'neftNo', 'filePrice', 'filePriceOverridden',
      'treatmentType', 'diagnosis', 'surgeryName',
      'remarks', 'rejectedReason', 'finalApprovalDate', 'dateOfDischarge', 'dateOfAdmit', 'month',
    ];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        data[key] = dateFields.includes(key)
          ? (req.body[key] ? new Date(req.body[key]) : null)
          : req.body[key];
      }
    }
    // dateOfAdmit is optional but must never persist a bogus pre-1970 epoch date.
    if (data.dateOfAdmit && data.dateOfAdmit.getFullYear() < 1970) data.dateOfAdmit = null;
    // Once generated-by-us is on, hospitalFinalBill is derived from the linked
    // HospitalFinalBill (only hospitalFinalBillController may set it then) —
    // ignore any value sent through this generic endpoint to avoid clobbering it.
    const willBeGeneratedByUs = data.isHospitalBillGeneratedByUs !== undefined
      ? data.isHospitalBillGeneratedByUs
      : claim.isHospitalBillGeneratedByUs;
    if (willBeGeneratedByUs) delete data.hospitalFinalBill;
    if (req.body.preAuth !== undefined) data.preAuth = sanitizePreAuth(req.body.preAuth);
    if (req.body.insuranceCompany !== undefined) data.insuranceCompanyId = req.body.insuranceCompany || null;
    if (req.body.tpa !== undefined) data.tpaId = req.body.tpa || null;
    if (req.body.isDirectPatient !== undefined) {
      data.isDirectPatient = !!req.body.isDirectPatient;
    }
    if (req.body.hospital !== undefined) {
      data.hospitalId = req.body.hospital || null;
    }

    // Auto-set settlementDate when transitioning to settled
    if (data.status === 'settled' && !data.settlementDate && !claim.settlementDate) {
      data.settlementDate = new Date();
    }

    const statusChanged = data.status && data.status !== claim.status;
    if (statusChanged) {
      data.statusHistory = {
        create: { status: data.status, changedById: req.user.id },
      };
    }

    const updated = await prisma.claim.update({
      where: { id: req.params.id },
      data,
      include: claimInclude,
    });
    invalidateDashboardCache();

    // On completion, offload this claim's files (fire-and-forget; respects the
    // global enable + on-settled toggle + disk-pressure gate inside runBackup).
    if (statusChanged && updated.status === 'settled') {
      maybeBackupSettledClaims(updated.id, req.user.id);
      autoSettlement.trigger(updated.id);
    }

    res.json(toResponse(updated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── Status-journey corrections ───────────────────────────────────────────────
// Lets an editor fix an accidental status change: remove a wrong entry from the
// Status Journey, or change which status a journey step represents. After either
// operation the claim's live `status` is re-synced to the most recent remaining
// history entry, so the header badge and the "Current" pill always agree.
const resyncClaimStatus = async (claimId) => {
  const remaining = await prisma.claimStatusHistory.findMany({
    where: { claimId },
    orderBy: { changedAt: 'asc' },
  });
  if (remaining.length) {
    const current = remaining[remaining.length - 1];
    await prisma.claim.update({ where: { id: claimId }, data: { status: current.status } });
    invalidateDashboardCache();
  }
  return remaining;
};

// Shared guard: fetch the claim + its history, enforce hospital scope, and
// locate the target history entry. Returns { claim, entry } or sends the error.
const loadClaimHistoryEntry = async (req, res) => {
  const { id, historyId } = req.params;
  const claim = await prisma.claim.findUnique({
    where: { id },
    include: { statusHistory: true },
  });
  if (!claim) { res.status(404).json({ message: 'Claim not found' }); return null; }

  if (await claimOutOfScope(req.user, claim)) {
    res.status(403).json({ message: "You can only edit your own hospital's claims" });
    return null;
  }

  const entry = claim.statusHistory.find((h) => h.id === historyId);
  if (!entry) { res.status(404).json({ message: 'Status entry not found' }); return null; }
  return { claim, entry };
};

exports.deleteStatusHistory = async (req, res) => {
  try {
    const loaded = await loadClaimHistoryEntry(req, res);
    if (!loaded) return;
    const { id } = req.params;
    const { claim } = loaded;

    // Always keep at least one entry so every claim has a status trail.
    if (claim.statusHistory.length <= 1) {
      return res.status(400).json({ message: 'Cannot remove the only status entry' });
    }

    await prisma.claimStatusHistory.delete({ where: { id: req.params.historyId } });
    await resyncClaimStatus(id);

    const updated = await prisma.claim.findUnique({ where: { id }, include: claimFullInclude });
    res.json(toResponse(updated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateStatusHistory = async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ message: 'status is required' });

    const loaded = await loadClaimHistoryEntry(req, res);
    if (!loaded) return;
    const { id } = req.params;

    // Only allow slugs that actually exist in the status master.
    const statusExists = await prisma.claimStatus.findUnique({ where: { slug: status } });
    if (!statusExists) return res.status(400).json({ message: 'Unknown status' });

    await prisma.claimStatusHistory.update({
      where: { id: req.params.historyId },
      data: { status },
    });
    await resyncClaimStatus(id);

    const updated = await prisma.claim.findUnique({ where: { id }, include: claimFullInclude });
    res.json(toResponse(updated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.uploadDocuments = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only upload to your own hospital's claims" });
    }

    const category = req.body.category || 'other';
    const overwrite = req.body.overwrite === 'true' || req.body.overwrite === true;

    // Overwrite = replace, not append: drop every existing document in this
    // category (file on disk + any offloaded remote copy) before the new
    // upload lands, same cleanup exports.deleteDocument does for a single doc.
    if (overwrite) {
      const existing = await prisma.claimDocument.findMany({
        where: { claimId: req.params.id, category },
      });
      if (existing.length) {
        for (const doc of existing) {
          if (fs.existsSync(doc.filePath)) fs.unlinkSync(doc.filePath);
          backupService.deleteRemoteCopies('claim_document', doc.id).catch(() => {});
        }
        await prisma.claimDocument.deleteMany({ where: { id: { in: existing.map((d) => d.id) } } });
      }
    }

    await prisma.claimDocument.createMany({
      data: req.files.map((file) => ({
        claimId: req.params.id,
        fileName: file.filename,
        originalName: file.originalname,
        filePath: file.path,
        fileType: file.mimetype,
        fileSize: file.size,
        category,
      })),
    });

    await prisma.claim.update({ where: { id: req.params.id }, data: { updatedById: req.user.id } });

    // Settlement letter just uploaded on a settled claim → WhatsApp it.
    if (category === 'settlement_proof') autoSettlement.trigger(req.params.id);

    const updated = await prisma.claim.findUnique({
      where: { id: req.params.id },
      include: claimFullInclude,
    });
    res.json(toResponse(updated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deleteDocument = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only manage your own hospital's claims" });
    }

    const doc = await prisma.claimDocument.findFirst({
      where: { id: req.params.docId, claimId: req.params.id },
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    if (fs.existsSync(doc.filePath)) fs.unlinkSync(doc.filePath);
    await prisma.claimDocument.delete({ where: { id: req.params.docId } });
    // Remove any offloaded remote copies + their location rows (fire-and-forget).
    backupService.deleteRemoteCopies('claim_document', doc.id).catch(() => {});
    res.json({ message: 'Document deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Stream a claim document to the browser, whether it's on local disk or has
// been offloaded to a remote backup server. Supports HTTP Range and a
// `?download=1` flag (attachment, no deletion / no sync-state change).
exports.streamDocument = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only access your own hospital's claims" });
    }

    const doc = await prisma.claimDocument.findFirst({
      where: { id: req.params.docId, claimId: req.params.id },
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    return streamFileToResponse(req, res, {
      record: doc,
      sourceType: 'claim_document',
      download: req.query.download === '1' || req.query.download === 'true',
    });
  } catch (error) {
    if (!res.headersSent) res.status(500).json({ message: 'Server error', error: error.message });
  }
};

const removeClaimFiles = (filePaths) => {
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  for (const filePath of filePaths) {
    if (!filePath) continue;
    const abs = path.isAbsolute(filePath) ? filePath : path.join(uploadsDir, path.basename(filePath));
    try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch { /* ignore */ }
  }
};

exports.deleteClaim = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only delete your own hospital's claims" });
    }

    const docs = await prisma.claimDocument.findMany({
      where: { claimId: claim.id },
      select: { id: true, filePath: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.documentSubmission.updateMany({ where: { claimId: claim.id }, data: { claimId: null } });
      await tx.notification.deleteMany({ where: { type: 'claim', referenceId: claim.id } });
      await tx.claim.delete({ where: { id: claim.id } });
    });

    removeClaimFiles(docs.map(d => d.filePath));
    // Sweep any offloaded remote copies + orphan location rows (polymorphic — no FK cascade).
    for (const d of docs) backupService.deleteRemoteCopies('claim_document', d.id).catch(() => {});
    invalidateDashboardCache();
    res.json({ message: 'Claim deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deleteAllClaims = async (req, res) => {
  try {
    if (req.body?.confirm !== 'DELETE_ALL') {
      return res.status(400).json({ message: 'Confirmation required' });
    }

    const userHospitalId = getUserHospitalId(req.user);
    const where = {};
    if (userHospitalId) {
      where.hospitalId = userHospitalId;
      where.isDirectPatient = false;
    } else if (req.user.referenceId) {
      where.hospitalId = { in: await getReferenceHospitalIds(req.user) };
      where.isDirectPatient = false;
      andWhere(where, await getReferenceClaimWhere(req.user));
    }

    const isSuperAdmin = req.user?.role?.slug === 'super_admin';

    const targets = await prisma.claim.findMany({ where, select: { id: true } });
    if (targets.length === 0) {
      return res.json({ message: 'No claims to delete', count: 0 });
    }
    const ids = targets.map(t => t.id);

    const docs = await prisma.claimDocument.findMany({
      where: { claimId: { in: ids } },
      select: { id: true, filePath: true },
    });

    const result = await prisma.$transaction(async (tx) => {
      await tx.documentSubmission.updateMany({
        where: { claimId: { in: ids } },
        data: { claimId: null },
      });
      await tx.notification.deleteMany({
        where: { type: 'claim', referenceId: { in: ids } },
      });
      const deleted = await tx.claim.deleteMany({ where: { id: { in: ids } } });

      // Reset sr_no autoincrement only on a true full wipe.
      if (isSuperAdmin && !userHospitalId) {
        const remaining = await tx.claim.count();
        if (remaining === 0) {
          await tx.$executeRawUnsafe(
            `SELECT setval(pg_get_serial_sequence('claims', 'sr_no'), 1, false)`
          );
        }
      }
      return deleted.count;
    });

    removeClaimFiles(docs.map(d => d.filePath));
    for (const d of docs) backupService.deleteRemoteCopies('claim_document', d.id).catch(() => {});
    invalidateDashboardCache();
    res.json({ message: `${result} claim(s) deleted`, count: result });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.bulkUpdateStatus = async (req, res) => {
  try {
    if (req.user?.role?.slug !== 'super_admin') {
      return res.status(403).json({ message: 'Only super admin can bulk-update claim status' });
    }
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || !ids.length || !status) {
      return res.status(400).json({ message: 'ids (array) and status are required' });
    }
    const targetStatus = await prisma.claimStatus.findUnique({ where: { slug: status } });
    if (!targetStatus) return res.status(400).json({ message: 'Invalid status' });
    if (targetStatus.superAdminOnly && req.user?.role?.slug !== 'super_admin') {
      return res.status(403).json({ message: 'You do not have permission to set this status' });
    }
    const claimsToUpdate = await prisma.claim.findMany({
      where: { id: { in: ids }, status: { not: status } },
      select: { id: true },
    });
    const { count } = await prisma.claim.updateMany({
      where: { id: { in: ids } },
      data: { status, updatedById: req.user.id },
    });
    if (claimsToUpdate.length > 0) {
      await prisma.claimStatusHistory.createMany({
        data: claimsToUpdate.map(c => ({
          claimId: c.id,
          status,
          changedById: req.user.id,
        })),
      });
      if (status === 'settled') {
        maybeBackupSettledClaims({ in: claimsToUpdate.map(c => c.id) }, req.user.id);
        autoSettlement.trigger(claimsToUpdate.map(c => c.id));
      }
    }
    invalidateDashboardCache();
    res.json({ message: `${count} claims updated to "${status}"`, count });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── Bulk Import ───────────────────────────────────────────────────────────

const CLAIM_TYPES = ['cashless', 'cashless_anywhere', 'reimbursement', 'grievance'];
const SUBMIT_MODES = ['', 'courier', 'online'];

// Treat placeholders ("-", "—", "N/A", "NA", "null", "0", "0.00") as blank.
// "0" comes up constantly in Excel exports where empty cells were filled with zeros.
// Safe to treat as blank here: only text fields use cleanCell — amounts go through parseNum.
const PLACEHOLDER_RE = /^(-+|—+|n\/a|na|null|none|n\.a\.?|0+(\.0+)?)$/i;
const cleanCell = (val) => {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
};

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

// Reject dates before this year. A blank Excel date cell can reach us as serial
// 0, which XLSX renders as 1899-12-30 (and 1/2 as 1900-01-…). No real claim date
// is that old, so any pre-1970 value is treated as blank rather than saving a
// bogus 1899/1900 date. Keeps blank imports blank.
const MIN_DATE_YEAR = 1970;
const parseDate = (val) => {
  // Every successful parse funnels through here so a bogus epoch date can never
  // slip past, regardless of which format branch produced it.
  const sane = (d) => (d && !isNaN(d.getTime()) && d.getFullYear() >= MIN_DATE_YEAR) ? d : null;

  if (val === undefined || val === null || val === '') return null;
  if (val instanceof Date) return sane(val);

  // Excel serial date number
  if (typeof val === 'number' && val > 25569) {
    return sane(new Date(Math.round((val - 25569) * 86400 * 1000)));
  }

  const s = cleanCell(val);
  if (!s) return null;

  // Excel serial date number stored as text (e.g. "44186" or "44186.00")
  if (/^\d{5,}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 25569) {
      const d = sane(new Date(Math.round((n - 25569) * 86400 * 1000)));
      if (d) return d;
    }
  }

  // Mon-YY / Mon-YYYY  (e.g. "Dec-20")
  const monMatch = s.match(/^([A-Za-z]{3,9})[\/\-.\s](\d{2,4})$/);
  if (monMatch) {
    const [, monStr, yyyy] = monMatch;
    const mIdx = MONTHS[monStr.slice(0, 3).toLowerCase()];
    if (mIdx !== undefined) {
      const year = yyyy.length === 2 ? 2000 + Number(yyyy) : Number(yyyy);
      return sane(new Date(year, mIdx, 1));
    }
  }

  // DD/MM/YYYY  or  MM/DD/YYYY (auto-detect)
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let [, a, b, yyyy] = m;
    if (yyyy.length === 2) yyyy = '20' + yyyy;
    let day = Number(a), month = Number(b);
    // Heuristic: if part 1 > 12 → DD/MM; if part 2 > 12 → MM/DD
    if (day > 12 && month <= 12) {
      // DD/MM
    } else if (month > 12 && day <= 12) {
      [day, month] = [month, day]; // swap
    }
    // Reject placeholder/invalid dates (e.g. "1/0/00")
    if (!day || !month || day > 31 || month > 12) return null;
    const d = new Date(Number(yyyy), month - 1, day);
    if (isNaN(d.getTime()) || d.getMonth() !== month - 1) return null;
    return sane(d);
  }

  return sane(new Date(s));
};

const parseNum = (val) => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return val;
  const cleaned = String(val).replace(/[,\s₹$]/g, '').replace(/^-+$/, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return isNaN(n) ? 0 : n;
};

const norm = (s) => String(s || '').trim().toLowerCase();

// A Status cell on import can arrive as the slug ("discharge_approved"), the
// human label ("Discharge Approved"), or a spaced/hyphenated variant of either
// — the claims export writes `slug.replace(/_/g,' ')` and operators paste the
// label straight from the UI. Collapse spaces/hyphens to underscores so all of
// those forms compare equal to a slug.
const slugifyStatus = (val) => norm(val).replace(/[\s-]+/g, '_');

// Build a resolver mapping any of those forms back to the canonical status row.
// Slug forms are registered first so they win on the (rare) collision where one
// status's label normalises to another's slug.
const buildStatusResolver = (statusList) => {
  const map = new Map(); // normalized key → status row
  const add = (k, s) => { if (k && !map.has(k)) map.set(k, s); };
  for (const s of statusList) { add(norm(s.slug), s); add(slugifyStatus(s.slug), s); }
  for (const s of statusList) { add(norm(s.label), s); add(slugifyStatus(s.label), s); }
  return (val) => {
    const n = norm(val);
    if (!n) return null;
    return map.get(n) || map.get(slugifyStatus(val)) || null;
  };
};
exports.slugifyStatus = slugifyStatus;
exports.buildStatusResolver = buildStatusResolver;

// Canonicalise a company / hospital name for tolerant matching:
//   - lowercase
//   - strip punctuation
//   - drop common business suffixes ("limited", "ltd", "co", "company", "private", "pvt", etc.)
// "Care Health Insurance Co. Ltd"  →  "care health insurance"
// "CARE HEALTH INSURANCE LIMITED"  →  "care health insurance"
const STOPWORDS = new Set([
  'ltd', 'limited', 'pvt', 'private', 'co', 'company', 'corp', 'corporation',
  'inc', 'incorporated', 'the', 'and', 'of', '&',
]);
const canonical = (s) => {
  if (!s) return '';
  return String(s)
    .toLowerCase()
    .replace(/[.,()/\-_'"]/g, ' ')
    .split(/\s+/)
    .filter(w => w && !STOPWORDS.has(w))
    .join(' ');
};

// Suggest closest matches by word-overlap; used in import error messages.
const suggestMatches = (input, list, limit = 3) => {
  const target = norm(input);
  if (!target) return [];
  const targetWords = target.split(/\s+/).filter(w => w.length > 2);
  const scored = list.map(item => {
    const name = item.name || '';
    const n = norm(name);
    if (!n) return { name, score: 0 };
    if (n === target) return { name, score: 1000 };
    if (n.includes(target) || target.includes(n)) return { name, score: 500 };
    const overlap = targetWords.filter(w => n.includes(w)).length;
    return { name, score: overlap * 10 };
  });
  return scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(s => s.name);
};

exports.importClaims = async (req, res) => {
  try {
    const { rows, autoCreateMasters, allowDuplicates, updateExisting } = req.body;
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ message: 'rows (non-empty array) is required' });
    }
    if (rows.length > 2000) {
      return res.status(400).json({ message: 'Maximum 2000 rows per import' });
    }
    const isSuperAdminFlag = req.user?.role?.slug === 'super_admin';
    const shouldAutoCreate = !!autoCreateMasters && isSuperAdminFlag;
    // Opt-in toggle (super-admin only) to skip the CCN + name/hospital/date
    // duplicate checks. Used when re-importing the failed-rows export after
    // fixing data, where the original imports are already in the DB.
    const shouldAllowDuplicates = !!allowDuplicates && isSuperAdminFlag;
    // Opt-in toggle (super-admin only): when a row's SR No already exists,
    // UPDATE that claim with the row's data instead of rejecting it as
    // "already exists". Lets an operator re-import a corrected export to push
    // edits back into existing claims.
    const shouldUpdateExisting = !!updateExisting && isSuperAdminFlag;

    // Resolve hospital/insurance/TPA by name (case-insensitive). Pre-load lookups once.
    let [hospitals, insurers, tpas, statuses] = await Promise.all([
      prisma.hospital.findMany({ select: { id: true, name: true, isActive: true, referenceBy: true, referenceVersions: { select: { referenceBy: true } } } }),
      prisma.insuranceCompany.findMany({ select: { id: true, name: true, isActive: true } }),
      prisma.tPA.findMany({ select: { id: true, name: true, isActive: true } }),
      prisma.claimStatus.findMany({ select: { slug: true, label: true, superAdminOnly: true } }),
    ]);

    // ── Auto-create missing masters (super-admin opt-in) ───────────────
    const autoCreated = { hospitals: [], insurers: [], tpas: [], statuses: [] };
    if (shouldAutoCreate) {
      const existingHospCanon  = new Set(hospitals.map(h => canonical(h.name)).filter(Boolean));
      const existingInsCanon   = new Set(insurers.map(i  => canonical(i.name)).filter(Boolean));
      const existingTpaCanon   = new Set(tpas.map(t  => canonical(t.name)).filter(Boolean));
      const existingHospNorm   = new Set(hospitals.map(h => norm(h.name)));
      const existingInsNorm    = new Set(insurers.map(i  => norm(i.name)));
      const existingTpaNorm    = new Set(tpas.map(t  => norm(t.name)));

      const newHosp = new Map(); // canonical → original-case name
      const newIns  = new Map();
      const newTpa  = new Map();
      for (const r of rows) {
        const hName = cleanCell(r?.hospital);
        if (hName) {
          const c = canonical(hName);
          if (!existingHospNorm.has(norm(hName)) && (!c || !existingHospCanon.has(c)) && !newHosp.has(c || norm(hName))) {
            newHosp.set(c || norm(hName), hName);
          }
        }
        const iName = cleanCell(r?.insuranceCompany);
        if (iName) {
          const c = canonical(iName);
          if (!existingInsNorm.has(norm(iName)) && (!c || !existingInsCanon.has(c)) && !newIns.has(c || norm(iName))) {
            newIns.set(c || norm(iName), iName);
          }
        }
        const tName = cleanCell(r?.tpa);
        if (tName) {
          const c = canonical(tName);
          if (!existingTpaNorm.has(norm(tName)) && (!c || !existingTpaCanon.has(c)) && !newTpa.has(c || norm(tName))) {
            newTpa.set(c || norm(tName), tName);
          }
        }
      }
      if (newHosp.size) {
        const names = [...newHosp.values()];
        await prisma.hospital.createMany({ data: names.map(name => ({ name })), skipDuplicates: true });
        const created = await prisma.hospital.findMany({
          where: { name: { in: names } },
          select: { id: true, name: true, isActive: true, referenceBy: true, referenceVersions: { select: { referenceBy: true } } },
        });
        hospitals = hospitals.concat(created);
        autoCreated.hospitals = created.map(c => c.name);
      }
      if (newIns.size) {
        const names = [...newIns.values()];
        await prisma.insuranceCompany.createMany({ data: names.map(name => ({ name })), skipDuplicates: true });
        const created = await prisma.insuranceCompany.findMany({
          where: { name: { in: names } },
          select: { id: true, name: true, isActive: true },
        });
        insurers = insurers.concat(created);
        autoCreated.insurers = created.map(c => c.name);
      }
      if (newTpa.size) {
        const names = [...newTpa.values()];
        await prisma.tPA.createMany({ data: names.map(name => ({ name })), skipDuplicates: true });
        const created = await prisma.tPA.findMany({
          where: { name: { in: names } },
          select: { id: true, name: true, isActive: true },
        });
        tpas = tpas.concat(created);
        autoCreated.tpas = created.map(c => c.name);
      }
      // Claim statuses — slugs unknown in the master are created on the fly
      // so re-importing exports that carry custom workflow stages (e.g.
      // "pre-auth_approved", "claim_under_process") doesn't bounce on
      // validation. We snapshot a sensible label + color and let the operator
      // tune them in the Claim Status master afterwards.
      // Resolve against existing statuses first (by slug, label, or spaced
      // variant) so a cell like "Discharge Approved" maps to the existing
      // `discharge_approved` rather than spawning a malformed duplicate slug.
      const resolveExisting = buildStatusResolver(statuses);
      const newStatuses = new Map(); // slug → label
      for (const r of rows) {
        const raw = cleanCell(r?.status);
        if (!raw || resolveExisting(raw)) continue;
        const slug = slugifyStatus(raw);
        if (slug && !newStatuses.has(slug)) {
          // Title-case the original input for the label (e.g. "pre-auth_approved" → "Pre-Auth Approved").
          const label = String(raw).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
            .replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
          newStatuses.set(slug, label || slug);
        }
      }
      if (newStatuses.size) {
        // Place new statuses after the existing ones so existing dashboards
        // don't reorder unexpectedly.
        const startOrder = await prisma.claimStatus.count();
        const data = [...newStatuses.entries()].map(([slug, label], i) => ({
          slug, label, color: 'gray', order: startOrder + i + 1, isActive: true,
        }));
        await prisma.claimStatus.createMany({ data, skipDuplicates: true });
        const created = await prisma.claimStatus.findMany({
          where: { slug: { in: [...newStatuses.keys()] } },
          select: { slug: true, label: true, superAdminOnly: true },
        });
        statuses = statuses.concat(created);
        autoCreated.statuses = created.map(c => c.slug);
      }
    }
    const hospitalMap = new Map(hospitals.map(h => [norm(h.name), h]));
    const insurerMap  = new Map(insurers.map(i => [norm(i.name), i]));
    const tpaMap      = new Map(tpas.map(t => [norm(t.name), t]));
    const resolveStatus = buildStatusResolver(statuses);
    // Canonical fallback maps — only register names whose canonical form is unique.
    const buildCanonicalMap = (list) => {
      const counts = new Map();
      list.forEach(x => {
        const c = canonical(x.name);
        if (c) counts.set(c, (counts.get(c) || 0) + 1);
      });
      const map = new Map();
      list.forEach(x => {
        const c = canonical(x.name);
        if (c && counts.get(c) === 1) map.set(c, x);
      });
      return map;
    };
    const hospitalCanonMap = buildCanonicalMap(hospitals);
    const insurerCanonMap  = buildCanonicalMap(insurers);
    const tpaCanonMap      = buildCanonicalMap(tpas);

    // ── Pre-fetch existing claims that could collide with the incoming rows,
    //    so we can skip duplicates (re-upload of the same file).
    const incomingCcns = [...new Set(
      rows.map(r => cleanCell(r?.ccnNo)).filter(Boolean)
    )];
    const incomingPatientNames = [...new Set(
      rows.map(r => cleanCell(r?.patientName)).filter(Boolean)
    )];
    const existingClaims = (incomingCcns.length || incomingPatientNames.length)
      ? await prisma.claim.findMany({
          where: {
            OR: [
              ...(incomingCcns.length         ? [{ ccnNo:       { in: incomingCcns } }]         : []),
              ...(incomingPatientNames.length ? [{ patientName: { in: incomingPatientNames } }] : []),
            ],
          },
          select: { ccnNo: true, patientName: true, hospitalId: true, dateOfAdmit: true },
        })
      : [];
    const dateKey = (d) => d ? new Date(d).toISOString().slice(0, 10) : '';
    const dbCcnKeys       = new Set();
    const dbCompositeKeys = new Set();
    existingClaims.forEach(c => {
      const ccn = (c.ccnNo || '').trim().toLowerCase();
      if (ccn) dbCcnKeys.add(ccn);
      // CCN is part of the composite so a patient who genuinely has multiple
      // admissions on the same day at the same hospital with different CCNs
      // (re-admission, transcription correction, etc.) is not blocked.
      // Re-uploading the same file still blocks each row because the CCN
      // (or the composite-with-blank-CCN) already matches the persisted row.
      dbCompositeKeys.add(`${norm(c.patientName)}|${c.hospitalId || ''}|${dateKey(c.dateOfAdmit)}|${ccn}`);
    });
    // Track keys we create within this very batch so a file with duplicates inside it also dedups.
    const batchCcnKeys       = new Set();
    const batchCompositeKeys = new Set();
    let duplicateCount = 0;

    // ── SR No: pre-fetch existing srNos so we can detect collisions, and track
    //    the max srNo we *attempt* to use in this batch (including failed rows)
    //    so we can advance the Postgres sequence past it. This preserves the
    //    "gap" — failed row 502 keeps srNo 502 unused in the DB forever.
    const incomingSrNos = [...new Set(
      rows.map(r => {
        const raw = cleanCell(r?.srNo);
        const n = raw === '' ? null : Number(raw);
        return Number.isInteger(n) && n > 0 ? n : null;
      }).filter(n => n !== null)
    )];
    // Map srNo → { id, status } so update-existing mode can target the matched
    // claim and decide whether the status changed (for the history log).
    const existingSrNoMap = new Map();
    if (incomingSrNos.length) {
      const existingClaims = await prisma.claim.findMany({
        where: { srNo: { in: incomingSrNos } },
        select: { srNo: true, id: true, status: true },
      });
      for (const c of existingClaims) existingSrNoMap.set(c.srNo, c);
    }
    const batchSrNos = new Set();
    let maxAttemptedSrNo = 0;

    // Track which inputs were resolved via canonical fallback so we can report them to the client.
    const fuzzyResolutions = { hospitals: new Map(), insurers: new Map(), tpas: new Map() };
    const lookupFuzzy = (input, exactMap, canonMap, bucket) => {
      const exact = exactMap.get(norm(input));
      if (exact) return exact;
      const c = canonical(input);
      const match = c && canonMap.get(c);
      if (match) {
        if (!fuzzyResolutions[bucket].has(input)) {
          fuzzyResolutions[bucket].set(input, match.name);
        }
        return match;
      }
      return null;
    };

    const userHospitalId = getUserHospitalId(req.user);
    const isSuperAdmin = isSuperAdminFlag;

    // Pre-compute monthly counters so srNo within each month is sequential
    const monthCounters = new Map();
    const monthKey = (d) => `${d.getFullYear()}-${d.getMonth()}`;

    const created = [];
    const updated = [];
    const errors = [];
    // Hospitals whose blank `referenceBy` should be back-filled from the import.
    // Persisted in a single batch after the row loop so old hospitals adopt the
    // row's value the first time it's seen, and subsequent rows for the same
    // hospital validate against it (rather than each row tripping the mismatch).
    const pendingHospitalReferenceBy = new Map();

    // Soft-deleted masters referenced by claim rows are reactivated automatically
    // (the UI hides inactive masters, so users have no other path to revive them).
    const reactivateHospitalIds = new Set();
    const reactivateInsurerIds  = new Set();
    const reactivateTpaIds      = new Set();
    const reactivated = { hospitals: [], insurers: [], tpas: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const rowNum = i + 2; // assume header row 1 in the source file
      const rowErrors = [];

      // ── SR No (optional, but must be unique if provided) ────────────
      let srNo = null;
      // When update-existing is on and the SR No matches a stored claim, this
      // holds { id, status } of that claim so the row updates it in place.
      let updateTarget = null;
      const srRaw = cleanCell(row.srNo);
      if (srRaw) {
        const n = Number(srRaw);
        if (!Number.isInteger(n) || n <= 0) {
          rowErrors.push(`SR No "${row.srNo}" is invalid — must be a positive integer`);
        } else if (existingSrNoMap.has(n)) {
          if (shouldUpdateExisting) {
            srNo = n;
            updateTarget = existingSrNoMap.get(n);
          } else {
            rowErrors.push(`SR No ${n} already exists in the database`);
          }
        } else if (batchSrNos.has(n)) {
          rowErrors.push(`SR No ${n} appears more than once in this import`);
        } else {
          srNo = n;
          batchSrNos.add(n);
        }
        // Even on validation failure, count this srNo as "consumed" so the
        // sequence advances past it and the gap stays visible.
        if (Number.isInteger(n) && n > 0 && n > maxAttemptedSrNo) maxAttemptedSrNo = n;
      }

      // ── Required fields ─────────────────────────────────────────────
      const patientName = cleanCell(row.patientName);
      if (!patientName) rowErrors.push('Patient Name is required');

      const claimType = norm(cleanCell(row.claimType)).replace(/\s+/g, '_');
      if (!claimType) rowErrors.push('Claim Type is required');
      else if (!CLAIM_TYPES.includes(claimType)) rowErrors.push(`Claim Type "${row.claimType}" is invalid — must be one of: ${CLAIM_TYPES.join(', ')}`);

      // ── Policy Type (Retail / Corporate) ─────────────────────────────
      // Newer than most saved sheets: only touched when the file carries one of
      // these columns, so re-importing an older sheet keeps what's stored. A
      // blank Policy Type infers Corporate from a Corporate Name / Employee ID.
      const policyData = {};
      if (['policyType', 'corporateName', 'employeeId'].some((k) => k in row)) {
        const typeCell = norm(cleanCell(row.policyType));
        const corpName = cleanCell(row.corporateName);
        const empId = cleanCell(row.employeeId);
        let isCorp = null;
        if (!typeCell) isCorp = !!(corpName || empId);
        else if (typeCell === 'retail') isCorp = false;
        else if (typeCell === 'corporate' || typeCell === 'corp') isCorp = true;
        else rowErrors.push(`Policy Type "${row.policyType}" is invalid — must be Retail or Corporate`);
        if (isCorp === false) Object.assign(policyData, { policyType: 'retail', corporateName: '', employeeId: '' });
        if (isCorp === true) {
          policyData.policyType = 'corporate';
          if ('corporateName' in row) policyData.corporateName = corpName;
          if ('employeeId' in row) policyData.employeeId = empId;
        }
      }

      // D.O.A is optional — a blank cell stays blank (NULL). Only flag a value
      // that was actually provided but couldn't be parsed. parseDate treats a
      // pre-1970 epoch date (Excel serial-0 → 1899-12-30) as blank, so it too
      // passes through as null rather than being stored.
      const dateOfAdmit = parseDate(row.dateOfAdmit);
      if (!dateOfAdmit && cleanCell(row.dateOfAdmit)) {
        rowErrors.push(`Date of Admit "${row.dateOfAdmit}" could not be parsed — use YYYY-MM-DD, DD/MM/YYYY or MM/DD/YYYY`);
      }

      // ── Hospital / Direct Patient ───────────────────────────────────
      let hospitalId = null;
      let isDirectPatient = false;
      const hospitalName = cleanCell(row.hospital);
      const directFlag = cleanCell(row.isDirectPatient).toLowerCase();
      const referenceByInput = cleanCell(row.referenceBy);

      const directFlagOn = ['yes', 'true', '1', 'direct'].includes(directFlag);
      if (userHospitalId) {
        hospitalId = userHospitalId;
        isDirectPatient = false;
      } else {
        // Direct Patient flag is independent from the hospital column — both can
        // be set, in which case the claim is flagged direct (so it stays out of
        // hospital-side counts / billing) but the hospital is still recorded as
        // a reference link visible on the listing.
        isDirectPatient = directFlagOn;
        if (hospitalName) {
          const h = lookupFuzzy(hospitalName, hospitalMap, hospitalCanonMap, 'hospitals');
          if (!h) {
            const sugg = suggestMatches(hospitalName, hospitals);
            rowErrors.push(`Hospital "${hospitalName}" not found${sugg.length ? `. Did you mean: ${sugg.map(s => `"${s}"`).join(', ')}?` : ''}`);
          } else {
            if (!h.isActive) {
              if (!reactivateHospitalIds.has(h.id)) {
                reactivateHospitalIds.add(h.id);
                reactivated.hospitals.push(h.name);
              }
              h.isActive = true;
            }
            hospitalId = h.id;
            if (referenceByInput) {
              const existingRef = norm(h.referenceBy);
              // A hospital whose reference changed from some month (see
              // referenceVersions.js) accepts any of its references.
              const knownRefs = [h.referenceBy, ...(h.referenceVersions || []).map((v) => v.referenceBy)].map(norm).filter(Boolean);
              if (!existingRef && !knownRefs.length) {
                // Hospital has no reference set yet — adopt the row's value as the
                // canonical reference, both in-memory (so subsequent rows for the
                // same hospital validate against it) and queued for a single DB
                // update after the loop.
                h.referenceBy = referenceByInput;
                pendingHospitalReferenceBy.set(h.id, referenceByInput);
              } else if (!knownRefs.includes(norm(referenceByInput))) {
                rowErrors.push(`Reference By "${referenceByInput}" does not match hospital "${hospitalName}" (expected "${h.referenceBy}")`);
              }
            }
          }
        } else if (!isDirectPatient) {
          rowErrors.push('Hospital is required (or set "Is Direct Patient" to Yes)');
        }
      }

      // ── Insurance / TPA ─────────────────────────────────────────────
      let insuranceCompanyId = null;
      const insuranceName = cleanCell(row.insuranceCompany);
      if (insuranceName) {
        const ins = lookupFuzzy(insuranceName, insurerMap, insurerCanonMap, 'insurers');
        if (!ins) {
          const sugg = suggestMatches(insuranceName, insurers);
          rowErrors.push(`Insurance Company "${insuranceName}" not found${sugg.length ? `. Did you mean: ${sugg.map(s => `"${s}"`).join(', ')}?` : ' — add it under Masters → Insurance Companies first.'}`);
        } else {
          if (!ins.isActive) {
            if (!reactivateInsurerIds.has(ins.id)) {
              reactivateInsurerIds.add(ins.id);
              reactivated.insurers.push(ins.name);
            }
            ins.isActive = true;
          }
          insuranceCompanyId = ins.id;
        }
      }

      let tpaId = null;
      const tpaName = cleanCell(row.tpa);
      if (tpaName) {
        const tp = lookupFuzzy(tpaName, tpaMap, tpaCanonMap, 'tpas');
        if (!tp) {
          const sugg = suggestMatches(tpaName, tpas);
          rowErrors.push(`TPA "${tpaName}" not found${sugg.length ? `. Did you mean: ${sugg.map(s => `"${s}"`).join(', ')}?` : ' — add it under Masters → TPAs first.'}`);
        } else {
          if (!tp.isActive) {
            if (!reactivateTpaIds.has(tp.id)) {
              reactivateTpaIds.add(tp.id);
              reactivated.tpas.push(tp.name);
            }
            tp.isActive = true;
          }
          tpaId = tp.id;
        }
      }

      // ── Status ──────────────────────────────────────────────────────
      // Accept the slug, the display label, or a spaced/hyphenated variant of
      // either (claims exports and UI copy-paste produce the latter two). Store
      // the canonical slug regardless of which form was supplied.
      const statusInput = cleanCell(row.status);
      let status = 'admitted';
      if (statusInput) {
        const resolved = resolveStatus(statusInput);
        if (!resolved) {
          rowErrors.push(`Status "${statusInput}" is not a valid claim status — see the Statuses sheet for valid values.`);
        } else if (resolved.superAdminOnly && !isSuperAdmin) {
          rowErrors.push(`Status "${resolved.slug}" can only be set by super admin`);
        } else {
          status = resolved.slug;
        }
      }

      // ── Dates ───────────────────────────────────────────────────────
      const dateOfDischarge   = parseDate(row.dateOfDischarge);
      const finalApprovalDate = parseDate(row.finalApprovalDate);
      const fileReceivedDate  = parseDate(row.fileReceivedDate);
      const courierSubmitDate = parseDate(row.courierSubmitDate);
      const onlineSubmitDate  = parseDate(row.onlineSubmitDate);
      const settlementDate    = parseDate(row.settlementDate);
      const monthVal          = parseDate(row.month) || dateOfAdmit;
      // month is required; with D.O.A now optional it can no longer be relied on
      // as a guaranteed fallback, so a row with neither is rejected.
      if (!monthVal) rowErrors.push('Month is required — provide a Month, or a Date of Admit to derive it from');

      // ── Submit mode ─────────────────────────────────────────────────
      const submitMode = norm(cleanCell(row.submitMode));
      if (submitMode && !['courier', 'online'].includes(submitMode)) {
        rowErrors.push(`Submit Mode "${row.submitMode}" is invalid — must be "courier" or "online" (or leave blank)`);
      }

      // ── Duplicate detection ─────────────────────────────────────────
      //   Match if (a) same CCN already exists, or
      //   (b) same patient + hospital + date-of-admit + CCN already exists.
      // CCN is in the composite so genuine re-admissions (same patient/day,
      // different CCN) aren't blocked, while re-uploading the same file
      // still skips every row because the persisted CCNs match.
      // Both checks are bypassed when the operator opts in to
      // `allowDuplicates` — used to force-load known-good data.
      const ccnVal       = cleanCell(row.ccnNo);
      const ccnKey       = ccnVal ? ccnVal.toLowerCase() : null;
      const compositeKey = patientName && dateOfAdmit
        ? `${norm(patientName)}|${hospitalId || ''}|${dateKey(dateOfAdmit)}|${ccnKey || ''}`
        : null;
      let isDuplicate = false;
      // Update-existing rows intentionally match a stored claim, so skip the
      // CCN / composite duplicate guard for them.
      if (!shouldAllowDuplicates && !updateTarget) {
        if (ccnKey && (dbCcnKeys.has(ccnKey) || batchCcnKeys.has(ccnKey))) {
          rowErrors.push(`Duplicate — a claim with CCN "${ccnVal}" already exists; skipped`);
          isDuplicate = true;
        } else if (compositeKey && (dbCompositeKeys.has(compositeKey) || batchCompositeKeys.has(compositeKey))) {
          rowErrors.push(`Duplicate — "${patientName}" with CCN "${ccnVal || '(blank)'}" was already imported for this hospital + admit date; skipped`);
          isDuplicate = true;
        }
      }

      if (rowErrors.length) {
        if (isDuplicate) duplicateCount += 1;
        errors.push({ row: rowNum, patientName, errors: rowErrors });
        continue;
      }

      try {
        const filePriceVal = isSuperAdmin ? parseNum(row.filePrice) : 0;

        // Fields shared by create and update. Excludes system fields that must
        // never change on an update: srNo (the match key), monthClaimNo (the
        // per-month sequence) and createdById/createdAt.
        const claimData = {
          status,
          hospitalId,
          isDirectPatient,
          month: monthVal,
          patientName,
          patientMobile: cleanCell(row.patientMobile),
          doctorName: cleanCell(row.doctorName),
          claimProcessBy: cleanCell(row.claimProcessBy),
          claimType,
          insuranceCompanyId,
          tpaId,
          policyNo: cleanCell(row.policyNo),
          clientId: cleanCell(row.clientId),
          ...policyData,
          ccnNo: cleanCell(row.ccnNo),
          dateOfAdmit,
          dateOfDischarge,
          hospitalFinalBill: parseNum(row.hospitalFinalBill),
          mouDiscount: parseNum(row.mouDiscount),
          deduction: parseNum(row.deduction),
          finalApprovalAmount: parseNum(row.finalApprovalAmount),
          finalApprovalDate,
          fileReceivedDate,
          submitMode,
          courierSubmitDate,
          onlineSubmitDate,
          courierCompanyName: cleanCell(row.courierCompanyName),
          podNumber: cleanCell(row.podNumber),
          settlementAmount: parseNum(row.settlementAmount),
          settlementAmountDeduction: parseNum(row.settlementAmountDeduction),
          mouDiscountOnSettlement: parseNum(row.mouDiscountOnSettlement),
          tds: parseNum(row.tds),
          bankTransferAmount: parseNum(row.bankTransferAmount),
          settlementDate,
          neftNo: cleanCell(row.neftNo),
          treatmentType: cleanCell(row.treatmentType),
          diagnosis: cleanCell(row.diagnosis),
          surgeryName: cleanCell(row.surgeryName),
          remarks: cleanCell(row.remarks),
          rejectedReason: cleanCell(row.rejectedReason),
          filePrice: filePriceVal,
          filePriceOverridden: filePriceVal > 0,
          updatedById: req.user.id,
        };

        if (updateTarget) {
          // Update-existing mode: overwrite the matched claim in place. Only add
          // a status-history entry when the status actually changed.
          const data = { ...claimData };
          if (status !== updateTarget.status) {
            data.statusHistory = { create: { status, changedById: req.user.id } };
          }
          const claim = await prisma.claim.update({
            where: { id: updateTarget.id },
            data,
            select: { id: true, patientName: true, srNo: true },
          });
          updated.push({ row: rowNum, id: claim.id, srNo: claim.srNo, patientName: claim.patientName });
        } else {
          const mk = monthKey(monthVal);
          if (!monthCounters.has(mk)) {
            const monthStart = new Date(monthVal.getFullYear(), monthVal.getMonth(), 1);
            const monthEnd   = new Date(monthVal.getFullYear(), monthVal.getMonth() + 1, 0, 23, 59, 59, 999);
            const existing = await prisma.claim.count({ where: { month: { gte: monthStart, lte: monthEnd } } });
            monthCounters.set(mk, existing);
          }
          const nextNo = monthCounters.get(mk) + 1;
          monthCounters.set(mk, nextNo);

          const claim = await prisma.claim.create({
            data: {
              ...(srNo !== null ? { srNo } : {}),
              monthClaimNo: nextNo,
              ...claimData,
              createdById: req.user.id,
              statusHistory: {
                create: { status, changedById: req.user.id },
              },
            },
            select: { id: true, patientName: true, srNo: true },
          });
          created.push({ row: rowNum, id: claim.id, srNo: claim.srNo, patientName: claim.patientName });
        }
        if (ccnKey)       batchCcnKeys.add(ccnKey);
        if (compositeKey) batchCompositeKeys.add(compositeKey);
      } catch (e) {
        errors.push({ row: rowNum, patientName, errors: [e.message || 'Failed to save'] });
      }
    }

    if (pendingHospitalReferenceBy.size) {
      await Promise.all(
        [...pendingHospitalReferenceBy.entries()].map(([id, referenceBy]) =>
          prisma.hospital.update({ where: { id }, data: { referenceBy } }),
        ),
      );
    }

    // Advance the sr_no sequence past the highest number we touched so that
    // subsequent auto-incremented claims don't collide with imported numbers
    // and so failed-row gaps (e.g. 502) stay unused forever.
    if (maxAttemptedSrNo > 0) {
      await prisma.$executeRawUnsafe(
        `SELECT setval(
           pg_get_serial_sequence('claims', 'sr_no'),
           GREATEST((SELECT COALESCE(MAX(sr_no), 0) FROM claims), ${maxAttemptedSrNo})
         )`
      );
    }

    if (reactivateHospitalIds.size) {
      await prisma.hospital.updateMany({ where: { id: { in: [...reactivateHospitalIds] } }, data: { isActive: true } });
    }
    if (reactivateInsurerIds.size) {
      await prisma.insuranceCompany.updateMany({ where: { id: { in: [...reactivateInsurerIds] } }, data: { isActive: true } });
    }
    if (reactivateTpaIds.size) {
      await prisma.tPA.updateMany({ where: { id: { in: [...reactivateTpaIds] } }, data: { isActive: true } });
    }

    const fuzzy = {
      hospitals: [...fuzzyResolutions.hospitals.entries()].map(([from, to]) => ({ from, to })),
      insurers:  [...fuzzyResolutions.insurers.entries()].map(([from, to]) => ({ from, to })),
      tpas:      [...fuzzyResolutions.tpas.entries()].map(([from, to]) => ({ from, to })),
    };

    invalidateDashboardCache();

    // Always 200 — per-row errors are reported in the body. Returning 4xx for
    // an all-error batch makes the frontend abort the import loop, so a single
    // bad batch (e.g. one made entirely of duplicates) would stop the remaining
    // batches from uploading. 5xx is still reserved for real server failures
    // (handled by the outer catch).
    res.status(200).json({
      message: `Imported ${created.length} of ${rows.length} claim(s)${updated.length ? `, updated ${updated.length}` : ''}${duplicateCount ? ` (${duplicateCount} duplicate(s) skipped)` : ''}`,
      created,
      updated,
      errors,
      fuzzyMatches: fuzzy,
      autoCreated,
      reactivated,
      totalRows: rows.length,
      successCount: created.length,
      updatedCount: updated.length,
      errorCount: errors.length,
      duplicateCount,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Dedupe a filename within a single ZIP folder — "report.pdf" collides become
// "report (2).pdf", "report (3).pdf". `seen` is a Map(dir -> Set(names)).
const dedupeZipName = (dir, name, seen) => {
  const set = seen.get(dir) || new Set();
  let candidate = name;
  if (set.has(candidate)) {
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let i = 2;
    do { candidate = `${stem} (${i})${ext}`; i += 1; } while (set.has(candidate));
  }
  set.add(candidate);
  seen.set(dir, set);
  return candidate;
};

// Download a ZIP of claim documents, arranged into the First Care Consultancy
// filing tree (see utils/fccBackupPath). The tree is composed on the fly from
// current claim data — storage layout is never touched. Files may sit on local
// disk or on an SFTP backup server; resolveFileStream transparently handles
// both. Hospital/reference users are scoped to their own claims.
//
// Scope (?scope=): 'all' backs up every claim regardless of status; anything
// else (the default) backs up only SETTLED and BILLED claims.
// (Route is still /settled-backup for backwards compatibility.)
exports.downloadSettledBackup = async (req, res) => {
  try {
    const allClaims = req.query.scope === 'all';
    const userHospitalId = getUserHospitalId(req.user);
    const where = allClaims ? {} : { status: { in: ['settled', 'billed'] } };
    if (userHospitalId) {
      where.hospitalId = userHospitalId;
      where.isDirectPatient = false;
    } else if (req.user.referenceId) {
      where.hospitalId = { in: await getReferenceHospitalIds(req.user) };
      where.isDirectPatient = false;
      andWhere(where, await getReferenceClaimWhere(req.user));
    }

    const claims = await prisma.claim.findMany({
      where,
      orderBy: [{ srNo: 'asc' }],
      include: {
        hospital: { select: { id: true, name: true } },
        tpa: { select: { name: true } },
        insuranceCompany: { select: { name: true } },
        documents: true,
      },
    });

    // Build the flat list of ZIP entries first (path -> record). This opens no
    // files, so it's cheap and lets us return a clean 404 when there's nothing
    // to back up — before we commit to streaming a ZIP response.
    const entries = [];
    const usedFolder = new Map(); // "group/hospital/patient - payer" -> claimId (folder collision guard)
    const usedNames = new Map();  // dir -> Set(filenames) (filename collision guard)

    for (const claim of claims) {
      if (!claim.documents || claim.documents.length === 0) continue;

      const group = fccPath.groupForClaimType(claim.claimType);
      const hosp = fccPath.hospitalSegment(claim);
      let folderName = fccPath.patientPayerSegment(claim);
      let folderKey = `${group}/${hosp}/${folderName}`;
      // Two different claims that map to the same "[Patient] - [Payer]" folder
      // would otherwise merge; tag the later one with its Sr. No. so no file
      // from one claim overwrites another's.
      if (usedFolder.has(folderKey) && usedFolder.get(folderKey) !== claim.id) {
        const tag = claim.srNo != null ? `Sr ${claim.srNo}` : claim.id.slice(0, 6);
        folderName = `${folderName} (${tag})`;
        folderKey = `${group}/${hosp}/${folderName}`;
      }
      usedFolder.set(folderKey, claim.id);
      const claimBase = `${fccPath.ROOT.join('/')}/${group}/${hosp}/${folderName}`;

      for (const doc of claim.documents) {
        const sub = fccPath.subfolderForCategory(claim.claimType, doc.category);
        const dir = sub ? `${claimBase}/${sub}` : claimBase;
        const rawName = fccPath.sanitizeSegment(doc.originalName || doc.fileName, 'file');
        const name = dedupeZipName(dir, rawName, usedNames);
        entries.push({ zipPath: `${dir}/${name}`, record: doc });
      }
    }

    if (entries.length === 0) {
      return res.status(404).json({
        message: allClaims
          ? 'No claim documents to back up.'
          : 'No settled claim documents to back up.',
      });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const fileLabel = allClaims ? 'All-Claims' : 'Settled';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="FCC-${fileLabel}-Backup-${stamp}.zip"`);

    const archive = archiver('zip', { store: true }); // pdf/jpg are already compressed
    const missing = [];
    let aborted = false;

    archive.on('warning', (err) => { console.warn('settled-backup zip warning:', err.message); });
    archive.on('error', (err) => {
      aborted = true;
      console.error('settled-backup zip error:', err.message);
      try { res.destroy(err); } catch { /* ignore */ }
    });
    // Client cancelled the download — stop pulling files from SFTP.
    res.on('close', () => { if (!res.writableEnded && !aborted) { aborted = true; try { archive.abort(); } catch { /* ignore */ } } });

    archive.pipe(res);

    // Append one file at a time, waiting for archiver to consume each before
    // opening the next stream — so only a single (possibly remote) file handle
    // is open at once. A file that can't be read is skipped and listed in
    // _MISSING_FILES.txt rather than failing the whole backup.
    for (const entry of entries) {
      if (aborted) break;
      let resolved;
      try {
        resolved = await resolveFileStream(entry.record, backupService.CLAIM_DOC);
      } catch (err) {
        missing.push(`${entry.zipPath} — ${err.message}`);
        continue;
      }
      try {
        const consumed = new Promise((resolveP, rejectP) => {
          const onEntry = () => { cleanup(); resolveP(); };
          const onError = (err) => { cleanup(); rejectP(err); };
          const cleanup = () => {
            archive.removeListener('entry', onEntry);
            archive.removeListener('error', onError);
          };
          archive.once('entry', onEntry);
          archive.once('error', onError);
        });
        archive.append(resolved.stream, { name: entry.zipPath });
        await consumed;
      } catch (err) {
        aborted = true;
        missing.push(`${entry.zipPath} — ${err.message}`);
      } finally {
        try { resolved.close(); } catch { /* ignore */ }
      }
    }

    if (!aborted) {
      if (missing.length) {
        archive.append(
          Buffer.from(`These files could not be read from storage and were skipped:\n\n${missing.join('\n')}\n`),
          { name: '_MISSING_FILES.txt' },
        );
      }
      await archive.finalize();
    }
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Server error', error: error.message });
    } else {
      try { res.destroy(error); } catch { /* ignore */ }
    }
  }
};

exports.exportClaims = async (req, res) => {
  try {
    const { hospital, status, claimType, claimProcessBy, month, dateFrom, dateTo, search, directPatient, reference } = req.query;
    const where = {};

    // Export mirrors the claims list: a parent-hospital admin exports their own
    // + all branch claims.
    const hospitalScope = await getUserHospitalScope(req.user);
    if (hospitalScope) {
      where.hospitalId = hospitalScope.length === 1 ? hospitalScope[0] : { in: hospitalScope };
      where.isDirectPatient = false;
      // Reference login: only the months each hospital was under them.
      const refWhere = await getReferenceClaimWhere(req.user);
      if (refWhere) andWhere(where, refWhere);
    } else if (directPatient === 'true') {
      where.isDirectPatient = true;
      if (hospital) where.hospitalId = hospital;
    } else if (directPatient === 'false') {
      where.isDirectPatient = false;
      if (hospital) where.hospitalId = hospital;
    } else if (hospital) {
      where.hospitalId = hospital;
    }

    if (reference && !hospitalScope) {
      andWhere(where, await referenceFilterWhere(reference));
    }

    if (status) where.status = status;
    if (claimType) where.claimType = claimType;
    if (claimProcessBy) where.claimProcessBy = { equals: claimProcessBy, mode: 'insensitive' };
    if (month) {
      const d = new Date(month);
      where.month = {
        gte: new Date(d.getFullYear(), d.getMonth(), 1),
        lte: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999),
      };
    }
    if (!month && (dateFrom || dateTo)) {
      where.month = {};
      if (dateFrom) {
        const d = new Date(dateFrom);
        d.setHours(0, 0, 0, 0);
        where.month.gte = d;
      }
      if (dateTo) {
        const d = new Date(dateTo);
        d.setHours(23, 59, 59, 999);
        where.month.lte = d;
      }
    }
    if (search) {
      const searchSr = Number(search);
      where.OR = [
        { patientName: { contains: search, mode: 'insensitive' } },
        { policyNo: { contains: search, mode: 'insensitive' } },
        { ccnNo: { contains: search, mode: 'insensitive' } },
        { clientId: { contains: search, mode: 'insensitive' } },
        { claimProcessBy: { contains: search, mode: 'insensitive' } },
        // Hospital name + its reference (denormalised text and linked master name).
        // Combines with any hospitalId/reference scoping via AND, so a hospital
        // user's results stay confined to their own hospital.
        { hospital: { is: { name: { contains: search, mode: 'insensitive' } } } },
        { hospital: { is: { referenceBy: { contains: search, mode: 'insensitive' } } } },
        { hospital: { is: { reference: { is: { name: { contains: search, mode: 'insensitive' } } } } } },
        ...(Number.isInteger(searchSr) && searchSr > 0 ? [{ srNo: searchSr }] : []),
      ];
    }

    const claims = await prisma.claim.findMany({
      where,
      include: claimInclude,
      orderBy: { createdAt: 'desc' },
    });

    const isSuperAdmin = req.user?.role?.slug === 'super_admin';
    await applyEffectiveReferenceBy(claims);
    const claimsData = toResponse(claims);
    let stripped;
    if (isSuperAdmin) {
      // Attach each billing service's claim-type applicability (from the
      // BillingServiceName master) so the frontend's calculateFilePrice can
      // filter by the claim's own type. Without this, every service reads as
      // claimTypes=[] (universal) and the export sums cashless + reimbursement
      // + every other type-specific service into one combined File Price.
      const svcClaimTypes = await loadServiceClaimTypesMap();
      // Resolved server-side so the frontend export builder (Task 9) can
      // consume `filePrice` directly instead of recomputing from the flat
      // service list — resolves each claim's hospital rate version by its
      // billing month rather than always pricing from the current rates.
      const hospitalIds = [...new Set(claimsData.map((c) => c.hospitalId).filter(Boolean))];
      const versionsByHospital = await buildVersionsByHospital(hospitalIds);
      stripped = claimsData.map((c) => ({
        ...c,
        hospital: c.hospital
          ? { ...c.hospital, billingServices: attachClaimTypes(c.hospital.billingServices, svcClaimTypes) }
          : c.hospital,
        filePrice: resolveClaimFilePrice(c, versionsByHospital),
      }));
    } else {
      stripped = claimsData.map(({ filePrice, isBilled, hospital, ...rest }) => ({
        ...rest,
        hospital: hospital ? (({ referenceBy, ...h }) => h)(hospital) : hospital,
      }));
    }
    res.json(stripped);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Distinct, previously-used "Claim Process By" values. Powers the self-learning
// dropdown on the claim form and the list filter — once a value has been saved
// on any claim it shows up here for reuse. Blank values are excluded and the
// list is returned alphabetically.
exports.getClaimProcessByValues = async (req, res) => {
  try {
    const rows = await prisma.claim.findMany({
      where: { claimProcessBy: { not: '' } },
      distinct: ['claimProcessBy'],
      select: { claimProcessBy: true },
      orderBy: { claimProcessBy: 'asc' },
    });
    res.json(rows.map((r) => r.claimProcessBy).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── Hospital Final Bill ───────────────────────────────────────────────────
// An itemized IPD-style bill FCC generates on the hospital's behalf, shown
// under Discharge Details when isHospitalBillGeneratedByUs is on. One per
// claim (unique on claimId); its finalAmount mirrors into
// Claim.hospitalFinalBill on every save so Final Approval Amount / reports
// keep working unchanged.

// Distinct Room Type values across past bills, for the self-learning dropdown.
exports.getRoomTypeValues = async (req, res) => {
  try {
    const rows = await prisma.hospitalFinalBill.findMany({
      where: { roomType: { not: '' } },
      distinct: ['roomType'],
      select: { roomType: true },
      orderBy: { roomType: 'asc' },
    });
    res.json(rows.map((r) => r.roomType).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Distinct line-item Particulars/Description values across past bills, for
// the same self-learning dropdown behaviour as Room Type above — once a
// value is saved on any bill item it shows up here for reuse on later bills.
exports.getBillParticularsValues = async (req, res) => {
  try {
    const rows = await prisma.hospitalFinalBillItem.findMany({
      where: { particulars: { not: '' } },
      distinct: ['particulars'],
      select: { particulars: true },
      orderBy: { particulars: 'asc' },
    });
    res.json(rows.map((r) => r.particulars).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getBillDescriptionValues = async (req, res) => {
  try {
    const rows = await prisma.hospitalFinalBillItem.findMany({
      where: { description: { not: '' } },
      distinct: ['description'],
      select: { description: true },
      orderBy: { description: 'asc' },
    });
    res.json(rows.map((r) => r.description).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getBillRemarksValues = async (req, res) => {
  try {
    const rows = await prisma.hospitalFinalBill.findMany({
      where: { remarks: { not: '' } },
      distinct: ['remarks'],
      select: { remarks: true },
      orderBy: { remarks: 'asc' },
    });
    res.json(rows.map((r) => r.remarks).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Hospital-wise list of every generated Hospital Final Bill, with the claim
// data the builder modal needs already embedded so "Edit" can reopen it
// straight from a row — no second fetch. Scoped like getClaims: hospital
// users see only their own hospital, reference users only theirs.
exports.listHospitalFinalBills = async (req, res) => {
  try {
    const { hospital, search, page = 1, limit = 100 } = req.query;
    const where = {};

    const hospitalScope = await getUserHospitalScope(req.user);
    if (hospitalScope) {
      where.hospitalId = hospitalScope.length === 1 ? hospitalScope[0] : { in: hospitalScope };
      // Reference login: only bills of claims from the months each hospital
      // was under them.
      const refWhere = await getReferenceClaimWhere(req.user);
      if (refWhere) andWhere(where, { claim: { is: refWhere } });
    } else if (hospital) {
      where.hospitalId = hospital;
    }

    if (search) {
      where.OR = [
        { billNoFormatted: { contains: search, mode: 'insensitive' } },
        { claim: { is: { patientName: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const claimSelect = {
      id: true, patientName: true, doctorName: true, dateOfAdmit: true, dateOfDischarge: true,
      // IPD bill defaults / read-only fields in the bill builder.
      patientMobile: true, diagnosis: true, surgeryName: true, ccnNo: true, policyNo: true, corporateName: true, claimType: true,
      hospital: { select: { id: true, name: true, address: true, phone: true } },
      insuranceCompany: { select: { name: true } },
      tpa: { select: { name: true } },
    };
    const [bills, total] = await Promise.all([
      prisma.hospitalFinalBill.findMany({
        where,
        include: {
          hospital: { select: { id: true, name: true } },
          claim: { select: claimSelect },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: parseInt(limit),
      }),
      prisma.hospitalFinalBill.count({ where }),
    ]);

    res.json({ bills: toResponse(bills), total, pages: Math.ceil(total / parseInt(limit)) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getHospitalFinalBill = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    const bill = await prisma.hospitalFinalBill.findUnique({
      where: { claimId: req.params.id },
      include: { items: { orderBy: { srNo: 'asc' } } },
    });
    if (!bill) return res.status(404).json({ message: 'No Hospital Final Bill for this claim yet' });
    res.json({ ...toResponse(bill), finalAmountWords: amountInWords(bill.finalAmount) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Preview of what "Bill No." will be if a new bill is saved now — no write,
// so the bill builder can show the operator a number before they commit.
// Meaningless once a bill already exists (its real billNoFormatted is final).
exports.getNextHospitalBillNumber = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id }, include: { hospital: true } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    if (!claim.hospitalId) return res.status(400).json({ message: 'Hospital Final Bill is not available for direct-patient claims' });
    const preview = await peekNextHospitalBillNumber(prisma, claim.hospitalId, claim.hospital.hospitalBillStartNo, new Date().getFullYear());
    res.json(preview);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// qty/rate line math lives in utils/lineQty.js (parseLineQty/computeLineAmount),
// shared with invoices and expenses.

// Create or replace the claim's Hospital Final Bill. Totals are always
// recomputed here from the submitted line items — never trusted from the
// client. Bill number is reserved once, on first creation, from the
// hospital's own sequence (hospitalBillSequence.js).
exports.upsertHospitalFinalBill = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({ where: { id: req.params.id }, include: { hospital: true } });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only update your own hospital's claims" });
    }
    if (!claim.hospitalId) {
      return res.status(400).json({ message: 'Hospital Final Bill is not available for direct-patient claims' });
    }

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    const items = rawItems
      .map((it, idx) => {
        const rate = round2(Number(it.rate) || 0);
        const { qtyRaw, qtyIsPercent, qtyValue } = parseLineQty(it.qtyRaw ?? it.qty);
        const amount = computeLineAmount(rate, qtyValue, qtyIsPercent);
        const itemDate = it.itemDate ? new Date(it.itemDate) : null;
        return {
          srNo: idx + 1,
          particulars: String(it.particulars || '').trim(),
          description: String(it.description || '').trim(),
          rate, qtyRaw, qtyIsPercent, qtyValue, amount,
          category: CATEGORY_KEYS.has(it.category) ? it.category : inferCategory(it.particulars),
          itemDate: itemDate && !Number.isNaN(itemDate.getTime()) ? itemDate : null,
        };
      })
      .filter((it) => it.particulars);
    if (!items.length) return res.status(400).json({ message: 'Add at least one bill item' });
    // Re-number srNo after dropping blank rows so it stays a clean 1..N sequence.
    items.forEach((it, idx) => { it.srNo = idx + 1; });

    // Totals per the IPD format: gross -> less MOU discount (Rs or % of
    // gross) -> add GST on the discounted amount -> net bill amount.
    const totalAmount = round2(items.reduce((s, it) => s + it.amount, 0));
    const discountIsPercent = !!req.body.discountIsPercent;
    // Older clients send only `discount` (Rs).
    const discountValue = round2(Number(req.body.discountValue ?? req.body.discount) || 0);
    const discount = round2(discountIsPercent ? (totalAmount * discountValue) / 100 : discountValue);
    const gstPercent = round2(Number(req.body.gstPercent) || 0);
    const gstAmount = round2(((totalAmount - discount) * gstPercent) / 100);
    const finalAmount = round2(totalAmount - discount + gstAmount);
    const advancePaid = round2(Number(req.body.advancePaid) || 0);
    const payments = (Array.isArray(req.body.payments) ? req.body.payments : [])
      .map((p) => ({
        date: /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') ? p.date : '',
        voucherNo: String(p.voucherNo || '').trim(),
        type: String(p.type || '').trim(),
        mode: String(p.mode || '').trim(),
        amount: round2(Number(p.amount) || 0),
      }))
      .filter((p) => p.amount || p.voucherNo);
    const text = (v) => String(v || '').trim();
    const ipdFields = {
      billType: req.body.billType === 'estimate' ? 'estimate' : 'final',
      invoiceNo: text(req.body.invoiceNo),
      uhid: text(req.body.uhid),
      roomNo: text(req.body.roomNo),
      billedTo: text(req.body.billedTo),
      refDoctor: text(req.body.refDoctor),
      procedureName: text(req.body.procedureName),
      paymentType: text(req.body.paymentType),
      claimAuthNo: text(req.body.claimAuthNo),
      discountIsPercent, discountValue, gstPercent, gstAmount, advancePaid, payments,
      dietNote: req.body.dietNote !== false,
    };

    const billDate = req.body.billDate ? new Date(req.body.billDate) : new Date();
    const patientDob = req.body.patientDob ? new Date(req.body.patientDob) : null;
    const ageNum = parseInt(req.body.patientAge, 10);
    const patientAge = Number.isFinite(ageNum) ? ageNum : null;
    // "HH:MM" 24h, as produced by <input type="time">.
    const timeOrBlank = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : '');
    const admitTime = timeOrBlank(req.body.admitTime);
    const dischargeTime = timeOrBlank(req.body.dischargeTime);
    const billTime = timeOrBlank(req.body.billTime);
    const gender = ['Male', 'Female', 'Other'].includes(req.body.gender) ? req.body.gender : '';
    const remarks = String(req.body.remarks || '').trim();

    const existing = await prisma.hospitalFinalBill.findUnique({ where: { claimId: req.params.id } });

    const result = await prisma.$transaction(async (tx) => {
      let billNo = existing?.billNo;
      let billNoFormatted = existing?.billNoFormatted;
      if (!existing) {
        const reserved = await reserveNextHospitalBillNumber(
          tx, claim.hospitalId, claim.hospital.hospitalBillStartNo, billDate.getFullYear(),
        );
        billNo = reserved.billNo;
        billNoFormatted = reserved.billNoFormatted;
      }

      const bill = await tx.hospitalFinalBill.upsert({
        where: { claimId: req.params.id },
        create: {
          claimId: req.params.id, hospitalId: claim.hospitalId, billNo, billNoFormatted, billDate,
          opdNo: req.body.opdNo || '', patientDob, patientAge, gender,
          indoorNo: req.body.indoorNo || '', roomType: req.body.roomType || '',
          admitTime, dischargeTime, billTime,
          totalAmount, discount, finalAmount, remarks, ...ipdFields,
          createdById: req.user.id, updatedById: req.user.id,
          items: { create: items },
        },
        update: {
          billDate, opdNo: req.body.opdNo || '', patientDob, patientAge, gender,
          indoorNo: req.body.indoorNo || '', roomType: req.body.roomType || '',
          admitTime, dischargeTime, billTime,
          totalAmount, discount, finalAmount, remarks, ...ipdFields,
          updatedById: req.user.id,
          items: { deleteMany: {}, create: items },
        },
        include: { items: { orderBy: { srNo: 'asc' } } },
      });

      await tx.claim.update({
        where: { id: req.params.id },
        data: { hospitalFinalBill: finalAmount, isHospitalBillGeneratedByUs: true, updatedById: req.user.id },
      });

      return bill;
    });

    res.json({ ...toResponse(result), finalAmountWords: amountInWords(result.finalAmount) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.downloadHospitalFinalBillPdf = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({
      where: { id: req.params.id },
      include: {
        hospital: true,
        insuranceCompany: { select: { name: true } },
        tpa: { select: { name: true } },
        finalBill: { include: { items: { orderBy: { srNo: 'asc' } }, createdBy: { select: { name: true } } } },
      },
    });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    if (!claim.finalBill) return res.status(404).json({ message: 'No Hospital Final Bill for this claim yet' });

    const buf = await renderHospitalFinalBillPdf(claim, claim.finalBill, claim.hospital);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="hospital-bill-${claim.finalBill.billNoFormatted}.pdf"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ─── Cashless pre-auth form ───────────────────────────────────────────────────
// The form comes from the TPA master when a TPA is selected, else from the
// insurance company master (its uploaded PDF and/or pre-fill template — see
// utils/preauth/templates). This endpoint takes master ids so the claim form
// can show the right fields before the claim is saved.
const PREAUTH_MASTER_SELECT = { name: true, mobile: true, preAuthTemplate: true, preAuthFormFile: true, preAuthFormName: true };

exports.getPreAuthTemplate = async (req, res) => {
  try {
    const { insuranceCompany, tpa } = req.query;
    const [insurer, tpaRow] = await Promise.all([
      insuranceCompany ? prisma.insuranceCompany.findUnique({ where: { id: String(insuranceCompany) }, select: PREAUTH_MASTER_SELECT }) : null,
      tpa ? prisma.tPA.findUnique({ where: { id: String(tpa) }, select: PREAUTH_MASTER_SELECT }) : null,
    ]);
    const form = pickPreAuthForm({ insurer, tpa: tpaRow });
    res.json({
      sections: PREAUTH_SECTIONS,
      template: describeTemplate(form.template),
      // A blank PDF is on file but there's no pre-fill mapping for it yet.
      blankOnly: !form.template && !!form.upload,
      // TPA-only insurer (PSU / Raheja QBE) with no TPA picked yet.
      tpaRequired: !tpaRow && insurerNeedsTpa(insurer?.name),
      // GIPSA declaration page gets appended (PSU insurers).
      gipsa: gipsaApplies(insurer?.name),
      payerKind: tpaRow ? 'tpa' : 'insurer',
      payerName: tpaRow?.name || insurer?.name || '',
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.downloadPreAuthPdf = async (req, res) => {
  try {
    const claim = await prisma.claim.findUnique({
      where: { id: req.params.id },
      include: {
        hospital: { include: { doctors: true } },
        insuranceCompany: { select: PREAUTH_MASTER_SELECT },
        tpa: { select: PREAUTH_MASTER_SELECT },
      },
    });
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    if (await claimOutOfScope(req.user, claim)) {
      return res.status(403).json({ message: "You can only view your own hospital's claims" });
    }
    if (!claim.tpa && insurerNeedsTpa(claim.insuranceCompany?.name)) {
      return res.status(400).json({
        message: `${claim.insuranceCompany.name} processes cashless claims only through a TPA — select the TPA on the claim to get its pre-auth form`,
      });
    }
    const { template, upload } = pickPreAuthForm({ insurer: claim.insuranceCompany, tpa: claim.tpa });
    const uploaded = upload && fs.existsSync(uploadPath(upload.file)) ? fs.readFileSync(uploadPath(upload.file)) : null;
    if (!template && !uploaded) {
      const payer = claim.tpa ? `TPA "${claim.tpa.name}"` : `insurer "${claim.insuranceCompany?.name || '-'}"`;
      return res.status(404).json({ message: `No pre-auth form is set up for ${payer} yet` });
    }

    // Pre-fill onto the uploaded PDF only when it has the mapped layout;
    // with no mapping at all, hand back the uploaded blank form as-is.
    let buf;
    if (template) {
      const base = uploaded && await layoutMatches(uploaded, template) ? uploaded : builtInBytes(template);
      buf = await renderPreAuthPdf(claim, template, base);
    } else {
      buf = uploaded;
    }
    // PSU insurers also need the GIPSA network declaration — fill it and
    // append it after the TPA's form so both print in one go.
    if (gipsaApplies(claim.insuranceCompany?.name)) {
      const gipsa = await renderPreAuthPdf(claim, GIPSA, builtInBytes(GIPSA));
      const out = await PDFDocument.load(buf, { ignoreEncryption: true });
      const extra = await PDFDocument.load(gipsa);
      (await out.copyPages(extra, extra.getPageIndices())).forEach((pg) => out.addPage(pg));
      buf = Buffer.from(await out.save());
    }
    const safeName = (claim.patientName || 'patient').replace(/[^\w.-]+/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="preauth-${safeName}.pdf"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.bulkBill = async (req, res) => {
  try {
    if (req.user?.role?.slug !== 'super_admin') {
      return res.status(403).json({ message: 'Only super admin can change bill status' });
    }
    const { ids, isBilled = true } = req.body;
    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ message: 'ids (array) is required' });
    }
    const targetIsBilled = !!isBilled;
    const { count } = await prisma.claim.updateMany({
      where: { id: { in: ids } },
      data: { isBilled: targetIsBilled, updatedById: req.user.id },
    });
    const label = targetIsBilled ? 'billed' : 'unbilled';
    invalidateDashboardCache();
    res.json({ message: `${count} claims marked as ${label}`, count });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

let _statusCache = null;
let _statusCacheExpiry = 0;
const STATUS_CACHE_TTL = 5 * 60 * 1000;

async function getCachedStatuses() {
  if (_statusCache && Date.now() < _statusCacheExpiry) return _statusCache;
  _statusCache = await prisma.claimStatus.findMany({
    where: { isActive: true, superAdminOnly: false },
    orderBy: { order: 'asc' },
    select: { slug: true, label: true, color: true },
  });
  _statusCacheExpiry = Date.now() + STATUS_CACHE_TTL;
  return _statusCache;
}

exports.invalidateStatusCache = () => { _statusCache = null; };

const DASHBOARD_CACHE_TTL = 30 * 1000;
const _dashboardCache = new Map();

// Clears the cached dashboard payloads so the next /dashboard request recomputes
// live. MUST be called by every claim mutation — otherwise the dashboard keeps
// serving a stale status breakdown that disagrees with the (uncached) claims
// list (e.g. still counting a claim as "Patient Admitted" after its status
// changed). Referenced inside handlers defined earlier in this file — safe
// because those bodies only run at request time, long after this initialises.
const invalidateDashboardCache = () => { _dashboardCache.clear(); };
exports.invalidateDashboardCache = invalidateDashboardCache;

exports.getDashboardStats = async (req, res) => {
  try {
    const { dateFrom, dateTo, hospital, insurance, claimType, refresh } = req.query || {};
    const userHospitalScope = await getUserHospitalScope(req.user);
    const referenceIds = req.user.referenceId ? await getReferenceHospitalIds(req.user) : null;
    const isScoped = !!userHospitalScope || !!referenceIds;

    const scopeWhere = userHospitalScope
      ? {
          hospitalId: userHospitalScope.length === 1 ? userHospitalScope[0] : { in: userHospitalScope },
          isDirectPatient: false,
        }
      : referenceIds
        ? { hospitalId: { in: referenceIds }, isDirectPatient: false, AND: [await getReferenceClaimWhere(req.user)] }
        : {};

    const filterWhere = { ...scopeWhere };
    if (hospital) {
      if (userHospitalScope) {
        if (userHospitalScope.includes(hospital)) filterWhere.hospitalId = hospital;
      } else if (referenceIds) {
        if (referenceIds.includes(hospital)) filterWhere.hospitalId = hospital;
      } else {
        filterWhere.hospitalId = hospital;
      }
    }
    if (insurance) filterWhere.insuranceCompanyId = insurance;
    if (claimType) {
      const types = String(claimType).split(',').map((t) => t.trim()).filter(Boolean);
      if (types.length === 1) filterWhere.claimType = types[0];
      else if (types.length > 1) filterWhere.claimType = { in: types };
    }
    if (dateFrom || dateTo) {
      const monthRange = {};
      if (dateFrom) {
        const d = new Date(dateFrom);
        if (!Number.isNaN(d.getTime())) { d.setHours(0, 0, 0, 0); monthRange.gte = d; }
      }
      if (dateTo) {
        const d = new Date(dateTo);
        if (!Number.isNaN(d.getTime())) { d.setHours(23, 59, 59, 999); monthRange.lte = d; }
      }
      if (Object.keys(monthRange).length) filterWhere.month = monthRange;
    }

    const now = new Date();
    const scopeKey = userHospitalScope ? `hosp:${userHospitalScope[0]}` : (req.user.referenceId ? `ref:${req.user.referenceId}` : 'admin');
    const filterKey = [dateFrom || '', dateTo || '', hospital || '', insurance || '', claimType || ''].join('|');
    const cacheKey = `${scopeKey}|${now.getFullYear()}-${now.getMonth()}|${filterKey}`;
    if (refresh !== '1') {
      const cached = _dashboardCache.get(cacheKey);
      if (cached && cached.expiry > Date.now()) {
        return res.json(cached.payload);
      }
    }

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const [
      filteredClaims,
      allStatuses,
      monthlySettledAgg,
      monthlySettledList,
      monthlyBilledClaims,
      hospitalStats,
    ] = await Promise.all([
      prisma.claim.findMany({
        where: filterWhere,
        select: {
          id: true,
          patientName: true,
          claimType: true,
          status: true,
          hospitalId: true,
          isDirectPatient: true,
          insuranceCompanyId: true,
          tpaId: true,
          month: true,
          createdAt: true,
          hospitalFinalBill: true,
          mouDiscount: true,
          deduction: true,
          finalApprovalAmount: true,
          finalApprovalDate: true,
          fileReceivedDate: true,
          courierSubmitDate: true,
          onlineSubmitDate: true,
          settlementAmount: true,
          tds: true,
          bankTransferAmount: true,
          settlementDate: true,
          hospital: { select: { id: true, name: true } },
          insuranceCompany: { select: { id: true, name: true } },
          tpa: { select: { id: true, name: true } },
        },
      }),
      getCachedStatuses(),
      prisma.claim.aggregate({
        where: {
          ...scopeWhere,
          status: 'settled',
          settlementDate: { gte: monthStart, lte: monthEnd },
        },
        _sum: { bankTransferAmount: true, finalApprovalAmount: true },
        _count: { _all: true },
      }),
      prisma.claim.findMany({
        where: { ...scopeWhere, status: 'settled', settlementDate: { gte: monthStart, lte: monthEnd } },
        select: {
          id: true, patientName: true, finalApprovalAmount: true,
          bankTransferAmount: true, settlementDate: true,
          hospital: { select: { name: true } },
        },
        orderBy: { settlementDate: 'desc' },
        take: 50,
      }),
      prisma.claim.findMany({
        where: { ...scopeWhere, isBilled: true, month: { gte: monthStart, lte: monthEnd } },
        select: { filePrice: true, filePriceOverridden: true, hospitalFinalBill: true, finalApprovalAmount: true, settlementAmount: true, hospitalId: true, isDirectPatient: true, claimType: true, month: true },
      }),
      isScoped
        ? Promise.resolve({ total: 0, active: 0, inactive: 0 })
        : prisma.hospital.groupBy({ by: ['isActive'], _count: { _all: true } }).then((rows) => {
            const active = rows.find((r) => r.isActive === true)?._count._all || 0;
            const inactive = rows.find((r) => r.isActive === false)?._count._all || 0;
            return { total: active + inactive, active, inactive };
          }),
    ]);

    const hospitalsNeedingCalc = [...new Set(
      monthlyBilledClaims
        .filter(c => !(c.filePriceOverridden && c.filePrice))
        .map(c => c.hospitalId)
        .filter(Boolean)
    )];
    const versionsByHospital = await buildVersionsByHospital(hospitalsNeedingCalc);

    // Legacy statusBreakdown & summary counts (kept for backwards compatibility & Account/Admin section)
    const countMap = {};
    for (const c of filteredClaims) {
      if (c.status) countMap[c.status] = (countMap[c.status] || 0) + 1;
    }
    const statusBreakdown = allStatuses.map(s => ({ slug: s.slug, label: s.label, color: s.color, count: countMap[s.slug] || 0 }));

    const settled      = countMap['settled']              || 0;
    const rejected     = countMap['claim_rejected']       || 0;
    const admitted     = countMap['admitted']             || 0;
    const discharged   = countMap['discharged_submitted'] || 0;
    const fileReceived = countMap['file_received']        || 0;
    const submitted    = countMap['file_submitted']       || 0;

    const totalSettlement = monthlySettledAgg._sum.bankTransferAmount || 0;
    const totalApprovalAmount = monthlySettledAgg._sum.finalApprovalAmount || 0;

    const settledList = monthlySettledList.map((c) => ({
      id: c.id,
      label: c.patientName,
      sub: c.hospital?.name || null,
      date: c.settlementDate,
      amount: round2(c.finalApprovalAmount || 0),
    }));

    let totalFilePrice = 0;
    for (const c of monthlyBilledClaims) {
      totalFilePrice += resolveClaimFilePrice(c, versionsByHospital);
    }

    const analytics = computeClaimDashboardAnalytics(filteredClaims, allStatuses);

    const payload = {
      total: filteredClaims.length,
      inProcess: admitted + discharged + fileReceived + submitted,
      completed: settled,
      rejected,
      admitted,
      discharged,
      fileReceived,
      submitted,
      statusBreakdown,
      hospitalCount: hospitalStats.total,
      hospitalActive: hospitalStats.active,
      hospitalInactive: hospitalStats.inactive,
      isHospitalUser: isScoped,
      monthlyStats: {
        totalSettlement,
        totalFilePrice,
        totalApprovalAmount,
        count: monthlySettledAgg._count._all || 0,
        settledList,
      },
      analytics,
    };
    _dashboardCache.set(cacheKey, { payload, expiry: Date.now() + DASHBOARD_CACHE_TTL });
    res.json(payload);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// One-shot repair for claims whose `status` was over-written to 'billed' by
// the pre-fix `invoice.issue` flow. Walks every claim currently at
// status='billed', looks up the invoice line item that billed it, and
// restores the prior status from `line.meta.priorStatus`. Falls back to
// 'settled' when no meta was captured (very old invoices). Super-admin only.
exports.fixBilledStatus = async (req, res) => {
  try {
    if (req.user?.role?.slug !== 'super_admin') {
      return res.status(403).json({ message: 'Super-admin only' });
    }

    // 1. Every claim currently reading 'billed' — we don't touch anything
    //    else, so a claim whose real status IS 'billed' (a claim-status-master
    //    row someone actually defined) will still get restored to whatever
    //    the line-item meta says. Callers can review the returned counts.
    const stuckClaims = await prisma.claim.findMany({
      where: { status: 'billed' },
      select: { id: true },
    });
    if (!stuckClaims.length) {
      return res.json({ scanned: 0, restored: 0, skipped: 0, buckets: {} });
    }
    const stuckIds = stuckClaims.map((c) => c.id);

    // 2. Pull every invoice line item that billed these claims. The most
    //    recent issued/paid line wins (multiple invoices for the same claim
    //    means the newest one carries the truest priorStatus snapshot).
    const lines = await prisma.invoiceLineItem.findMany({
      where: {
        claimId: { in: stuckIds },
        lineType: 'claim_tpa_desk',
        invoice: { status: { in: ['issued', 'partially_paid', 'paid'] } },
      },
      select: { claimId: true, meta: true, invoice: { select: { issuedAt: true, createdAt: true } } },
    });
    // Newest first — later assignments win over earlier ones.
    lines.sort((a, b) => {
      const ta = new Date(a.invoice?.issuedAt || a.invoice?.createdAt || 0).getTime();
      const tb = new Date(b.invoice?.issuedAt || b.invoice?.createdAt || 0).getTime();
      return ta - tb;
    });
    const priorByClaim = new Map();
    for (const line of lines) {
      const prior = line.meta?.priorStatus;
      if (prior && prior !== 'billed') priorByClaim.set(line.claimId, prior);
    }

    // 3. Bucket claim ids by the status we want to restore, then do one
    //    updateMany per bucket. Claims with no captured priorStatus fall
    //    into the 'settled' bucket (the historical default fallback).
    const buckets = new Map();
    const pushInto = (status, claimId) => {
      if (!buckets.has(status)) buckets.set(status, []);
      buckets.get(status).push(claimId);
    };
    let skipped = 0;
    for (const id of stuckIds) {
      const prior = priorByClaim.get(id);
      if (prior) pushInto(prior, id);
      else { pushInto('settled', id); skipped++; }
    }

    let restored = 0;
    const bucketCounts = {};
    await prisma.$transaction(async (tx) => {
      for (const [status, ids] of buckets) {
        if (!ids.length) continue;
        const result = await tx.claim.updateMany({
          where: { id: { in: ids } },
          data: { status },
        });
        restored += result.count;
        bucketCounts[status] = result.count;
      }
    });

    // Dashboard totals depend on status; bust the cache so the UI reflects
    // the repair immediately without waiting for the 30s TTL to lapse.
    invalidateDashboardCache();

    res.json({
      scanned: stuckIds.length,
      restored,
      // Skipped = restored to fallback 'settled' because there was no meta
      // priorStatus captured (very old invoice, before the meta was added).
      skipped,
      buckets: bucketCounts,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
