const prisma = require('../config/prisma');
const { effectiveReference } = require('../utils/referenceVersions');
const { toResponse } = require('../utils/toResponse');
const calculateFilePrice = require('../utils/calculateFilePrice');
const { loadServiceClaimTypesMap, attachClaimTypes } = require('../utils/billingServiceClaimTypes');
const { resolveRateVersion } = require('../utils/rateVersions');
const calculateInvoiceTotals = require('../utils/calculateInvoiceTotals');
const { reserveNextInvoiceNumber } = require('../utils/invoiceSequence');
const renderInvoicePdf = require('../utils/renderInvoicePdf');
const { getInvoiceTemplate } = require('./siteSettingController');
const { writeReferenceCommissionFlow, clearReferenceCommissionFlow, SOURCE_TYPE: COMMISSION_SOURCE_TYPE } = require('../utils/referenceCommissionFlow');
const { recomputeInvoicePaidStatus } = require('../utils/invoicePaidRollup');
const { round2 } = require('../utils/money');
const { normalizeQtyRateLine } = require('../utils/lineQty');

// Built / claim / imported lines carry only `amount`. Give them the qty/rate
// shape (rate = amount, qty = 1) so the uniform QTY/RATE table displays them
// sensibly and edits recompute from rate; `amount` itself is unchanged.
const withLineQtyDefaults = (line) => ({
  ...line,
  rate: round2(Number(line.amount) || 0),
  qtyRaw: '1',
  qtyIsPercent: false,
  qtyValue: 1,
});

// Normalize a wizard manual item into a stored line. The new wizard sends
// `rate` + `qtyRaw`; fall back to a bare `amount` (rate x 1) for older callers.
const manualItemToLine = (m) => {
  const description = String(m?.description || '').slice(0, 300).trim();
  const hasQtyRate = m?.rate != null || m?.qtyRaw != null || m?.qty != null;
  const { rate, qtyRaw, qtyIsPercent, qtyValue, amount } = hasQtyRate
    ? normalizeQtyRateLine({ rate: m.rate, qtyRaw: m.qtyRaw ?? m.qty })
    : normalizeQtyRateLine({ rate: m?.amount });
  return { description, rate, qtyRaw, qtyIsPercent, qtyValue, amount };
};

// Resolve a Party for a free-text party-bill name, so imported direct-patient /
// "Party" invoices attach to the party ledger the way hospital invoices do via
// their hospital's party. Reuse an existing party of the same name — a standalone
// one first, else a reference's party (a referrer who is also billed directly is
// the same entity) — before creating a new standalone. Hospital-linked parties
// are skipped to avoid conflating a patient bill with a hospital of the same
// name. Returns null for an empty name.
const resolvePartyIdByName = async (name) => {
  const n = (name || '').trim();
  if (!n) return null;
  const standalone = await prisma.party.findFirst({ where: { name: n, hospitalId: null, referenceId: null }, select: { id: true } });
  if (standalone) return standalone.id;
  const referenceLinked = await prisma.party.findFirst({ where: { name: n, hospitalId: null, referenceId: { not: null } }, select: { id: true } });
  if (referenceLinked) return referenceLinked.id;
  return (await prisma.party.create({ data: { name: n } })).id;
};

// Resolve (find-or-create) the Party that represents a hospital, so hospital
// bills attach to the party ledger. Mirrors the single-create path (exports.create)
// — without this, bulk-imported hospital invoices kept partyId = null and never
// showed in the hospital's party ledger/balance. Returns null for a missing id.
const resolvePartyIdByHospital = async (hospitalId) => {
  if (!hospitalId) return null;
  let party = await prisma.party.findUnique({ where: { hospitalId }, select: { id: true } });
  if (!party) {
    const h = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { name: true, phone: true, email: true, address: true, state: true, isActive: true } });
    if (h) party = await prisma.party.create({ data: { name: h.name, phone: h.phone || '', email: h.email || '', billingAddress: h.address || '', state: h.state || '', hospitalId, isActive: h.isActive } });
  }
  return party?.id || null;
};

// Rejected claims stay billable — the operator wants them on the hospital's
// invoice with whatever amount they resolve to (often ₹0 when finalApproval is 0)
// so the bill reflects work done regardless of outcome. Only 'cancelled' claims
// (withdrawn entirely) are excluded from bulk billing.
const EXCLUDED_CLAIM_STATUSES = ['cancelled'];

const parseMonth = (input) => {
  if (!input) return null;
  const d = new Date(input);
  if (isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

const monthEnd = (month) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));

const norm = (s) => String(s || '').trim().toLowerCase();

// Loose date parser for bulk import — YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, serial.
const parseImportDate = (val) => {
  if (val === undefined || val === null || val === '') return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Math.round((Number(s) - 25569) * 86400 * 1000));
    return isNaN(d.getTime()) ? null : d;
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return (isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1) ? null : d; }
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) {
    let [, a, b, yy] = m;
    if (yy.length === 2) yy = '20' + yy;
    let day = +a, month = +b;
    if (month > 12 && day <= 12) { const t = day; day = month; month = t; }
    if (!day || !month || day > 31 || month > 12) return null;
    const d = new Date(Date.UTC(+yy, month - 1, day));
    return (isNaN(d.getTime()) || d.getUTCMonth() !== month - 1) ? null : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

// Month cell → first-of-month UTC. Accepts YYYY-MM, YYYY/MM, MM/YYYY, full dates,
// and Excel date cells (frontend coerces those to ISO already).
const parseInvoiceMonth = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const s = String(val).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (m) { const mo = +m[2]; return mo >= 1 && mo <= 12 ? new Date(Date.UTC(+m[1], mo - 1, 1)) : null; }
  m = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (m) { const mo = +m[1]; return mo >= 1 && mo <= 12 ? new Date(Date.UTC(+m[2], mo - 1, 1)) : null; }
  const d = parseImportDate(s);
  return d ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)) : null;
};

const invoiceInclude = {
  hospital: { select: { id: true, name: true, invoiceName: true, isDirect: true, address: true, city: true, state: true, pincode: true, phone: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  issuedBy: { select: { id: true, name: true, email: true } },
  tdsRateMaster: { select: { id: true, taxName: true, rate: true, section: true } },
  lineItems: { orderBy: { order: 'asc' } },
};

// Lean include for the invoice list view — drops `lineItems` (the main weight,
// 50+ TPA Desk rows per invoice), createdBy/issuedBy/tdsRateMaster, and pares
// `hospital` down to the columns the list table actually renders. Cuts the
// response payload by ~95% on heavy months. We keep just the first TPA-desk
// line's description so the list can render the patient name on direct-
// patient invoices (and the download-filename helper can pull the same).
const invoiceListInclude = {
  hospital: { select: { id: true, name: true, invoiceName: true, isDirect: true } },
  lineItems: {
    where: { lineType: 'claim_tpa_desk' },
    select: { lineType: true, description: true },
    orderBy: { order: 'asc' },
    take: 1,
  },
};

const resolveTdsRate = async (tdsRateId, fallbackRate) => {
  if (!tdsRateId) return { rate: fallbackRate || 0, name: '', section: '' };
  const r = await prisma.tdsRate.findUnique({ where: { id: tdsRateId } });
  if (!r) {
    const err = new Error('TDS rate not found');
    err.status = 400;
    throw err;
  }
  return { rate: r.rate || 0, name: r.taxName, section: r.section };
};

// Builds the `versionsByHospital` map `resolveRateVersion` expects:
// { [hospitalId]: [{ effectiveFromMonth, billingServices }] }. Fetches every
// HospitalRateVersion for the given hospital ids (each hospital currently has
// exactly one, the base version with effectiveFromMonth=null) and runs each
// version's billingServices through the SAME `withClaimTypes` processing
// (activeOf + attachClaimTypes) the old flat `hospital.billingServices` /
// branch `billingServices` lists went through. Deliberately does NOT filter
// by billingType here — a version's list must keep BOTH the per-claim
// (slab/percentage) and fixed (fixed_monthly/fixed_onetime) services, because
// buildInvoiceLines derives both line categories from the resolved version.
const buildVersionsByHospital = async (hospitalIds, withClaimTypes) => {
  const versionsByHospital = {};
  if (!hospitalIds.length) return versionsByHospital;
  const versions = await prisma.hospitalRateVersion.findMany({
    where: { hospitalId: { in: hospitalIds } },
    select: {
      hospitalId: true,
      effectiveFromMonth: true,
      billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } },
    },
  });
  for (const v of versions) {
    (versionsByHospital[v.hospitalId] = versionsByHospital[v.hospitalId] || []).push({
      effectiveFromMonth: v.effectiveFromMonth,
      billingServices: withClaimTypes(v.billingServices),
    });
  }
  return versionsByHospital;
};

// Build the line items + totals for a (hospital, month) without persisting.
// Returns { lines, totals, hospital, claims }.
// When `claimIds` is supplied, the line set is restricted to those claims and
// the month/discharge filters are dropped — the caller has already vetted the
// selection (bulk "Generate Bill" flow), so we trust it. This is what lets
// rejected/no-discharge claims flow through when the operator explicitly picks
// them.
// `bulkContext` — optional shared preload used by the /invoices/preview-bulk
// controller. When set, buildInvoiceLines skips its per-group queries for
// hospital and claims and reads from the passed maps instead.
// This collapses O(N × 4) roundtrips into O(4) for N-hospital selections
// (the N=23 case that dominated the 2.5-3s wall-clock on WAN links).
const buildInvoiceLines = async (hospitalId, month, { adjustments = [], tdsRateId, gstRateOverride, claimIds, discount = 0, taxInclusive = false, isDirectPatient = false, includeFixedServices = true, preloadedTpl = null, bulkContext = null } = {}) => {
  const hasClaimIds = Array.isArray(claimIds) && claimIds.length > 0;
  // Parent/branch scope: when `hospitalId` is a parent hospital, its branches'
  // claims are billable on this (the parent's) invoice too. Branch hospitals
  // are loaded WITH their billingServices so each claim can be priced from its
  // OWN hospital's rates. Direct-patient claims have no hospital relation so the
  // scope doesn't apply. Standalone hospitals return [] here (indexed lookup)
  // and behave exactly as before.
  const branchHospitals = isDirectPatient
    ? []
    : await prisma.hospital.findMany({
        where: { parentHospitalId: hospitalId },
        include: { billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } } },
      });
  const scopeIds = [hospitalId, ...branchHospitals.map((b) => b.id)];
  // For direct-patient invoices the claims have no hospital relation of
  // their own — `hospitalId` is the chosen *target* hospital (used for
  // billing services + template lookups). The claim query must skip the
  // hospitalId filter in that case; the caller is expected to pre-validate
  // the claim IDs all belong together (isDirectPatient=true, same month).
  const claimWhere = {
    ...(isDirectPatient ? {} : { hospitalId: { in: scopeIds } }),
    // Only scope by month/discharge when the caller is asking for "all
    // billable claims in this month" (no explicit claimIds). If claimIds are
    // supplied the operator's selection wins — include the claim even if it
    // has no discharge date or the discharge falls outside `month`.
    ...(hasClaimIds ? {} : { dateOfDischarge: { gte: month, lt: monthEnd(month) } }),
    isBilled: false,
    status: { notIn: EXCLUDED_CLAIM_STATUSES },
    ...(isDirectPatient ? { isDirectPatient: true } : {}),
  };
  if (hasClaimIds) {
    claimWhere.id = { in: claimIds };
  }

  // All reads below are independent — fire them in parallel so the
  // controller pays one network roundtrip's latency instead of four. On the
  // common 50-claim invoice this trims ~30-40% off the buildInvoiceLines
  // wall-clock time. `billingServices` is only needed for regular invoices
  // (slab / fixed lines); direct-patient invoices use the hospital purely as
  // a billing-template reference, so skip the heavy include there.
  // `preloadedTpl` lets the bulk-preview controller fetch the template once
  // and share it across all groups instead of paying the two-query cost per
  // group.
  const preHospital = bulkContext?.hospitals?.get(hospitalId);
  const preClaims = bulkContext?.claimsById && hasClaimIds
    ? claimIds.map((id) => bulkContext.claimsById.get(id)).filter(Boolean)
    : null;

  const [hospital, claims, tpl, directPatientServices] = await Promise.all([
    preHospital
      ? Promise.resolve(preHospital)
      : (isDirectPatient
        ? prisma.hospital.findUnique({ where: { id: hospitalId } })
        : prisma.hospital.findUnique({
            where: { id: hospitalId },
            include: { billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } } },
          })),
    preClaims
      ? Promise.resolve(preClaims)
      : prisma.claim.findMany({
          where: claimWhere,
          select: {
            id: true, patientName: true, ccnNo: true, hospitalFinalBill: true, finalApprovalAmount: true, settlementAmount: true,
            filePrice: true, filePriceOverridden: true, claimType: true, hospitalId: true,
            // Needed by resolveRateVersion to pick the rate version in effect
            // for THIS claim (vs. the invoice's own billing month).
            month: true,
          },
        }),
    preloadedTpl ? Promise.resolve(preloadedTpl) : getInvoiceTemplate(),
    // Global direct-patient billing services — a single super-admin-managed
    // list drives every direct-patient invoice regardless of the reference
    // hospital picked. Skipped for regular invoices to save the roundtrip.
    isDirectPatient
      ? prisma.directPatientBillingService.findMany({
          where: { isActive: true },
          include: { slabs: { orderBy: { order: 'asc' } } },
        })
      : Promise.resolve([]),
  ]);
  if (!hospital) {
    const err = new Error('Hospital not found');
    err.status = 404;
    throw err;
  }

  // Regular invoices price each claim from its OWN hospital's rate version in
  // effect for the claim's billing month (see versionsByHospital below), so a
  // branch claim billed on the parent's invoice costs the same as it would on
  // its own branch invoice, and a past/future claim prices at the version that
  // was/will be active then instead of the hospital's current flat rate.
  // Direct-patient invoices ignore the reference hospital and rate versioning
  // entirely — they use the global DirectPatientBillingService config
  // (`services` below) for every claim and for the fixed section.
  const activeOf = (list) => (list || []).filter((s) => s.isActive);
  // Claim-type applicability lives on the BillingServiceName master (keyed by
  // name), not on the per-hospital service row. Attach it so calculateFilePrice
  // can skip services that don't apply to a claim's type — matching how the
  // claims report / claim detail price a claim. Without this a cashless claim
  // also picks up REIMBURSEMENT/GRIEVANCE services and the file price inflates
  // (e.g. ₹3,500 → ₹41,628). Direct-patient services carry no claimTypes, so
  // their pricing is unaffected.
  const svcClaimTypeMap = isDirectPatient
    ? {}
    : (bulkContext?.svcClaimTypeMap || await loadServiceClaimTypesMap());
  const withClaimTypes = (list) => attachClaimTypes(activeOf(list), svcClaimTypeMap);
  const services = isDirectPatient
    ? directPatientServices.filter((s) => s.isActive)
    : withClaimTypes(hospital.billingServices);

  // Display name keyed by hospital id, across the billing target and every
  // branch that can contribute a claim (used for the "sourceHospitalName" tag
  // on branch-origin lines below — unrelated to rate versioning).
  const hospitalNameById = new Map();
  // Per-hospital rate versions, resolved by month per claim below (and by the
  // invoice's own month for fixed services further down) — NOT a flat
  // `hospital.billingServices` snapshot, which would union every version's
  // services together once a hospital has more than one. Direct-patient
  // invoices never resolve by hospital rate version (they price off the
  // single global `services` list above), so this stays empty there.
  let versionsByHospital = {};
  if (!isDirectPatient) {
    hospitalNameById.set(hospitalId, hospital.name);
    for (const b of branchHospitals) hospitalNameById.set(b.id, b.name);
    versionsByHospital = await buildVersionsByHospital(
      [hospitalId, ...branchHospitals.map((b) => b.id)],
      withClaimTypes,
    );
  }
  // The service list that prices a given claim: its own hospital's rate
  // version in effect for the CLAIM's month (regular invoices); the single
  // global list for direct-patient.
  const resolveClaimServices = (c) =>
    isDirectPatient ? services : resolveRateVersion(versionsByHospital[c.hospitalId] || [], c.month);

  // 1. TPA Desk per claim (slab/percentage). A claim's amount + metadata are
  // resolved from its own hospital's service list, so name/fallback lookups
  // gather across ALL service lists in scope. When a claim's hospital has no
  // active services we fall back to the claim-type-mapped "TPA DESK SERVICE -
  // …" master line (client convention: CASHLESS → cashless claims, etc.).
  const allServiceLists = isDirectPatient ? [services] : claims.map(resolveClaimServices);
  const allSlabServices = allServiceLists.flat().filter((s) => s.billingType === 'per_claim_slab' || s.billingType === 'percentage');
  const anyUseDefault = allServiceLists.some((list) => list.length === 0);
  const [serviceNameRows, fallbackRows] = await Promise.all([
    allSlabServices.length
      ? prisma.billingServiceName.findMany({
          where: { name: { in: [...new Set(allSlabServices.map((s) => s.serviceName))] } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    anyUseDefault
      ? prisma.billingServiceName.findMany({
          where: { isActive: true },
          select: { id: true, name: true, claimTypes: true },
        })
      : Promise.resolve([]),
  ]);
  const nameToGlobalId = new Map(serviceNameRows.map((r) => [r.name, r.id]));
  // Pick the first master row whose claimTypes contains the claim's type, else
  // the documented "TPA DESK SERVICE - CASHLESS" default (null if even that is
  // unseeded, so the caller uses the literal string). Only called when the
  // claim's own hospital has no active services.
  const pickFallbackForClaim = (claimType) => {
    if (claimType) {
      const match = fallbackRows.find((r) => Array.isArray(r.claimTypes) && r.claimTypes.includes(claimType));
      if (match) return match;
    }
    return fallbackRows.find((r) => r.name === 'TPA DESK SERVICE - CASHLESS') || null;
  };

  let order = 0;
  // Unified per-claim TPA desk emission: regular and direct-patient invoices
  // share the same shape. Each claim is priced from its own hospital's list
  // (`cSvc`) via calculateFilePrice, respecting an existing filePrice override.
  const tpaDeskLines = claims.map((c) => {
      const cSvc = resolveClaimServices(c);
      const cUseDefault = cSvc.length === 0;
      const amount = c.filePriceOverridden
        ? c.filePrice
        : calculateFilePrice(cSvc, c.hospitalFinalBill, c.finalApprovalAmount, c.claimType, c.settlementAmount);
      // The slab/percentage service that drives the line's billing-service
      // metadata. Prefer one that actually applies to this claim's type (empty
      // claimTypes = universal), so the stored billingServiceNameId matches the
      // service that priced the amount; fall back to the first slab/percentage
      // service otherwise.
      const isSlabOrPct = (s) => s.billingType === 'per_claim_slab' || s.billingType === 'percentage';
      const appliesToClaim = (s) =>
        !c.claimType || !(Array.isArray(s.claimTypes) && s.claimTypes.length) || s.claimTypes.includes(c.claimType);
      const svc = cSvc.find((s) => isSlabOrPct(s) && appliesToClaim(s)) || cSvc.find(isSlabOrPct);
      const fallback = cUseDefault ? pickFallbackForClaim(c.claimType) : null;
      const prefix = cUseDefault
        ? (fallback?.name || 'TPA DESK SERVICE - CASHLESS')
        : 'TPA Desk';
      // Tag lines whose claim came from a *branch* (not the billing target) so
      // the operator sees each claim's origin on a consolidated parent invoice.
      const fromBranch = !isDirectPatient && c.hospitalId && c.hospitalId !== hospitalId;
      return {
        lineType: 'claim_tpa_desk',
        description: `${prefix} — ${c.patientName}${c.ccnNo ? ` (CCN ${c.ccnNo})` : ''}`,
        amount,
        order: order++,
        claimId: c.id,
        // Direct-patient invoices reference the global service ids —
        // consumers keying off billingServiceId need to disambiguate by
        // looking at invoice.isDirectPatient (it's a different id space, and
        // for regular invoices it's version-specific — see billingServiceNameId
        // below for the stable, version-independent identifier).
        billingServiceId: svc?.id || null,
        billingServiceNameId: svc
          ? (nameToGlobalId.get(svc.serviceName) || null)
          : (fallback?.id || null),
        meta: {
          hospitalFinalBill: c.hospitalFinalBill,
          finalApprovalAmount: c.finalApprovalAmount,
          overridden: c.filePriceOverridden,
          defaultCashlessTpa: cUseDefault || undefined,
          claimType: cUseDefault ? (c.claimType || null) : undefined,
          directPatient: isDirectPatient || undefined,
          sourceHospitalId: fromBranch ? c.hospitalId : undefined,
          sourceHospitalName: fromBranch ? (hospitalNameById.get(c.hospitalId) || null) : undefined,
        },
      };
    });

  // 2. Fixed services, resolved from the INVOICE's own hospital rate version
  // in effect for the invoice's billing month (`month`) — not a flat live
  // list — so re-pricing a past/future month's draft picks up the version
  // that was/will-be active then. Direct-patient invoices are unaffected (no
  // rate versions; `services` is the single global list computed above).
  // `includeFixedServices=false` (operator toggle in the bulk wizard) skips
  // the whole section — no monthly/one-time lines, and we avoid the
  // prior-onetime gate query entirely.
  const invoiceServices = isDirectPatient
    ? services
    : resolveRateVersion(versionsByHospital[hospitalId] || [], month);
  const fixedMonthly = includeFixedServices ? invoiceServices.filter((s) => s.billingType === 'fixed_monthly') : [];
  const fixedOnetime = includeFixedServices ? invoiceServices.filter((s) => s.billingType === 'fixed_onetime') : [];

  // Master BillingServiceName ids for every fixed service in scope (monthly +
  // one-time), resolved up front — the dedupe gate right below needs it to
  // key on the SAME stable id a persisted line stores (`billingServiceNameId`,
  // keyed off the name-keyed master row), not `billingServiceId`. A
  // HospitalBillingService id is now version-specific (each rate version
  // mints its own rows with fresh ids), so matching prior invoices by
  // `billingServiceId` would never hit once a hospital gets a second version
  // — the one-time fee would silently get re-billed every month.
  const allFixedSvcRows = [...fixedMonthly, ...fixedOnetime];
  const fixedNameRows = allFixedSvcRows.length
    ? await prisma.billingServiceName.findMany({
        where: { name: { in: [...new Set(allFixedSvcRows.map((s) => s.serviceName))] } },
        select: { id: true, name: true },
      })
    : [];
  const fixedNameMap = new Map(fixedNameRows.map((r) => [r.name, r.id]));

  // Gate fixed_onetime: once a fixed one-time line has been added to ANY
  // non-void invoice in the SAME stream, it must not repeat on future
  // previews. For regular invoices the stream is scoped to the specific
  // hospital. For direct-patient invoices the stream is global — the same
  // config drives every direct-patient invoice regardless of the picked
  // reference hospital, so we check across all isDirectPatient:true
  // invoices. Void invoices don't count in either case.
  let onetimeIncluded = [];
  if (fixedOnetime.length) {
    const onetimeNameIds = [...new Set(
      fixedOnetime.map((s) => fixedNameMap.get(s.serviceName)).filter(Boolean),
    )];
    // Direct-patient only: a fixed_onetime service whose serviceName has no
    // BillingServiceName master match gets billingServiceNameId: null when
    // billed (see `billingServiceNameId: fixedNameMap.get(...) || null`
    // below), so the name-keyed gate above can never match it and the fee
    // would silently be re-billed every month. DirectPatientBillingService
    // ids ARE stable on this stream (no rate versions), so fall back to the
    // legacy billingServiceId for just those null-name-id services. The
    // hospital path deliberately does NOT get this fallback —
    // HospitalBillingService ids are version-specific (see comment above).
    const onetimeIdFallbacks = isDirectPatient
      ? [...new Set(
          fixedOnetime.filter((s) => !fixedNameMap.get(s.serviceName)).map((s) => s.id),
        )]
      : [];
    const priorOnetimeRows = (onetimeNameIds.length || onetimeIdFallbacks.length)
      ? await prisma.invoiceLineItem.findMany({
          where: {
            OR: [
              ...(onetimeNameIds.length ? [{ billingServiceNameId: { in: onetimeNameIds } }] : []),
              ...(onetimeIdFallbacks.length
                ? [{ billingServiceNameId: null, billingServiceId: { in: onetimeIdFallbacks } }]
                : []),
            ],
            invoice: isDirectPatient
              ? { isDirectPatient: true, status: { not: 'void' } }
              : { hospitalId, status: { not: 'void' } },
          },
          select: { billingServiceNameId: true, billingServiceId: true },
        })
      : [];
    const usedNameIds = new Set(priorOnetimeRows.map((r) => r.billingServiceNameId).filter(Boolean));
    const usedIdFallbacks = new Set(
      priorOnetimeRows.filter((r) => !r.billingServiceNameId).map((r) => r.billingServiceId),
    );
    onetimeIncluded = fixedOnetime.filter((s) => {
      const nameId = fixedNameMap.get(s.serviceName);
      if (nameId) return !usedNameIds.has(nameId);
      // No master-name match: direct-patient falls back to billingServiceId;
      // the hospital path is left exactly as before (always included).
      return isDirectPatient ? !usedIdFallbacks.has(s.id) : true;
    });
  }

  // `fixedNameMap` already covers fixedMonthly + fixedOnetime (a superset of
  // fixedSvcRowsAll below), so no repeat master-name fetch is needed here.
  const fixedSvcRowsAll = [...fixedMonthly, ...onetimeIncluded];

  const fixedServiceLines = fixedSvcRowsAll.map((s) => {
    const isOneTime = s.billingType === 'fixed_onetime';
    const isInsWise = Boolean(s.overLimitInsuranceWise);
    const insurerIds = Array.isArray(s.overLimitInsurerIds) ? s.overLimitInsurerIds : [];
    const tpaIds = Array.isArray(s.overLimitTpaIds) ? s.overLimitTpaIds : [];
    // For fixed_onetime + Insurance Wise: the configured amount is the
    // per-company fee (e.g. empanelment tie-up). Multiply by the number of
    // selected insurance companies + TPAs. The same flag on fixed_monthly
    // drives a different feature (over-limit insurer filter), so we don't
    // multiply there.
    const companyCount = (isOneTime && isInsWise) ? insurerIds.length + tpaIds.length : 0;
    const perAmount = Number(s.fixedAmount) || 0;
    const amount = companyCount > 0 ? perAmount * companyCount : perAmount;
    const billingLabel = isOneTime ? 'One-time' : 'Monthly';
    // Use "Rs." rather than "₹" — the invoice PDF renders with PDFKit's
    // built-in Helvetica, which uses WinAnsi encoding and has no glyph
    // for U+20B9, so ₹ would fall back to an apostrophe in the PDF.
    const description = companyCount > 0
      ? `${s.serviceName} — ${billingLabel} (${companyCount} companies × Rs. ${perAmount.toLocaleString('en-IN')})`
      : `${s.serviceName} — ${billingLabel}`;
    return {
      lineType: 'service_fixed',
      description,
      amount,
      order: order++,
      claimId: null,
      billingServiceId: s.id,
      billingServiceNameId: fixedNameMap.get(s.serviceName) || null,
      meta: {
        billingType: s.billingType,
        ...(companyCount > 0 ? { perCompanyAmount: perAmount, companyCount } : {}),
      },
    };
  });

  // 3. Adjustments (operator-supplied)
  const adjustmentLines = (Array.isArray(adjustments) ? adjustments : [])
    .filter((a) => a && a.description)
    .map((a) => ({
      lineType: 'adjustment',
      description: String(a.description).slice(0, 200),
      amount: round2(Number(a.amount) || 0),
      order: order++,
      claimId: null,
      billingServiceId: null,
      billingServiceNameId: null,
      meta: {},
    }));

  // 4. Previous balance is never folded into a bill's own totals — the old
  //    bills stay open on their own, so folding them in double-counted
  //    receivables. The PDF shows the hospital's running Balance Payable
  //    instead (see previousPendingFor).
  const previousBalance = 0;

  // Resolve TDS + GST: per-invoice override wins, otherwise the site-wide
  // default from Settings → Tax & Numbering Defaults. The per-hospital
  // gstRate/tdsRate/tdsRateId columns were retired 2026-06-16 — both are
  // platform-wide now. `tpl` was fetched in parallel above.
  // In bulk-preview mode the shared context memoises TDS lookups so the
  // same platform-default rate isn't re-fetched N times.
  const effectiveTdsRateId = tdsRateId || tpl.invoice_default_tds_rate_id || null;
  let tds;
  if (!effectiveTdsRateId) {
    tds = { rate: 0, name: '', section: '' };
  } else if (bulkContext?.tdsCache?.has(effectiveTdsRateId)) {
    tds = bulkContext.tdsCache.get(effectiveTdsRateId);
  } else {
    tds = await resolveTdsRate(effectiveTdsRateId, 0);
    if (bulkContext?.tdsCache) bulkContext.tdsCache.set(effectiveTdsRateId, tds);
  }

  let effectiveGstRate = 0;
  if (gstRateOverride !== undefined && gstRateOverride !== null && gstRateOverride !== '') {
    effectiveGstRate = Number(gstRateOverride) || 0;
  } else {
    effectiveGstRate = Number(tpl.invoice_default_gst_rate) || 0;
  }

  const totals = calculateInvoiceTotals({
    tpaDeskLines,
    fixedServiceLines,
    adjustmentLines,
    gstRate: effectiveGstRate,
    tdsRate: tds.rate,
    previousBalance,
    discount,
    taxInclusive,
  });

  return {
    hospital,
    claims,
    lines: [...tpaDeskLines, ...fixedServiceLines, ...adjustmentLines],
    totals: { ...totals, gstRate: effectiveGstRate, tdsRate: tds.rate, tdsName: tds.name, tdsSection: tds.section, tdsRateId: effectiveTdsRateId },
    // Surface the resolved template so callers (create, issue) can reuse it
    // without a second getInvoiceTemplate roundtrip.
    template: tpl,
  };
};

exports.preview = async (req, res) => {
  try {
    const { hospitalId, month: rawMonth, adjustments, tdsRateId, gstRate, claimIds, discount, taxInclusive, includeFixedServices } = req.body;
    const month = parseMonth(rawMonth);
    if (!hospitalId || !month) return res.status(400).json({ message: 'hospitalId and month (YYYY-MM-01) are required' });
    const built = await buildInvoiceLines(hospitalId, month, { adjustments, tdsRateId, gstRateOverride: gstRate, claimIds, discount, taxInclusive: !!taxInclusive, includeFixedServices: includeFixedServices !== false });
    res.json({
      hospital: toResponse(built.hospital),
      month,
      lines: built.lines,
      totals: built.totals,
      hasContent: built.lines.length > 0,
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

// Group selected claims by (hospital, dischargeMonth) and return one draft
// preview per group. Used by the "Generate Bill" flow on the Claims Report
// page so the operator can step through every hospital invoice that the
// selection produces before committing.
exports.previewBulk = async (req, res) => {
  try {
    const { claimIds, tdsRateId, gstRate, includeFixedServices } = req.body;
    const includeFixed = includeFixedServices !== false;
    if (!Array.isArray(claimIds) || !claimIds.length) {
      return res.status(400).json({ message: 'claimIds (non-empty array) is required' });
    }

    // Pull every selected claim WITHOUT the billable filter so we can tell
    // the user exactly which ones were skipped and why. Includes the extra
    // columns (`ccnNo`, `hospitalFinalBill`, `finalApprovalAmount`,
    // `filePrice`, `filePriceOverridden`) that `buildInvoiceLines` needs —
    // by pulling them here we skip a per-group `claim.findMany` roundtrip.
    const allSelected = await prisma.claim.findMany({
      where: { id: { in: claimIds } },
      select: {
        id: true, srNo: true, patientName: true, status: true,
        isBilled: true, hospitalId: true, dateOfDischarge: true,
        dateOfAdmit: true, month: true, isDirectPatient: true, claimType: true,
        ccnNo: true, hospitalFinalBill: true, finalApprovalAmount: true, settlementAmount: true,
        filePrice: true, filePriceOverridden: true,
      },
    });

    const skipped = [];
    const hospitalClaims = [];
    const directPatientClaims = [];
    for (const c of allSelected) {
      // Missing discharge date no longer skips the claim — rejected / mid-flight
      // claims may not have one yet, and the operator wants them on the invoice
      // regardless. Grouping falls back to dateOfAdmit below.
      if (c.isBilled) {
        skipped.push({ id: c.id, srNo: c.srNo, patientName: c.patientName, reason: 'already billed' });
      } else if (EXCLUDED_CLAIM_STATUSES.includes(c.status)) {
        skipped.push({ id: c.id, srNo: c.srNo, patientName: c.patientName, reason: c.status });
      } else if (c.isDirectPatient) {
        // Direct-patient claims flow into their own bucket. The drawer prompts
        // the operator to pick a target hospital (reference only — no slabs
        // are auto-applied), then they add manual line items for services.
        directPatientClaims.push(c);
      } else if (!c.hospitalId) {
        skipped.push({ id: c.id, srNo: c.srNo, patientName: c.patientName, reason: 'no hospital' });
      } else {
        hospitalClaims.push(c);
      }
    }

    if (!hospitalClaims.length && !directPatientClaims.length) {
      return res.status(400).json({
        message: 'No billable claims in selection',
        skipped,
      });
    }

    // Group by (billing hospital, claim month) — one invoice per hospital PER
    // MONTH. When the operator selects claims spanning two different months,
    // each month becomes its own invoice draft, stamped with that claim's
    // `month` (the same field the claims list renders in its MONTH column).
    // The operator can still edit the Invoice Month in the drawer before
    // generating. Falls back to discharge/admit only if `month` is missing.
    const monthOfClaim = (c) => {
      const d = new Date(c.month || c.dateOfDischarge || c.dateOfAdmit);
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    };
    // A branch claim consolidates onto its PARENT's invoice: the billing
    // hospital for a claim is its parent (if any), else its own hospital. One
    // small lookup over the distinct claim hospitals gives that mapping;
    // hospitals without a parent map to themselves, so standalone hospitals
    // group exactly as before.
    const claimHospitalIds = [...new Set(hospitalClaims.map((c) => c.hospitalId))];
    const parentRows = claimHospitalIds.length
      ? await prisma.hospital.findMany({
          where: { id: { in: claimHospitalIds } },
          select: { id: true, parentHospitalId: true },
        })
      : [];
    const parentOf = new Map(parentRows.map((r) => [r.id, r.parentHospitalId]));
    const billingHospitalOf = (c) => parentOf.get(c.hospitalId) || c.hospitalId;

    const groups = new Map();
    for (const c of hospitalClaims) {
      const m = monthOfClaim(c);
      const hospId = billingHospitalOf(c);
      // Composite key so each (hospital, month) becomes its own invoice draft —
      // claims from different months no longer collapse onto one invoice.
      const key = `${hospId}|${m.toISOString()}`;
      if (!groups.has(key)) {
        groups.set(key, { hospitalId: hospId, month: m, claimIds: [] });
      }
      groups.get(key).claimIds.push(c.id);
    }

    // Direct-patient claims: one draft per patient (per claim). The hospital
    // on a direct-patient invoice is a pure reference (billing template +
    // display) — the invoice is billed to the patient. If the operator's
    // claim has a hospitalId hint we use it as the reference; otherwise the
    // drawer prompts for one (`requiresHospitalPick`).
    const directGroups = new Map();
    for (const c of directPatientClaims) {
      const m = monthOfClaim(c);
      const key = `direct|${c.id}`;
      const hints = new Set();
      if (c.hospitalId) hints.add(c.hospitalId);
      directGroups.set(key, {
        month: m,
        claimIds: [c.id],
        hospitalIdHints: hints,
      });
    }

    // Batch every dependency that `buildInvoiceLines` needs across ALL groups
    // into a small handful of queries. Previously each group fired its own
    // hospital / claim fetches → O(N × 4) roundtrips over the WAN
    // link, which was the dominant wall-clock cost on multi-hospital previews
    // (~2.5–3s at N=23). Post-batch this is a constant ~4 queries regardless
    // of group count.
    //
    //   1. Invoice template — site-wide, single fetch.
    //   2. Every hospital referenced by regular OR direct-patient groups,
    //      with billingServices (billingServices only matters for regular
    //      hospitals but we pull them anyway; direct-patient callers ignore).
    //   3. Prior-open invoices per (hospitalId, isDirectPatient) stream.
    //   4. Existing invoice check per (hospitalId, month) tuple.
    const regularHospitalIds = [...new Set([...groups.values()].map((g) => g.hospitalId))];
    const directHospitalIds = [...directGroups.values()]
      .map((g) => (g.hospitalIdHints.size === 1 ? [...g.hospitalIdHints][0] : null))
      .filter(Boolean);
    const allHospitalIds = [...new Set([...regularHospitalIds, ...directHospitalIds])];

    // Regular invoices collide on (hospitalId, month, isDirectPatient=false)
    // — same partial unique index we enforce at the DB layer. Direct-patient
    // invoices are per-claim now, so their "already invoiced?" check is a
    // per-claim lookup on invoice line items further down.
    const existingInvoiceWhere = [...groups.values()]
      .map((g) => ({ hospitalId: g.hospitalId, month: g.month, isDirectPatient: false }));
    const allDirectClaimIds = [...directGroups.values()].flatMap((g) => g.claimIds);

    const [preloadedTpl, hospitalRows, existingInvoiceRows, existingDirectLines, svcClaimTypeMap] = await Promise.all([
      getInvoiceTemplate(),
      allHospitalIds.length
        ? prisma.hospital.findMany({
            where: { id: { in: allHospitalIds } },
            include: { billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } } },
          })
        : Promise.resolve([]),
      existingInvoiceWhere.length
        ? prisma.invoice.findMany({
            where: { OR: existingInvoiceWhere, status: { not: 'void' } },
            select: { id: true, status: true, invoiceNumber: true, hospitalId: true, month: true, isDirectPatient: true },
          })
        : Promise.resolve([]),
      allDirectClaimIds.length
        ? prisma.invoiceLineItem.findMany({
            where: {
              claimId: { in: allDirectClaimIds },
              invoice: { status: { not: 'void' } },
            },
            select: {
              claimId: true,
              invoice: { select: { id: true, status: true, invoiceNumber: true } },
            },
          })
        : Promise.resolve([]),
      // Claim-type applicability per service name — loaded once and shared with
      // every group's buildInvoiceLines so per-claim file pricing filters
      // services by claim type without an extra query per group.
      loadServiceClaimTypesMap(),
    ]);

    const hospitalsById = new Map(hospitalRows.map((h) => [h.id, h]));
    const existingByKey = new Map();
    for (const r of existingInvoiceRows) {
      const key = `${r.hospitalId}|${new Date(r.month).toISOString()}|reg`;
      existingByKey.set(key, r);
    }
    // claim.id → the live invoice that already contains it (if any)
    const existingDirectByClaim = new Map();
    for (const li of existingDirectLines) {
      if (li.claimId && !existingDirectByClaim.has(li.claimId)) {
        existingDirectByClaim.set(li.claimId, li.invoice);
      }
    }
    // Only expose the fields `buildInvoiceLines` actually reads.
    const claimsById = new Map(
      allSelected.map((c) => [c.id, {
        id: c.id, patientName: c.patientName, ccnNo: c.ccnNo,
        hospitalFinalBill: c.hospitalFinalBill, finalApprovalAmount: c.finalApprovalAmount,
        filePrice: c.filePrice, filePriceOverridden: c.filePriceOverridden,
        claimType: c.claimType, hospitalId: c.hospitalId,
        // Needed by resolveRateVersion inside buildInvoiceLines to pick the
        // rate version in effect for THIS claim's month.
        month: c.month,
      }]),
    );

    const bulkContext = {
      hospitals: hospitalsById,
      claimsById,
      svcClaimTypeMap,
      tdsCache: new Map(),
    };

    // Build previews from the pre-fetched context. Every group is now a
    // memory-only operation (with the occasional service-name / onetime-gate
    // fetch inside buildInvoiceLines that still hits the DB but is small).
    const hospitalPreviewTasks = [...groups.values()].map(async (g) => {
      const existingKey = `${g.hospitalId}|${new Date(g.month).toISOString()}|reg`;
      const built = await buildInvoiceLines(g.hospitalId, g.month, {
        tdsRateId, gstRateOverride: gstRate, claimIds: g.claimIds, includeFixedServices: includeFixed, preloadedTpl, bulkContext,
      });
      const existing = existingByKey.get(existingKey) || null;
      return {
        hospitalId: g.hospitalId,
        hospital: toResponse(built.hospital),
        month: g.month,
        claimIds: g.claimIds,
        lines: built.lines,
        totals: built.totals,
        hasContent: built.lines.length > 0,
        existingInvoice: existing ? toResponse({ id: existing.id, status: existing.status, invoiceNumber: existing.invoiceNumber }) : null,
      };
    });

    // Direct-patient placeholder cards. If every claim in the group already
    // carries the same hospitalId, we eagerly resolve the card here (template
    // defaults + placeholder claim lines) so the frontend doesn't need a
    // per-card follow-up call. When the hint is missing or ambiguous, we
    // still emit a `requiresHospitalPick` placeholder so the drawer prompts.
    const directPreviewTasks = [...directGroups.values()].map(async (g) => {
      const suggested = g.hospitalIdHints.size === 1
        ? [...g.hospitalIdHints][0]
        : null;
      if (!suggested) {
        return {
          hospitalId: null,
          hospital: null,
          month: g.month,
          claimIds: g.claimIds,
          lines: [],
          totals: null,
          hasContent: false,
          existingInvoice: null,
          isDirectPatient: true,
          requiresHospitalPick: true,
          suggestedHospitalId: null,
        };
      }
      const built = await buildInvoiceLines(suggested, g.month, {
        tdsRateId, gstRateOverride: gstRate, claimIds: g.claimIds, isDirectPatient: true, includeFixedServices: includeFixed, preloadedTpl, bulkContext,
      });
      // Per-claim "already invoiced?" — direct-patient groups are single-claim
      // now, so we just check whether that one claim already appears on a live
      // invoice line item.
      const existing = existingDirectByClaim.get(g.claimIds[0]) || null;
      return {
        hospitalId: suggested,
        hospital: toResponse(built.hospital),
        month: g.month,
        claimIds: g.claimIds,
        lines: built.lines,
        totals: built.totals,
        hasContent: built.lines.length > 0,
        existingInvoice: existing ? toResponse({ id: existing.id, status: existing.status, invoiceNumber: existing.invoiceNumber }) : null,
        isDirectPatient: true,
        requiresHospitalPick: false,
      };
    });

    const previews = await Promise.all([...hospitalPreviewTasks, ...directPreviewTasks]);

    // Stable ordering: month asc, then hospital name asc. Direct-patient
    // cards (no hospital name) sort to the end of their month.
    previews.sort((a, b) => {
      const m = new Date(a.month) - new Date(b.month);
      if (m !== 0) return m;
      if (a.isDirectPatient !== b.isDirectPatient) return a.isDirectPatient ? 1 : -1;
      return (a.hospital?.name || '').localeCompare(b.hospital?.name || '');
    });

    res.json({ previews, skipped });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

// Build a preview for direct-patient claims against a chosen target hospital.
// Mirrors `preview` but takes the supplied hospital as the billing reference
// (slabs, GST/TDS, etc.) — the claims themselves carry no hospital relation.
exports.previewDirectPatient = async (req, res) => {
  try {
    const { hospitalId, month: rawMonth, claimIds, tdsRateId, gstRate, discount } = req.body;
    const month = parseMonth(rawMonth);
    if (!hospitalId || !month) {
      return res.status(400).json({ message: 'hospitalId and month (YYYY-MM-01) are required' });
    }
    if (!Array.isArray(claimIds) || !claimIds.length) {
      return res.status(400).json({ message: 'claimIds (non-empty array) is required' });
    }
    const built = await buildInvoiceLines(hospitalId, month, {
      tdsRateId, gstRateOverride: gstRate, claimIds, discount, isDirectPatient: true,
    });
    res.json({
      hospitalId,
      hospital: toResponse(built.hospital),
      month,
      claimIds,
      lines: built.lines,
      totals: built.totals,
      hasContent: built.lines.length > 0,
      isDirectPatient: true,
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

exports.create = async (req, res) => {
  try {
    const { hospitalId, month: rawMonth, notes, adjustments, tdsRateId, gstRate, claimIds, discount, taxInclusive, manualItems, isDirectPatient, invoiceDate, includeFixedServices } = req.body;
    const month = parseMonth(rawMonth);
    if (!hospitalId || !month) return res.status(400).json({ message: 'hospitalId and month (YYYY-MM-01) are required' });

    // Multiple invoices per (hospital, month) are allowed — an operator may bill
    // a hospital more than once in a month (e.g. an early batch, then later
    // claims). So an existing issued/paid invoice never blocks a new one. We only
    // look up a reusable DRAFT here so a re-submit / recovery save repopulates it
    // instead of spawning duplicate empty drafts. Double-billing a single claim
    // is still prevented by buildInvoiceLines' `isBilled: false` filter.
    const isDirectPatientInvoice = !!isDirectPatient;
    const existing = isDirectPatientInvoice
      ? null
      : await prisma.invoice.findFirst({
          where: { hospitalId, month, isDirectPatient: false, status: 'draft' },
          include: invoiceInclude,
        });

    // Normalise manualItems passed alongside create — these let an operator
    // bill a month that has no claims/fixed services (e.g. a one-off charge).
    const normalisedManual = (Array.isArray(manualItems) ? manualItems : [])
      .map(manualItemToLine)
      .filter((m) => m.description);

    // If a draft already exists, the wizard either re-submitted or this is a
    // recovery save after an earlier partial commit. Hand back the existing
    // draft unless it's empty AND the wizard is sending manual items — in that
    // case, populate the empty draft so the operator's save isn't lost.
    if (existing && existing.status === 'draft') {
      const isEmpty = !(existing.lineItems || []).length;
      if (!(isEmpty && normalisedManual.length)) {
        return res.status(200).json(toResponse(existing));
      }
    }

    const built = await buildInvoiceLines(hospitalId, month, { adjustments, tdsRateId, gstRateOverride: gstRate, claimIds, discount, taxInclusive: !!taxInclusive, isDirectPatient: isDirectPatientInvoice, includeFixedServices: includeFixedServices !== false });
    if (!built.lines.length && !normalisedManual.length) {
      return res.status(400).json({ message: 'No claims or fixed services found for this month. Add at least one manual item.' });
    }

    // Append manualItems to built.lines and recompute totals so the persisted
    // gross/netTotal account for them on first save (no PATCH round-trip needed).
    let baseOrder = built.lines.length;
    const manualLines = normalisedManual.map((m) => ({
      lineType: 'manual',
      description: m.description,
      rate: m.rate,
      qtyRaw: m.qtyRaw,
      qtyIsPercent: m.qtyIsPercent,
      qtyValue: m.qtyValue,
      amount: m.amount,
      order: baseOrder++,
      claimId: null,
      billingServiceId: null,
      billingServiceNameId: null,
      meta: { addedManually: true },
    }));
    const allLines = [...built.lines.map(withLineQtyDefaults), ...manualLines];
    const finalTotals = manualLines.length
      ? calculateInvoiceTotals({
          tpaDeskLines: allLines.filter((l) => l.lineType === 'claim_tpa_desk' || l.lineType === 'service_percentage'),
          fixedServiceLines: allLines.filter((l) => l.lineType === 'service_fixed' || l.lineType === 'manual'),
          adjustmentLines: allLines.filter((l) => l.lineType === 'adjustment'),
          gstRate: built.totals.gstRate,
          tdsRate: built.totals.tdsRate,
          previousBalance: built.totals.previousBalance,
          discount,
          taxInclusive: built.totals.taxInclusive,
        })
      : built.totals;

    const persistedData = {
      gstRate: built.totals.gstRate,
      gstAmount: finalTotals.gstAmount,
      tdsRate: built.totals.tdsRate,
      tdsAmount: finalTotals.tdsAmount,
      tdsRateId: built.totals.tdsRateId,
      tdsName: built.totals.tdsName,
      tdsSection: built.totals.tdsSection,
      subtotalTpaDesk: finalTotals.subtotalTpaDesk,
      subtotalServices: finalTotals.subtotalServices,
      subtotalAdjust: finalTotals.subtotalAdjust,
      gross: finalTotals.gross,
      discount: finalTotals.discount,
      taxInclusive: finalTotals.taxInclusive,
      netTotal: finalTotals.netTotal,
      previousBalance: finalTotals.previousBalance,
      grandTotal: finalTotals.grandTotal,
      amountPending: finalTotals.amountPending,
      isDirectPatient: isDirectPatientInvoice,
      invoiceDate: parseImportDate(invoiceDate),
    };

    const invoice = await prisma.$transaction(async (tx) => {
      // Attribute the invoice to its hospital's party for the party ledger,
      // creating the party on first use for hospitals added after the backfill.
      let partyId = null;
      if (hospitalId) {
        let linkedParty = await tx.party.findUnique({ where: { hospitalId }, select: { id: true } });
        if (!linkedParty) {
          const h = await tx.hospital.findUnique({ where: { id: hospitalId }, select: { name: true, phone: true, email: true, address: true, state: true, isActive: true } });
          if (h) linkedParty = await tx.party.create({ data: { name: h.name, phone: h.phone || '', email: h.email || '', billingAddress: h.address || '', state: h.state || '', hospitalId, isActive: h.isActive } });
        }
        partyId = linkedParty?.id || null;
      }
      // Recovery path: populate the existing empty draft. Keep its existing
      // invoiceNumber (if any) — don't burn a new sequence slot.
      if (existing) {
        return tx.invoice.update({
          where: { id: existing.id },
          data: {
            ...persistedData,
            partyId,
            notes: notes || existing.notes || '',
            lineItems: { create: allLines },
          },
          include: invoiceInclude,
        });
      }
      // Reserve the next sequential invoice number on draft creation so the
      // operator sees a real number instead of "Draft-XXX". The configured
      // prefix in Site Settings drives the format — its trailing digits act
      // as a seed and each new invoice increments by 1 (see invoiceSequence).
      // Number is final and survives draft → issued; deleted drafts leave a
      // gap in the sequence, which matches typical Indian invoicing practice.
      // Template is reused from `built` so we don't pay a second roundtrip.
      const invoicePrefix = built.template?.invoice_number_prefix || 'FCC';
      const invoiceNumber = await reserveNextInvoiceNumber(tx, invoicePrefix);
      return tx.invoice.create({
        data: {
          hospitalId,
          partyId,
          month,
          status: 'draft',
          invoiceNumber,
          notes: notes || '',
          ...persistedData,
          createdById: req.user?.id || null,
          lineItems: { create: allLines },
        },
        include: invoiceInclude,
      });
    });

    res.status(201).json(toResponse(invoice));
  } catch (error) {
    // Safety net for any remaining unique collision (e.g. a duplicate invoice
    // number). Return a friendly 409 instead of leaking the raw Prisma error.
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'A duplicate invoice value already exists.' });
    }
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

// Returns distinct hospitals that currently have at least one issued /
// partially-paid invoice with a non-zero pending balance. Used by the
// "Open Invoice Hospitals" quick-filter dropdown on the listing page.
// Aggregates count + sum of pending so the UI can show both per hospital
// without a second roundtrip.
// Bare month-name → 0-based index, for imports that carry a "Month" column
// (e.g. "JULY") separate from the invoice date. The year is sourced from the
// invoice date at the call site.
const MONTH_NAMES = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

// Legacy / opening-balance bulk import (bypasses claim aggregation). Rows that
// share an invoice number are MERGED into a single invoice — each row becomes a
// manual line item (description = Notes, amount = that row's Grand Total) and the
// invoice total is the sum. Rows with a blank invoice number each become their
// own single-line invoice. For migrating historical invoices from a prior system.
// Status is taken from a row or derived from the summed amountPaid; hospital is
// matched by name. Uniqueness on invoice number and on (hospital, month) is
// checked up-front and again caught at the DB (partial unique index).
exports.bulkImport = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ message: 'rows (non-empty array) is required' });
    }
    if (rows.length > 2000) return res.status(400).json({ message: 'Maximum 2000 rows per import' });

    const hospitals = await prisma.hospital.findMany({ select: { id: true, name: true } });
    const hospMap = new Map();
    for (const h of hospitals) { const k = norm(h.name); if (k && !hospMap.has(k)) hospMap.set(k, h); }

    const existing = await prisma.invoice.findMany({
      where: { status: { not: 'void' } },
      select: { id: true, invoiceNumber: true },
    });
    // Map normalised invoice number → existing invoice id, so a re-imported
    // invoice number UPDATES that invoice in place instead of failing.
    const existingByNumber = new Map();
    for (const inv of existing) { if (inv.invoiceNumber) existingByNumber.set(norm(inv.invoiceNumber), inv.id); }

    const VALID_STATUSES = ['draft', 'issued', 'partially_paid', 'paid'];
    const created = [];
    const updated = [];
    const errors = [];

    // ── Phase 1: validate & normalise every row independently ────────────────
    const parsed = rows.map((raw, i) => {
      const row = raw || {};
      const rowNum = i + 2;
      const errs = [];

      // Type column: blank / "hospital" = hospital bill; "party" / "direct" = a
      // direct-patient / party bill whose Hospital column holds the party name
      // (not matched against the hospital master).
      const typeRaw = norm(row.type);
      const isParty = ['party', 'direct', 'dp', 'direct_patient', 'directpatient'].includes(typeRaw);
      const hospRaw = String(row.hospital ?? '').trim();
      let hospital = null;
      if (!hospRaw) errs.push(isParty ? 'Party name is required' : 'Hospital is required');
      else if (!isParty) { hospital = hospMap.get(norm(hospRaw)); if (!hospital) errs.push(`Hospital not found: "${hospRaw}"`); }

      const rowInvDate = parseImportDate(row.invoiceDate);
      const dateMonth = rowInvDate
        ? new Date(Date.UTC(rowInvDate.getUTCFullYear(), rowInvDate.getUTCMonth(), 1))
        : null;
      // Billing month: prefer the Month column. A bare month name ("JULY") takes
      // its year from the invoice Date — a name later in the year than the Date's
      // month rolls back a year (e.g. invoiced 03-Jan for "December" → prior Dec).
      // A full value (YYYY-MM) is parsed directly. Otherwise fall back to the
      // invoice Date's own month.
      const monthRaw = String(row.month ?? '').trim();
      const namedMonth = MONTH_NAMES[monthRaw.toLowerCase()];
      let month = null;
      if (namedMonth !== undefined) {
        if (rowInvDate) {
          const dY = rowInvDate.getUTCFullYear();
          const year = namedMonth > rowInvDate.getUTCMonth() ? dY - 1 : dY;
          month = new Date(Date.UTC(year, namedMonth, 1));
        }
      } else if (monthRaw) {
        month = parseInvoiceMonth(monthRaw) || dateMonth;
      } else {
        month = dateMonth;
      }
      if (!month) errs.push(row.invoiceDate ? `Invoice Date invalid: "${row.invoiceDate}"` : 'Invoice Date is required');

      // Per-row Grand Total = this line item's amount; the invoice total is the
      // sum of all rows that share an invoice number.
      const amtRaw = String(row.grandTotal ?? '').replace(/,/g, '').trim();
      const amount = Number(amtRaw);
      if (amtRaw === '') errs.push('Grand Total is required');
      else if (!Number.isFinite(amount) || amount < 0) errs.push(`Grand Total must be a non-negative number: "${row.grandTotal}"`);

      let amountPaid = 0;
      const paidRaw = String(row.amountPaid ?? '').replace(/,/g, '').trim();
      if (paidRaw !== '') {
        amountPaid = Number(paidRaw);
        if (!Number.isFinite(amountPaid) || amountPaid < 0) errs.push(`Amount Paid must be a non-negative number: "${row.amountPaid}"`);
      }

      // Optional GST / TDS amounts (absolute ₹). Applied with the same logic as
      // normal invoice creation: GST is added on top of the taxable line total,
      // TDS is deducted — so the invoice total = gross + GST − TDS.
      let gstAmount = 0;
      const gstRaw = String(row.gstAmount ?? '').replace(/,/g, '').trim();
      if (gstRaw !== '') {
        gstAmount = Number(gstRaw);
        if (!Number.isFinite(gstAmount) || gstAmount < 0) errs.push(`GST Amount must be a non-negative number: "${row.gstAmount}"`);
      }
      let tdsAmount = 0;
      const tdsRaw = String(row.tdsAmount ?? '').replace(/,/g, '').trim();
      if (tdsRaw !== '') {
        tdsAmount = Number(tdsRaw);
        if (!Number.isFinite(tdsAmount) || tdsAmount < 0) errs.push(`TDS Amount must be a non-negative number: "${row.tdsAmount}"`);
      }

      // Optional pre-tax Discount and final Round Off — same fields a normal
      // invoice supports (see exports.create / calculateInvoiceTotals) but the
      // legacy importer never set, so every imported invoice silently lost them.
      let discount = 0;
      const discountRaw = String(row.discount ?? '').replace(/,/g, '').trim();
      if (discountRaw !== '') {
        discount = Number(discountRaw);
        if (!Number.isFinite(discount) || discount < 0) errs.push(`Discount must be a non-negative number: "${row.discount}"`);
      }
      let roundOff = 0;
      const roundOffRaw = String(row.roundOff ?? '').replace(/,/g, '').trim();
      if (roundOffRaw !== '') {
        roundOff = Number(roundOffRaw);
        if (!Number.isFinite(roundOff)) errs.push(`Round Off must be a number: "${row.roundOff}"`);
      }

      // Optional Due Date. Blank falls back to issuedAt + 15 days for a
      // non-draft row (same 15-day rule exports.issue applies when a normal
      // invoice is issued) so imported invoices still surface in overdue
      // tracking instead of permanently carrying no due date.
      let dueDate = null;
      const dueDateRaw = row.dueDate;
      if (dueDateRaw !== undefined && dueDateRaw !== null && String(dueDateRaw).trim() !== '') {
        dueDate = parseImportDate(dueDateRaw);
        if (!dueDate) errs.push(`Due Date invalid: "${row.dueDate}"`);
      }

      const status = norm(row.status);
      if (status && !VALID_STATUSES.includes(status)) errs.push(`Status must be one of: ${VALID_STATUSES.join(', ')}`);

      const invNum = String(row.invoiceNumber ?? '').trim();
      const description = String(row.notes ?? '').trim();

      return { rowNum, errs, isParty, hospital, hospRaw, month, rowInvDate, amount, amountPaid, gstAmount, tdsAmount, discount, roundOff, dueDate, status, invNum, description };
    });

    // ── Phase 2: group rows by invoice number. Rows sharing a (non-blank)
    // invoice number merge into ONE invoice, each row becoming a line item.
    // Blank invoice numbers get their own singleton group (one invoice each).
    const groups = new Map();
    parsed.forEach((p, idx) => {
      const key = p.invNum ? `num:${norm(p.invNum)}` : `row:${idx}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });

    // ── Phase 3: create one invoice per group ────────────────────────────────
    for (const members of groups.values()) {
      const first = members[0];
      const label = first.invNum || first.hospRaw;

      // Any invalid row fails the whole group so a merged invoice is never
      // built from partial/ambiguous data.
      const badRows = members.filter((m) => m.errs.length);
      if (badRows.length) {
        errors.push({ row: first.rowNum, name: label, errors: badRows.flatMap((b) => b.errs.map((e) => `Row ${b.rowNum}: ${e}`)) });
        continue;
      }

      // A group can't mix hospital and party rows.
      const isParty = first.isParty;
      if (members.some((m) => m.isParty !== isParty)) {
        errors.push({ row: first.rowNum, name: label, errors: [`Rows for invoice "${label}" mix hospital and party types`] });
        continue;
      }
      // A single invoice can't span hospitals / parties (rows sharing an invoice
      // number that differ in month are allowed — the first row's month is used).
      let hospitalId = null;
      let partyName = null;
      if (isParty) {
        partyName = first.hospRaw;
        if (members.some((m) => norm(m.hospRaw) !== norm(partyName))) {
          errors.push({ row: first.rowNum, name: label, errors: [`Rows for invoice "${label}" reference different parties`] });
          continue;
        }
      } else {
        hospitalId = first.hospital.id;
        if (members.some((m) => m.hospital.id !== hospitalId)) {
          errors.push({ row: first.rowNum, name: label, errors: [`Rows for invoice "${label}" reference different hospitals`] });
          continue;
        }
      }

      const invNumRaw = first.invNum;
      // A matching invoice number updates that invoice in place; otherwise create.
      const existingId = invNumRaw ? existingByNumber.get(norm(invNumRaw)) : null;

      // Gross = sum of the per-row taxable line amounts. Discount, GST, TDS and
      // Round Off are all summed across the merged invoice's rows, then applied
      // with the same arithmetic as normal creation (see
      // utils/calculateInvoiceTotals): Discount reduces the pre-tax taxable
      // value, GST adds on top of that, TDS deducts on (taxable + GST), and
      // Round Off is the final adjustment — grandTotal = taxable+GST−TDS+roundOff.
      const gross = round2(members.reduce((a, m) => a + m.amount, 0));
      const gstAmount = round2(members.reduce((a, m) => a + m.gstAmount, 0));
      const tdsAmount = round2(members.reduce((a, m) => a + m.tdsAmount, 0));
      // Clamped to [0, gross] so a typo can't flip the invoice negative — same
      // safety clamp calculateInvoiceTotals applies for a normal invoice.
      const discount = Math.min(Math.max(0, round2(members.reduce((a, m) => a + m.discount, 0))), gross);
      const roundOff = round2(members.reduce((a, m) => a + m.roundOff, 0));
      const taxable = round2(gross - discount);
      const netTotal = round2(taxable + gstAmount - tdsAmount);
      const grand = round2(netTotal + roundOff);
      // Back-compute the effective rates from the amounts so the stored invoice
      // shows a GST %/TDS % consistent with a normally-created invoice.
      const gstRate = taxable > 0 ? Math.round((gstAmount / taxable) * 10000) / 100 : 0;
      const tdsBase = taxable + gstAmount;
      const tdsRate = tdsBase > 0 ? Math.round((tdsAmount / tdsBase) * 10000) / 100 : 0;

      const paid = round2(members.reduce((a, m) => a + m.amountPaid, 0));
      if (paid > grand) {
        errors.push({ row: first.rowNum, name: label, errors: ['Amount Paid cannot exceed the invoice total (taxable + GST − TDS + Round Off)'] });
        continue;
      }
      // Prefer an explicit status if any row set one; else derive from paid total.
      const status = members.find((m) => m.status)?.status
        || (paid <= 0 ? 'issued' : (paid >= grand ? 'paid' : 'partially_paid'));
      const invDate = first.rowInvDate || first.month;
      const issuedAt = status === 'draft' ? null : first.month;
      // Explicit Due Date column wins; otherwise mirror exports.issue's 15-day
      // rule off issuedAt so an imported non-draft invoice still gets one
      // instead of permanently showing no due date / never going "overdue".
      const dueDate = members.map((m) => m.dueDate).find(Boolean)
        || (issuedAt ? new Date(issuedAt.getTime() + 15 * 24 * 60 * 60 * 1000) : null);

      const lineItems = members.map((m, order) => withLineQtyDefaults({
        lineType: 'manual',
        description: (m.description || 'Imported opening balance').slice(0, 300),
        amount: round2(m.amount),
        order,
        meta: { imported: true },
      }));
      // Link every imported invoice to the party ledger: party bills by their
      // free-text name, hospital bills by their hospital's party (find-or-create
      // both). Without this the invoice's partyId stayed null and the party's
      // ledger/balance never reflected it.
      const partyId = isParty
        ? await resolvePartyIdByName(partyName)
        : await resolvePartyIdByHospital(hospitalId);

      // Fields (re)set on both create and update so the invoice cleanly reflects
      // the imported rows. GST/TDS follow normal-creation logic: added / deducted
      // on top of the taxable line total.
      const financials = {
        invoiceNumber: invNumRaw || null,
        hospitalId,
        isDirectPatient: isParty,
        partyName,
        partyId,
        month: first.month,
        status,
        issuedAt,
        dueDate,
        invoiceDate: invDate,
        subtotalTpaDesk: 0,
        subtotalServices: gross,
        subtotalAdjust: 0,
        gross,
        discount,
        roundOff,
        gstRate,
        gstAmount,
        tdsRate,
        tdsAmount,
        netTotal,
        grandTotal: grand,
        previousBalance: 0,
        amountPaid: paid,
        amountPending: round2(grand - paid),
      };

      try {
        if (existingId) {
          // Replace the existing invoice's line items and refresh its financials.
          await prisma.$transaction([
            prisma.invoiceLineItem.deleteMany({ where: { invoiceId: existingId } }),
            prisma.invoice.update({
              where: { id: existingId },
              data: { ...financials, lineItems: { create: lineItems } },
            }),
          ]);
          updated.push({ row: first.rowNum, id: existingId, name: invNumRaw || label, lineCount: members.length });
        } else {
          const inv = await prisma.invoice.create({
            data: { ...financials, notes: '', createdById: req.user?.id || null, lineItems: { create: lineItems } },
            select: { id: true, invoiceNumber: true },
          });
          if (invNumRaw) existingByNumber.set(norm(invNumRaw), inv.id);
          created.push({ row: first.rowNum, id: inv.id, name: inv.invoiceNumber || label, lineCount: members.length });
        }
      } catch (e) {
        const msg = e.code === 'P2002'
          ? 'Invoice number already exists'
          : (e.message || 'Failed to save');
        errors.push({ row: first.rowNum, name: label, errors: [msg] });
      }
    }

    const createdCount = created.length;
    const updatedCount = updated.length;
    const successCount = createdCount + updatedCount;
    res.json({
      message: `Imported ${successCount} invoice(s) from ${rows.length} row(s) — ${createdCount} new, ${updatedCount} updated`,
      created: [...created, ...updated],
      errors,
      totalRows: rows.length,
      successCount,
      createdCount,
      updatedCount,
      skippedCount: 0,
      errorCount: errors.length,
      mode: 'upsert',
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.openHospitals = async (req, res) => {
  try {
    const grouped = await prisma.invoice.groupBy({
      by: ['hospitalId'],
      where: {
        status: { in: ['issued', 'partially_paid'] },
        amountPending: { gt: 0 },
      },
      _count: { _all: true },
      _sum: { amountPending: true },
    });
    const ids = grouped.map((g) => g.hospitalId).filter(Boolean);
    if (!ids.length) return res.json({ hospitals: [] });
    const hospitals = await prisma.hospital.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const byId = new Map(hospitals.map((h) => [h.id, h]));
    const out = grouped
      .map((g) => ({
        _id: g.hospitalId,
        name: byId.get(g.hospitalId)?.name || 'Unknown',
        openCount: g._count._all,
        totalPending: round2(g._sum.amountPending || 0),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ hospitals: out });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Distinct free-text party names that appear on invoices — powers the
// invoice-list "Party" filter. Party bills carry only `partyName` (no
// `partyId` FK), so options are sourced straight from the invoices.
exports.partyNames = async (req, res) => {
  try {
    const rows = await prisma.invoice.findMany({
      where: { partyName: { not: null } },
      distinct: ['partyName'],
      select: { partyName: true },
      orderBy: { partyName: 'asc' },
    });
    const parties = rows.map((r) => r.partyName).filter((n) => n && n.trim());
    res.json({ parties });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Distinct service names the operator has typed on manual invoice lines before.
// A custom service added during invoice create/edit is persisted as a `manual`
// line item, so its description IS the "service" — this feeds those back into
// the line-item service dropdown so a newly-added service re-appears next time
// (self-learning, same idea as partyNames / claimProcessBy).
exports.serviceNames = async (req, res) => {
  try {
    const rows = await prisma.invoiceLineItem.findMany({
      where: { lineType: 'manual', description: { not: '' } },
      distinct: ['description'],
      select: { description: true },
      orderBy: { description: 'asc' },
    });
    const services = rows.map((r) => r.description).filter((n) => n && n.trim());
    res.json({ services });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Whitelisted sortable columns → Prisma orderBy builder. Keeps the sort param
// from reaching arbitrary/nonexistent fields. `hospital` sorts by the related
// hospital's name (direct-patient invoices have none, so the DB places them at
// the null end).
// invoiceNumber is handled separately (see sortInvoicesByNumber) — it's a text
// column like "26/9", "26/89", "26/090", so a plain DB string sort puts "26/9"
// after "26/090" instead of after "26/89".
const INVOICE_SORT_FIELDS = {
  hospital: (dir) => ({ hospital: { name: dir } }),
  month: (dir) => ({ month: dir }),
  status: (dir) => ({ status: dir }),
  grandTotal: (dir) => ({ grandTotal: dir }),
  amountPaid: (dir) => ({ amountPaid: dir }),
  amountPending: (dir) => ({ amountPending: dir }),
};

// Splits "26/092" into { base: "26/", num: 92 } so invoice numbers sort by
// their numeric sequence rather than as text. Numbers without a trailing
// digit run (shouldn't normally happen) sort by the raw string instead.
const invoiceNumberSortKey = (raw) => {
  const str = String(raw || '');
  const m = str.match(/^(.*?)(\d+)$/);
  return m ? { base: m[1], num: parseInt(m[2], 10) } : { base: str, num: null };
};

// Natural-sorts invoice rows (each needing at least an `invoiceNumber` field)
// by numeric sequence. Invoices without a number (undissued drafts) always
// sort to the end, regardless of direction.
const sortInvoicesByNumber = (rows, direction) => {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (!a.invoiceNumber && !b.invoiceNumber) return 0;
    if (!a.invoiceNumber) return 1;
    if (!b.invoiceNumber) return -1;
    const ak = invoiceNumberSortKey(a.invoiceNumber);
    const bk = invoiceNumberSortKey(b.invoiceNumber);
    if (ak.base !== bk.base) return ak.base < bk.base ? -sign : sign;
    if (ak.num === null || bk.num === null) {
      return ak.num === bk.num ? 0 : ak.num === null ? sign : -sign;
    }
    return (ak.num - bk.num) * sign;
  });
};

exports.list = async (req, res) => {
  try {
    const { hospitalId, partyId, status, month, page, limit = 100, isDirectPatient, sort, dir, partyName } = req.query;
    const direction = dir === 'asc' ? 'asc' : 'desc';
    const sortBuilder = INVOICE_SORT_FIELDS[sort];
    // Append createdAt as a stable tiebreaker so equal keys keep a fixed order
    // across pages. No/invalid sort → the default month-then-newest ordering.
    const orderBy = sortBuilder
      ? [sortBuilder(direction), { createdAt: 'desc' }]
      : [{ month: 'desc' }, { createdAt: 'desc' }];
    const where = {};
    if (hospitalId) where.hospitalId = hospitalId;
    // Party-wise lookup (e.g. the payment-reminder modal pulling every open
    // invoice for the same counterparty, hospital or direct-patient/party bill
    // alike) — partyId is the Vyapar-style unification key across both.
    if (partyId) where.partyId = partyId;
    // Synthetic '__open' matches anything still owed: issued or partially
    // paid with a non-zero pending balance. Used by the "Hospitals with
    // Open Invoices" shortcut on the listing page.
    if (status === '__open') {
      where.status = { in: ['issued', 'partially_paid'] };
      where.amountPending = { gt: 0 };
    } else if (status) {
      where.status = status;
    }
    if (month) {
      const m = parseMonth(month);
      if (m) where.month = m;
    }
    // Direct-patient invoices live on their own stream — accept an explicit
    // filter ('true' | 'false') so the UI can show either side cleanly. If
    // omitted, both kinds are returned (existing behaviour for the all-
    // invoices listing).
    if (isDirectPatient === 'true') where.isDirectPatient = true;
    else if (isDirectPatient === 'false') where.isDirectPatient = false;
    // Party filter — matches the free-text party name on imported direct-patient
    // bills (these carry only `partyName`, not a `partyId` FK).
    if (partyName) where.partyName = partyName;
    // The paginated listing caps at 100/page. The '__open' filter powers payment
    // dropdowns that must show EVERY still-owed invoice (client-side search only
    // filters what's loaded), so allow a much larger single fetch there.
    const take = Math.min(Number(limit) || 100, status === '__open' ? 5000 : 100);
    const skip = page ? (Number(page) - 1) * take : 0;

    let invoices;
    let total;
    if (sort === 'invoiceNumber') {
      // invoiceNumber is a text column ("26/9", "26/89", "26/090", ...) — a
      // DB-level string sort orders it lexicographically. Sort numerically in
      // JS instead: pull the (small) id/invoiceNumber pairs, sort, paginate
      // the ids, then fetch full rows for just that page.
      const all = await prisma.invoice.findMany({ where, select: { id: true, invoiceNumber: true } });
      const sorted = sortInvoicesByNumber(all, direction);
      total = sorted.length;
      const pageIds = sorted.slice(skip, skip + take).map((r) => r.id);
      const rows = pageIds.length
        ? await prisma.invoice.findMany({ where: { id: { in: pageIds } }, include: invoiceListInclude })
        : [];
      const byId = new Map(rows.map((r) => [r.id, r]));
      invoices = pageIds.map((id) => byId.get(id)).filter(Boolean);
    } else {
      [invoices, total] = await Promise.all([
        prisma.invoice.findMany({
          where,
          include: invoiceListInclude,
          orderBy,
          skip,
          take,
        }),
        prisma.invoice.count({ where }),
      ]);
    }
    res.json({
      invoices: toResponse(invoices),
      total,
      pages: Math.ceil(total / take),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getOne = async (req, res) => {
  try {
    const invoice = await prisma.invoice.findUnique({
      where: { id: req.params.id },
      include: invoiceInclude,
    });
    if (!invoice) return res.status(404).json({ message: 'Not found' });
    res.json(toResponse(invoice));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Recompute and persist totals on an invoice from its current line items.
// Applies tdsRate, gstRate, discount, roundOff, previousBalance, amountPaid → grandTotal + amountPending.
const recomputeInvoiceFromLines = async (tx, invoiceId) => {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true, hospitalId: true, gstRate: true, tdsRate: true, roundOff: true,
      amountPaid: true, previousBalance: true, discount: true, taxInclusive: true,
      lineItems: { select: { lineType: true, amount: true } },
    },
  });
  if (!inv) return;
  const sumBy = (type) => inv.lineItems.filter((l) => l.lineType === type).reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const tpa = sumBy('claim_tpa_desk') + sumBy('service_percentage');
  const services = sumBy('service_fixed') + sumBy('manual');
  const adjust = sumBy('adjustment');
  const gross = round2(tpa + services + adjust);
  // Clamp discount to [0, gross] — see calculateInvoiceTotals for rationale.
  const discount = Math.min(Math.max(0, round2(Number(inv.discount) || 0)), gross);
  const netOfDiscount = round2(gross - discount);
  const gstRate = inv.gstRate || 0;
  // Matches calculateInvoiceTotals: when taxInclusive, GST is backed out of
  // netOfDiscount instead of added on top.
  let taxable;
  let gstAmount;
  if (inv.taxInclusive && gstRate > 0) {
    taxable = round2(netOfDiscount / (1 + gstRate / 100));
    gstAmount = round2(netOfDiscount - taxable);
  } else {
    taxable = netOfDiscount;
    gstAmount = round2((taxable * gstRate) / 100);
  }
  // TDS base = taxable + GST (matches `calculateInvoiceTotals`).
  const tdsAmount = round2(((taxable + gstAmount) * (inv.tdsRate || 0)) / 100);
  const netTotal = round2(taxable + gstAmount - tdsAmount);
  const grandTotal = round2(netTotal + (inv.previousBalance || 0) + (inv.roundOff || 0));
  const amountPending = round2(grandTotal - (inv.amountPaid || 0));
  await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      subtotalTpaDesk: round2(tpa),
      subtotalServices: round2(services),
      subtotalAdjust: round2(adjust),
      gross,
      discount,
      gstAmount,
      tdsAmount,
      netTotal,
      grandTotal,
      amountPending,
    },
  });
};

exports.update = async (req, res) => {
  try {
    const invoice = await prisma.invoice.findUnique({
      where: { id: req.params.id },
      include: { lineItems: true },
    });
    if (!invoice) return res.status(404).json({ message: 'Not found' });
    if (invoice.status === 'void') return res.status(400).json({ message: 'Voided invoices cannot be edited' });

    const {
      notes, adjustments, tdsRateId, gstRate,
      lineEdits, manualItems, removedLineIds,
      roundOff, discount, taxInclusive,
      month, invoiceDate, issuedAt, dueDate,
    } = req.body;

    // --- Date edits (month / invoice date / issued date / due date) ---
    // `month` is required (never null). invoiceDate / issuedAt / dueDate are
    // nullable and can be cleared by sending an empty string. Accept either a
    // month string ("YYYY-MM") / date string ("YYYY-MM-DD") or a full ISO value.
    const parseDateOrThrow = (v) => {
      const d = new Date(v);
      if (isNaN(d.getTime())) { const e = new Error('Invalid date value'); e.status = 400; throw e; }
      return d;
    };
    const dateData = {};
    if (month !== undefined && month !== null && String(month) !== '') {
      const raw = String(month);
      const d = parseDateOrThrow(/^\d{4}-\d{2}$/.test(raw) ? `${raw}-01T00:00:00.000Z` : raw);
      dateData.month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    }
    for (const [key, val] of [['invoiceDate', invoiceDate], ['issuedAt', issuedAt], ['dueDate', dueDate]]) {
      if (val === undefined) continue;
      if (val === null || String(val) === '') { dateData[key] = null; continue; }
      const raw = String(val);
      dateData[key] = parseDateOrThrow(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw);
    }
    const dateChanged = Object.keys(dateData).length > 0;

    const tdsChanged = tdsRateId !== undefined;
    const gstChanged = gstRate !== undefined;
    const discountChanged = discount !== undefined;
    const taxInclusiveChanged = taxInclusive !== undefined;
    const fullRebuild = Array.isArray(adjustments);
    const tdsResolvedId = tdsChanged ? (tdsRateId || null) : invoice.tdsRateId;
    const gstResolved = gstChanged ? (Math.max(0, Number(gstRate) || 0)) : invoice.gstRate;
    const discountResolved = discountChanged ? Math.max(0, round2(Number(discount) || 0)) : invoice.discount;
    const taxInclusiveResolved = taxInclusiveChanged ? !!taxInclusive : invoice.taxInclusive;

    const hasAnyChange =
      fullRebuild ||
      tdsChanged ||
      gstChanged ||
      discountChanged ||
      taxInclusiveChanged ||
      dateChanged ||
      roundOff !== undefined ||
      notes !== undefined ||
      Array.isArray(lineEdits) ||
      Array.isArray(manualItems) ||
      Array.isArray(removedLineIds);
    if (!hasAnyChange) return res.json(toResponse(invoice));

    // --- Full rebuild path (adjustments[] sent) ---
    // Wipes line items and regenerates them from the source claims.
    // Used by the original wizard "Save Draft" flow that re-derives everything.
    if (fullRebuild) {
      const built = await buildInvoiceLines(invoice.hospitalId, invoice.month, { adjustments, tdsRateId: tdsResolvedId, gstRateOverride: gstResolved, discount: discountResolved, taxInclusive: taxInclusiveResolved });
      const updated = await prisma.$transaction(async (tx) => {
        await tx.invoiceLineItem.deleteMany({ where: { invoiceId: invoice.id } });
        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            ...dateData,
            ...(notes !== undefined ? { notes: String(notes || '') } : {}),
            ...(roundOff !== undefined ? { roundOff: round2(Number(roundOff) || 0) } : {}),
            subtotalTpaDesk: built.totals.subtotalTpaDesk,
            subtotalServices: built.totals.subtotalServices,
            subtotalAdjust: built.totals.subtotalAdjust,
            gross: built.totals.gross,
            discount: built.totals.discount,
            taxInclusive: built.totals.taxInclusive,
            gstRate: built.totals.gstRate,
            gstAmount: built.totals.gstAmount,
            tdsRate: built.totals.tdsRate,
            tdsAmount: built.totals.tdsAmount,
            tdsRateId: built.totals.tdsRateId,
            tdsName: built.totals.tdsName,
            tdsSection: built.totals.tdsSection,
            netTotal: built.totals.netTotal,
            previousBalance: built.totals.previousBalance,
            grandTotal: built.totals.grandTotal,
            amountPending: built.totals.grandTotal - (invoice.amountPaid || 0),
            lineItems: { create: built.lines.map(withLineQtyDefaults) },
          },
        });
        await recomputeInvoicePaidStatus(tx, invoice.id);
        return tx.invoice.findUnique({ where: { id: invoice.id }, include: invoiceInclude });
      });
      return res.json(toResponse(updated));
    }

    // --- Incremental path: apply partial line edits + setting changes, then
    // recompute totals from the final line set. Replaces the old mutually
    // exclusive Path 1/Path 2 split where sending tdsRateId alongside a manual
    // item silently dropped the manual item.
    const validIds = new Set(invoice.lineItems.map((l) => l.id));
    const updated = await prisma.$transaction(async (tx) => {
      // 1. Apply line-item operations first so the recompute at the end sees
      //    the final set of rows.
      if (Array.isArray(removedLineIds)) {
        const toRemove = removedLineIds.filter((id) => validIds.has(id));
        if (toRemove.length) await tx.invoiceLineItem.deleteMany({ where: { id: { in: toRemove } } });
      }
      if (Array.isArray(lineEdits)) {
        for (const edit of lineEdits) {
          if (!edit?.id || !validIds.has(edit.id)) continue;
          const data = {};
          if (edit.description !== undefined) data.description = String(edit.description).slice(0, 300);
          // New wizard sends rate + qtyRaw per edited row; recompute amount from
          // them server-side (never trust the client amount). A bare `amount`
          // edit (older callers) is treated as rate x 1 so amount = rate stays true.
          const hasQtyRate = edit.rate != null || edit.qtyRaw != null || edit.qty != null;
          if (hasQtyRate) {
            const { rate, qtyRaw, qtyIsPercent, qtyValue, amount } =
              normalizeQtyRateLine({ rate: edit.rate, qtyRaw: edit.qtyRaw ?? edit.qty });
            Object.assign(data, { rate, qtyRaw, qtyIsPercent, qtyValue, amount });
          } else if (edit.amount !== undefined) {
            const n = round2(Number(edit.amount));
            if (Number.isFinite(n)) {
              Object.assign(data, { amount: n, rate: n, qtyRaw: '1', qtyIsPercent: false, qtyValue: 1 });
            }
          }
          if (Object.keys(data).length) {
            await tx.invoiceLineItem.update({ where: { id: edit.id }, data });
          }
        }
      }
      if (Array.isArray(manualItems)) {
        const baseOrder = Math.max(0, ...invoice.lineItems.map((l) => l.order || 0));
        for (let i = 0; i < manualItems.length; i++) {
          const m = manualItems[i];
          if (!m) continue;
          const line = manualItemToLine(m);
          if (!line.description) continue;
          await tx.invoiceLineItem.create({
            data: {
              invoiceId: invoice.id,
              lineType: 'manual',
              description: line.description,
              rate: line.rate,
              qtyRaw: line.qtyRaw,
              qtyIsPercent: line.qtyIsPercent,
              qtyValue: line.qtyValue,
              amount: line.amount,
              order: baseOrder + 1 + i,
              meta: { addedManually: true },
            },
          });
        }
      }

      // 2. Apply settings changes. TDS change pulls the new rate/section so
      //    recomputeInvoiceFromLines uses the updated value.
      const settingsData = {};
      if (notes !== undefined) settingsData.notes = String(notes || '');
      if (roundOff !== undefined) settingsData.roundOff = round2(Number(roundOff) || 0);
      if (gstChanged) settingsData.gstRate = gstResolved;
      if (discountChanged) settingsData.discount = discountResolved;
      if (taxInclusiveChanged) settingsData.taxInclusive = taxInclusiveResolved;
      if (tdsChanged) {
        const tds = await resolveTdsRate(tdsResolvedId, 0);
        settingsData.tdsRateId = tdsResolvedId;
        settingsData.tdsRate = tds.rate;
        settingsData.tdsName = tds.name;
        settingsData.tdsSection = tds.section;
      }
      Object.assign(settingsData, dateData);
      if (Object.keys(settingsData).length) {
        await tx.invoice.update({ where: { id: invoice.id }, data: settingsData });
      }

      // 3. Always recompute totals from the final line set so gross/GST/TDS/
      //    grandTotal/amountPending stay consistent with what was persisted.
      await recomputeInvoiceFromLines(tx, invoice.id);
      // 4. Re-derive payment status (paid / partially_paid / issued) in case the
      //    grandTotal moved relative to amountPaid. draft and void are left alone.
      await recomputeInvoicePaidStatus(tx, invoice.id);
      return tx.invoice.findUnique({ where: { id: invoice.id }, include: invoiceInclude });
    });
    res.json(toResponse(updated));
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

exports.issue = async (req, res) => {
  try {
    const id = req.params.id;
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        hospital: {
          include: {
            reference: { include: { applicableServices: true } },
            referenceVersions: { include: { reference: { include: { applicableServices: true } } } },
          },
        },
        lineItems: true,
      },
    });
    if (!invoice) return res.status(404).json({ message: 'Not found' });
    if (invoice.status !== 'draft') return res.status(400).json({ message: `Cannot issue from status '${invoice.status}'` });

    const issuedAt = new Date();
    const dueDate = new Date(issuedAt.getTime() + 15 * 24 * 60 * 60 * 1000);

    const claimIds = invoice.lineItems.filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId).map((l) => l.claimId);

    let commissionAutoFlow = { rowsCreated: 0, totalAmount: 0, skipped: true, reason: 'not run' };
    const result = await prisma.$transaction(async (tx) => {
      // The bill's own total only — earlier open bills are never folded in
      // (that double-counted receivables); the PDF shows the running
      // Balance Payable instead.
      const previousBalance = 0;
      const grandTotal = round2((invoice.netTotal || 0) + (invoice.roundOff || 0));

      // Drafts created via exports.create already hold a reserved
      // invoiceNumber. Reserve a fresh one only for legacy drafts that
      // pre-date that change (invoiceNumber === null).
      let invoiceNumber = invoice.invoiceNumber;
      if (!invoiceNumber) {
        const invoiceTemplate = await getInvoiceTemplate();
        const invoicePrefix = invoiceTemplate.invoice_number_prefix || 'FCC';
        invoiceNumber = await reserveNextInvoiceNumber(tx, invoicePrefix);
      }

      // Flip linked claims to 'billed' and record their prior status on the
      // line item so a void can roll the claim back to where it was.
      // The previous implementation awaited two updates per claim
      // sequentially — 100+ roundtrips for a 50-claim invoice. We now batch
      // each kind of write into a single Promise.all so the transaction
      // pipelines the operations on its connection. Updates that share a
      // shape (e.g. all `claim.status='billed'`) collapse further via
      // updateMany.
      if (claimIds.length) {
        const claims = await tx.claim.findMany({
          where: { id: { in: claimIds } },
          select: { id: true, status: true, filePriceOverridden: true },
        });

        // 1. Line-item meta updates carry per-row priorStatus, so they must
        //    remain per-row. Issue them in parallel.
        const lineMetaTasks = claims
          .map((c) => {
            const line = invoice.lineItems.find((l) => l.claimId === c.id);
            if (!line) return null;
            return tx.invoiceLineItem.update({
              where: { id: line.id },
              data: { meta: { ...(line.meta || {}), priorStatus: c.status } },
            });
          })
          .filter(Boolean);

        // 2. Only flip `isBilled` on the linked claims — leave `status`
        //    untouched. Historically we also set `status: 'billed'` here,
        //    which stomped on the claim's real disposition (settled /
        //    rejected / etc.). Billing is orthogonal to the claim's business
        //    status; the `isBilled` flag is the source of truth for that.
        const claimStatusTask = tx.claim.updateMany({
          where: { id: { in: claims.map((c) => c.id) } },
          data: { isBilled: true },
        });

        // 3. filePrice is per-row but only applies to non-overridden claims.
        //    Run those updates in parallel too.
        const filePriceTasks = claims
          .filter((c) => !c.filePriceOverridden)
          .map((c) => {
            const line = invoice.lineItems.find((l) => l.claimId === c.id);
            if (!line) return null;
            return tx.claim.update({
              where: { id: c.id },
              data: { filePrice: line.amount },
            });
          })
          .filter(Boolean);

        await Promise.all([claimStatusTask, ...lineMetaTasks, ...filePriceTasks]);
      }

      const updated = await tx.invoice.update({
        where: { id },
        data: {
          status: 'issued',
          invoiceNumber,
          issuedAt,
          dueDate,
          issuedById: req.user?.id || null,
          previousBalance,
          grandTotal,
          amountPending: grandTotal,
        },
        include: invoiceInclude,
      });

      // Reference commission auto-flow — runs in the same transaction.
      // The updated invoice object carries the issued invoiceNumber/issuedAt/issuedById
      // that the engine uses for the Expense notes + provenance.
      // Commission goes to the reference in effect for the invoice's month
      // (a hospital's reference can change from a given month).
      const commissionHospital = invoice.hospital && { ...invoice.hospital, ...effectiveReference(invoice.hospital, invoice.month) };
      commissionAutoFlow = await writeReferenceCommissionFlow(tx, updated, commissionHospital);

      return updated;
    });

    const payload = toResponse(result);
    payload.commissionAutoFlow = commissionAutoFlow;
    res.json(payload);
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

exports.void = async (req, res) => {
  try {
    const id = req.params.id;
    const invoice = await prisma.invoice.findUnique({ where: { id }, include: { lineItems: true } });
    if (!invoice) return res.status(404).json({ message: 'Not found' });
    if (invoice.status !== 'issued') return res.status(400).json({ message: `Cannot void from status '${invoice.status}'` });
    if ((invoice.amountPaid || 0) > 0) return res.status(400).json({ message: 'Cannot void an invoice with payments. Record a refund instead.' });

    const claimLines = invoice.lineItems.filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId);
    const reason = String(req.body?.reason || '').slice(0, 500);

    let commissionAutoFlow = { rowsRemoved: 0 };
    const result = await prisma.$transaction(async (tx) => {
      // Restore each claim's prior status (saved on the line item meta at issue time).
      // Falls back to 'settled' for any line missing the meta (shouldn't happen post-fix).
      // `InvoiceLineItem.claimId` is a soft ref (no FK), so a claim may have been
      // hard-deleted since the invoice was issued — skip those to avoid P2025.
      const claimIds = claimLines.map((l) => l.claimId);
      const existing = await tx.claim.findMany({
        where: { id: { in: claimIds } },
        select: { id: true },
      });
      const alive = new Set(existing.map((c) => c.id));
      // Void just flips `isBilled` back — the claim's `status` was never
      // touched at issue time so there's nothing to roll back. `priorStatus`
      // meta is left in place for historical audit; older invoices that DID
      // stamp status will read fine (we simply don't apply it on void).
      const aliveIds = claimLines.map((l) => l.claimId).filter((id) => alive.has(id));
      if (aliveIds.length) {
        await tx.claim.updateMany({
          where: { id: { in: aliveIds } },
          data: { isBilled: false },
        });
      }
      // Remove any auto-flow expense rows tied to this invoice
      commissionAutoFlow = await clearReferenceCommissionFlow(tx, id);
      return tx.invoice.update({
        where: { id },
        data: {
          status: 'void',
          voidedAt: new Date(),
          voidReason: reason,
        },
        include: invoiceInclude,
      });
    });

    const payload = toResponse(result);
    payload.commissionAutoFlow = commissionAutoFlow;
    res.json(payload);
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ message: error.message || 'Server error' });
  }
};

exports.remove = async (req, res) => {
  try {
    const invoice = await prisma.invoice.findUnique({ where: { id: req.params.id } });
    if (!invoice) return res.status(404).json({ message: 'Not found' });
    // Drafts and void invoices are both safe to hard-delete: drafts have no
    // claim-side effects yet, and void has already rolled the claim statuses
    // back. Anything else (issued / partially_paid / paid) must be cancelled
    // (voided) first so the rollback runs.
    if (invoice.status !== 'draft' && invoice.status !== 'void') {
      return res.status(400).json({ message: 'Cancel the invoice before deleting it' });
    }
    await prisma.$transaction(async (tx) => {
      // Null out any cash/bank entries that still reference this invoice
      // (refunds linked to a void invoice, or recorded payments) so we don't
      // violate FKs. Deletion is allowed even with payments — the cash/bank
      // entries are kept but unlinked from the now-deleted invoice.
      await tx.cashBankEntry.updateMany({
        where: { invoiceId: invoice.id },
        data: { invoiceId: null },
      });
      await tx.invoiceLineItem.deleteMany({ where: { invoiceId: invoice.id } });
      await tx.invoice.delete({ where: { id: invoice.id } });
    });
    res.json({ message: 'Deleted' });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ message: 'Not found' });
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Bulk nuke — mirrors the Delete All Claims affordance. Any invoice still
// in 'issued' / 'partially_paid' / 'paid' is voided first (rolls back its
// claim statuses and clears the auto-commission expense), then everything
// is hard-deleted. Refuses if anything has recorded payments because that
// would orphan real cash/bank entries.
exports.removeAll = async (req, res) => {
  try {
    if (req.body?.confirm !== 'DELETE_ALL') {
      return res.status(400).json({ message: 'Confirmation required' });
    }
    const invoices = await prisma.invoice.findMany({
      select: { id: true, status: true, amountPaid: true },
    });
    if (invoices.length === 0) {
      return res.json({ message: 'No invoices to delete', count: 0 });
    }
    const paid = invoices.filter((i) => (i.amountPaid || 0) > 0);
    if (paid.length > 0) {
      return res.status(400).json({
        message: `${paid.length} invoice(s) have recorded payments — record refunds or remove payments first`,
      });
    }
    const needsVoid = invoices.filter((i) => i.status !== 'draft' && i.status !== 'void');
    const needsVoidIds = needsVoid.map((i) => i.id);
    const ids = invoices.map((i) => i.id);

    // Pre-aggregate all the claim rollbacks OUTSIDE the transaction — these are
    // reads and don't need transactional isolation. Doing them inside blew past
    // Prisma's 5s interactive-transaction budget on large fleets (per-invoice
    // findMany + per-claim update was O(invoices × claims) round-trips).
    const voidLineItems = needsVoidIds.length
      ? await prisma.invoiceLineItem.findMany({
          where: { invoiceId: { in: needsVoidIds }, lineType: 'claim_tpa_desk', NOT: { claimId: null } },
          select: { claimId: true, meta: true },
        })
      : [];
    const aliveClaims = voidLineItems.length
      ? await prisma.claim.findMany({
          where: { id: { in: voidLineItems.map((l) => l.claimId) } },
          select: { id: true },
        })
      : [];
    const alive = new Set(aliveClaims.map((c) => c.id));
    // Bulk void just flips `isBilled` back to false. Since the claim's
    // `status` is never touched at issue time anymore, there's no status
    // rollback to perform — a single updateMany across every alive claim.
    // `InvoiceLineItem.claimId` is a soft ref (no FK), so hard-deleted
    // claims are silently skipped by the `id: { in: alive }` filter.
    const aliveClaimIds = voidLineItems
      .map((l) => l.claimId)
      .filter((id) => alive.has(id));

    await prisma.$transaction(async (tx) => {
      if (aliveClaimIds.length) {
        await tx.claim.updateMany({
          where: { id: { in: aliveClaimIds } },
          data: { isBilled: false },
        });
      }
      // Clear commission expenses for every voided invoice in one shot (was
      // one deleteMany per invoice via clearReferenceCommissionFlow).
      if (needsVoidIds.length) {
        await tx.expense.deleteMany({
          where: { sourceType: COMMISSION_SOURCE_TYPE, sourceId: { in: needsVoidIds } },
        });
      }
      await tx.cashBankEntry.updateMany({
        where: { invoiceId: { in: ids } },
        data: { invoiceId: null },
      });
      await tx.invoiceLineItem.deleteMany({ where: { invoiceId: { in: ids } } });
      await tx.invoice.deleteMany({ where: { id: { in: ids } } });
    }, { timeout: 30000 });

    res.json({ message: `${invoices.length} invoice(s) deleted`, count: invoices.length });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Renders the *same* invoice PDF the issued/print flow uses, but for an
// in-progress draft from the Bulk Invoice wizard — nothing is persisted.
// Body shape: { hospitalId, month: 'YYYY-MM-01', lines: [{description, amount, lineType, claimId?}],
//               gstRate?, tdsRateId?, roundOff?, notes? }
exports.previewPdf = async (req, res) => {
  try {
    const { hospitalId, month: rawMonth, lines = [], gstRate, tdsRateId, roundOff, notes, discount, taxInclusive, isDirectPatient, claimIds: bodyClaimIds = [] } = req.body;
    const month = parseMonth(rawMonth);
    if (!hospitalId || !month) return res.status(400).json({ message: 'hospitalId and month are required' });
    const isDirectPatientPreview = !!isDirectPatient;

    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: {
        id: true, name: true, address: true, city: true, state: true, pincode: true, phone: true,
      },
    });
    if (!hospital) return res.status(404).json({ message: 'Hospital not found' });

    // GST + TDS resolution mirrors buildInvoiceLines: per-invoice override
    // wins, otherwise the site-wide defaults.
    const tpl = await getInvoiceTemplate();
    let effectiveGstRate = 0;
    if (gstRate !== undefined && gstRate !== null && gstRate !== '') {
      effectiveGstRate = Number(gstRate) || 0;
    } else {
      effectiveGstRate = Number(tpl.invoice_default_gst_rate) || 0;
    }

    const effectiveTdsRateId = tdsRateId || tpl.invoice_default_tds_rate_id || null;
    const tds = effectiveTdsRateId
      ? await resolveTdsRate(effectiveTdsRateId, 0)
      : { rate: 0, name: '', section: '' };

    // Previous balance = open prior invoices for the hospital on the same
    // stream (regular vs direct-patient — they don't mix). Direct-patient
    // invoices are per-patient now, so we don't roll a hospital-wide balance
    // into a single patient's bill.
    const previousBalance = isDirectPatientPreview
      ? 0
      : await prisma.invoice
          .findMany({
            where: { hospitalId, isDirectPatient: false, status: { in: ['issued', 'partially_paid'] } },
            select: { amountPending: true },
          })
          .then((rows) => rows.reduce((acc, r) => acc + (Number(r.amountPending) || 0), 0));

    const normalize = (l, idx) => ({
      lineType: l.lineType || 'manual',
      description: l.description || '',
      amount: round2(Number(l.amount) || 0),
      order: idx,
      claimId: l.claimId || null,
    });
    const allLines = lines.map(normalize);
    const tpaDeskLines = allLines.filter((l) => l.lineType === 'claim_tpa_desk' || l.lineType === 'service_percentage');
    const fixedServiceLines = allLines.filter((l) => l.lineType === 'service_fixed' || l.lineType === 'manual');
    const adjustmentLines = allLines.filter((l) => l.lineType === 'adjustment');

    const totals = calculateInvoiceTotals({
      tpaDeskLines, fixedServiceLines, adjustmentLines,
      gstRate: effectiveGstRate, tdsRate: tds.rate, previousBalance,
      discount, taxInclusive: !!taxInclusive,
    });

    const roundOffI = round2(Number(roundOff) || 0);
    const grandTotalWithRound = round2(totals.grandTotal + roundOffI);
    const amountPending = grandTotalWithRound;

    // Shape an in-memory invoice object that matches what renderInvoicePdf reads.
    const fakeInvoice = {
      id: 'preview',
      invoiceNumber: null,
      status: 'draft',
      hospitalId,
      hospital,
      month,
      createdAt: new Date(),
      issuedAt: null,
      dueDate: null,
      notes: notes || '',
      gstRate: effectiveGstRate,
      gstAmount: totals.gstAmount,
      tdsRate: tds.rate,
      tdsAmount: totals.tdsAmount,
      tdsName: tds.name,
      tdsSection: tds.section,
      subtotalTpaDesk: totals.subtotalTpaDesk,
      subtotalServices: totals.subtotalServices,
      subtotalAdjust: totals.subtotalAdjust,
      gross: totals.gross,
      discount: totals.discount,
      taxInclusive: totals.taxInclusive,
      netTotal: totals.netTotal,
      previousBalance: totals.previousBalance,
      roundOff: roundOffI,
      grandTotal: grandTotalWithRound,
      amountPaid: 0,
      amountPending,
      lineItems: allLines,
      isDirectPatient: isDirectPatientPreview,
    };

    const template = await getInvoiceTemplate();

    // Same claim hydration as the issued-invoice PDF endpoint so the preview
    // reflects the operator's chosen summary columns. Client-side lines don't
    // carry per-line `claimId`, so fall back to `bodyClaimIds` (aggregated
    // at the top of the payload) and, as a last resort for direct-patient
    // invoices, resolve claims from the DB by (hospitalId, month, isDirectPatient)
    // so the BILL TO card can render the patient info even if the client
    // hasn't been reloaded to send the new fields.
    const previewClaimIds = allLines
      .filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId)
      .map((l) => l.claimId);
    if (!previewClaimIds.length && Array.isArray(bodyClaimIds) && bodyClaimIds.length) {
      previewClaimIds.push(...bodyClaimIds);
    }
    if (!previewClaimIds.length && isDirectPatientPreview) {
      // Claim.month is stored with the real day-of-month, so match by range
      // instead of exact equality (parseMonth normalises to the 1st).
      const fallbackClaims = await prisma.claim.findMany({
        where: {
          hospitalId,
          isDirectPatient: true,
          month: { gte: month, lt: monthEnd(month) },
        },
        select: { id: true },
      });
      previewClaimIds.push(...fallbackClaims.map((c) => c.id));
    }
    const previewClaims = previewClaimIds.length
      ? await prisma.claim.findMany({
          where: { id: { in: previewClaimIds } },
          include: {
            hospital:         { select: { id: true, name: true } },
            insuranceCompany: { select: { id: true, name: true } },
            tpa:              { select: { id: true, name: true } },
          },
        })
      : [];
    const previewClaimsById = new Map(previewClaims.map((c) => [c.id, c]));

    const buf = await renderInvoicePdf(fakeInvoice, hospital, template, { claimsById: previewClaimsById });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="preview-${hospital.name.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf"`);
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// Build the human-readable filename that browsers use for the PDF tab title
// and the "Save As" default. Mirrors frontend/src/pages/invoices/bulkInvoiceUtils.js
// so the single-download and bulk-ZIP flows produce identical names.
//   "<HOSPITAL NAME> - BILL OF <MONTH> <YEAR>.pdf"       (regular)
//   "<PATIENT NAME>  - BILL OF <MONTH> <YEAR>.pdf"       (direct-patient)
// Uppercased so operators can spot the file at a glance in downloads folders.
// For direct-patient invoices the patient is parsed from the first TPA-desk
// line ("TPA Desk — <PATIENT> (CCN <X>)" — see buildInvoiceLines).
const buildInvoiceDownloadName = (invoice) => {
  const monthLabel = invoice.month
    ? new Date(invoice.month).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  let base = invoice.hospital?.invoiceName || invoice.hospital?.name || invoice.partyName || 'invoice';
  if (invoice.isDirectPatient) {
    const firstTpa = (invoice.lineItems || []).find((l) => l.lineType === 'claim_tpa_desk');
    const desc = firstTpa?.description || '';
    // Split only on em-dash — that's the canonical service/patient separator
    // (see buildInvoiceLines line ~228). Service names may contain " - "
    // (e.g. "TPA DESK SERVICE - REIMBURSEMENT"), so a hyphen split would
    // return the wrong token. Fall back to the last " - " for older data.
    let afterSep = '';
    if (desc.includes('—')) {
      const parts = desc.split(/\s*—\s*/);
      afterSep = parts.slice(1).join(' — ');
    } else {
      const idx = desc.lastIndexOf(' - ');
      afterSep = idx >= 0 ? desc.slice(idx + 3) : '';
    }
    const patient = afterSep.replace(/\s*\(CCN[^)]*\)\s*$/, '').trim();
    if (patient) base = patient;
  }
  // eslint-disable-next-line no-control-regex
  const strip = (s) => String(s).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim();
  return `${strip(base).toUpperCase()} - BILL OF ${strip(monthLabel).toUpperCase()}.pdf`;
};

// The hospital's earlier still-unpaid bills, relative to `invoice`: same
// hospital, regular stream, issued before it (a draft takes every open
// bill). Drives both the running Balance Payable on the PDF and the
// previous-bill pages attached after it. Direct-patient bills are
// per-patient and carry no hospital-wide dues.
const priorPendingBills = async (invoice) => {
  if (invoice.isDirectPatient || !invoice.hospitalId || invoice.status === 'void') return [];
  return prisma.invoice.findMany({
    where: {
      hospitalId: invoice.hospitalId,
      isDirectPatient: false,
      status: { in: ['issued', 'partially_paid'] },
      amountPending: { gt: 0 },
      id: { not: invoice.id },
      ...(invoice.issuedAt ? { issuedAt: { lt: invoice.issuedAt } } : {}),
    },
    select: { id: true, amountPending: true, previousBalance: true },
    orderBy: [{ issuedAt: 'asc' }, { createdAt: 'asc' }],
  });
};

// Σ of each prior bill's OWN pending. Legacy bills that folded an older
// previousBalance into their total have it backed out so nothing is
// counted twice.
const sumOwnPending = (bills) => round2(bills.reduce(
  (acc, b) => acc + Math.max(0, (Number(b.amountPending) || 0) - (Number(b.previousBalance) || 0)),
  0,
));

// Shared helper: fetch one invoice + its linked claims + template, and hand
// back the fully-rendered PDF Buffer. Used by both the single-invoice `pdf`
// endpoint and the bulk-download flow. Templates are optional (caller can
// pass a pre-loaded one to avoid re-fetching on every invoice in a batch).
const renderOneInvoicePdf = async (invoiceId, preloadedTpl = null) => {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: invoiceInclude,
  });
  if (!invoice) return null;
  const template = preloadedTpl || await getInvoiceTemplate();
  const claimIds = (invoice.lineItems || [])
    .filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId)
    .map((l) => l.claimId);
  const claims = claimIds.length
    ? await prisma.claim.findMany({
        where: { id: { in: claimIds } },
        include: {
          hospital:         { select: { id: true, name: true } },
          insuranceCompany: { select: { id: true, name: true } },
          tpa:              { select: { id: true, name: true } },
        },
      })
    : [];
  const claimsById = new Map(claims.map((c) => [c.id, c]));
  const priorBills = await priorPendingBills(invoice);
  const buf = await renderInvoicePdf(invoice, invoice.hospital, template, {
    claimsById,
    previousPending: sumOwnPending(priorBills),
  });
  return { invoice, buf, priorBills };
};

// Append the hospital's previous still-unpaid bills after this bill's pages,
// so the hospital receives every outstanding bill in one PDF. Purely a print
// attachment — no bill's stored totals change.
const attachPreviousPendingBills = async (buf, priorBills) => {
  if (!priorBills.length) return buf;
  const tpl = await getInvoiceTemplate();
  const { PDFDocument } = require('pdf-lib');
  const merged = await PDFDocument.load(buf);
  const CONCURRENCY = 5;
  for (let i = 0; i < priorBills.length; i += CONCURRENCY) {
    const results = await Promise.all(
      priorBills.slice(i, i + CONCURRENCY).map((p) => renderOneInvoicePdf(p.id, tpl).catch(() => null)),
    );
    for (const r of results) {
      if (!r?.buf) continue;
      const src = await PDFDocument.load(r.buf);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
  }
  return Buffer.from(await merged.save());
};

// The exact PDF the "Download" button gives (this bill + any older unpaid
// bills appended). Also attached to the WhatsApp "invoice generated" message.
exports.buildInvoicePdf = async (invoiceId) => {
  const result = await renderOneInvoicePdf(invoiceId);
  if (!result) return null;
  const buf = await attachPreviousPendingBills(result.buf, result.priorBills);
  return { invoice: result.invoice, buf, filename: buildInvoiceDownloadName(result.invoice) };
};

exports.pdf = async (req, res) => {
  try {
    const result = await renderOneInvoicePdf(req.params.id);
    if (!result) return res.status(404).json({ message: 'Not found' });
    const { invoice, priorBills } = result;
    const buf = await attachPreviousPendingBills(result.buf, priorBills);
    const filename = buildInvoiceDownloadName(invoice);
    res.setHeader('Content-Type', 'application/pdf');
    // ASCII-only `filename` for legacy compatibility + RFC 5987 `filename*`
    // for correct rendering of non-ASCII names (patient/hospital names may
    // contain accented characters).
    const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${asciiFallback.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.send(buf);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Merges N invoice PDFs into a single file. Used by the bulk-generate flow
// so the operator can download every freshly-created invoice in one shot
// instead of hitting the per-invoice download 20 times.
exports.bulkPdf = async (req, res) => {
  try {
    const { invoiceIds } = req.body;
    if (!Array.isArray(invoiceIds) || !invoiceIds.length) {
      return res.status(400).json({ message: 'invoiceIds (non-empty array) is required' });
    }
    if (invoiceIds.length > 100) {
      return res.status(400).json({ message: 'Maximum 100 invoices per bulk download' });
    }

    // Fetch the site-wide template once and share it across every render so
    // each invoice doesn't pay its own 2-query template lookup.
    const preloadedTpl = await getInvoiceTemplate();

    // Render invoices with limited concurrency (5 at a time) to keep memory
    // + DB pressure sane on 20-100-invoice batches while still overlapping
    // I/O — each render does its own claims fetch.
    const CONCURRENCY = 5;
    const buffers = new Array(invoiceIds.length);
    for (let i = 0; i < invoiceIds.length; i += CONCURRENCY) {
      const slice = invoiceIds.slice(i, i + CONCURRENCY);
      const results = await Promise.all(slice.map((id) => renderOneInvoicePdf(id, preloadedTpl).catch(() => null)));
      results.forEach((r, j) => { buffers[i + j] = r?.buf || null; });
    }

    const validBuffers = buffers.filter(Boolean);
    if (!validBuffers.length) {
      return res.status(404).json({ message: 'No invoices found for the supplied ids' });
    }

    // Merge every rendered PDF into a single PDF-lib document. Every page
    // of every invoice is copied into the merged output in the order the
    // ids were supplied.
    const { PDFDocument } = require('pdf-lib');
    const merged = await PDFDocument.create();
    for (const buf of validBuffers) {
      const src = await PDFDocument.load(buf);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    const mergedBytes = await merged.save();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoices-${new Date().toISOString().slice(0, 10)}.pdf"`);
    res.send(Buffer.from(mergedBytes));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
