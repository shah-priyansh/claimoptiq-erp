const { round2 } = require('./money');

// Stage definitions for the Live Claim Pipeline (Cashless & Reimbursement).
// Every known ClaimStatus slug is mapped to one of the 7 stages per pipeline
// so nothing falls into "Other / old status" unless a custom/legacy slug exists.
const CASHLESS_STAGES = [
  {
    key: 'under_process',
    label: 'UNDER PROCESS',
    statuses: ['admitted', 'enhancement_under_process', 'reconsider_claim_under_process', 'claim_settlement_under_process'],
  },
  {
    key: 'query_hospital',
    label: 'QUERY WAITING FROM HOSPITAL',
    statuses: ['query'],
  },
  {
    key: 'initial_awaited',
    label: 'INITIAL APPROVAL AWAITED',
    statuses: ['pre_auth_claim_under_process', 'enhancement_submitted', 'reconsider_claim_submitted'],
  },
  {
    key: 'initial_done',
    label: 'INITIAL APPROVAL DONE',
    statuses: ['pre_auth_approved', 'enhancement_approved'],
  },
  {
    key: 'final_awaited',
    label: 'FINAL APPROVAL AWAITED',
    statuses: ['discharged_submitted', 'discharged_claim_under_process', 'claim_online_submitted', 'claim_online_submission_pending', 'file_pending', 'file_received', 'file_submitted'],
  },
  {
    key: 'final_approval',
    label: 'FINAL APPROVAL',
    statuses: ['discharge_approved', 'claim_settlement_approved', 'settled', 'billed'],
  },
  {
    key: 'rejected',
    label: 'REJECTED OR CANCEL',
    statuses: ['claim_rejected'],
  },
];

const REIMBURSEMENT_STAGES = [
  {
    key: 'docs_pending',
    label: 'DOCUMENTS PENDING',
    statuses: ['admitted', 'file_pending', 'claim_online_submission_pending'],
  },
  {
    key: 'file_submitted',
    label: 'FILE SUBMITTED',
    statuses: ['file_received', 'file_submitted', 'claim_online_submitted', 'discharged_submitted', 'reconsider_claim_submitted'],
  },
  {
    key: 'under_process',
    label: 'UNDER PROCESS',
    statuses: ['pre_auth_claim_under_process', 'enhancement_submitted', 'enhancement_under_process', 'discharged_claim_under_process', 'reconsider_claim_under_process', 'claim_settlement_under_process'],
  },
  {
    key: 'query_received',
    label: 'QUERY RECEIVED',
    statuses: ['query'],
  },
  {
    key: 'approved',
    label: 'APPROVED',
    // Paid/settled claims are counted in BOTH Approved and Settled.
    statuses: ['pre_auth_approved', 'enhancement_approved', 'discharge_approved', 'claim_settlement_approved', 'settled', 'billed'],
  },
  {
    key: 'settled',
    label: 'SETTLED',
    statuses: ['settled', 'billed'],
  },
  {
    key: 'rejected',
    label: 'REJECTED OR CANCEL',
    statuses: ['claim_rejected'],
  },
];

const PAID_STATUSES = new Set(['settled', 'billed']);
const FINAL_APPROVAL_STATUSES = new Set([
  'discharge_approved',
  'claim_settlement_under_process',
  'claim_settlement_approved',
  'settled',
  'billed',
]);
const PREAUTH_NO_BILL_STATUSES = new Set([
  'admitted',
  'pre_auth_claim_under_process',
  'pre_auth_approved',
  'enhancement_submitted',
  'enhancement_under_process',
  'enhancement_approved',
]);

const isClaimRejected = (c) => c.status === 'claim_rejected';

const isClaimPaid = (c) =>
  !isClaimRejected(c) &&
  (PAID_STATUSES.has(c.status) || Boolean(c.settlementDate) || (Number(c.bankTransferAmount) || 0) > 0);

const claimReceivedAmount = (c) => {
  if (!isClaimPaid(c)) return 0;
  const bankPlusTds = (Number(c.bankTransferAmount) || 0) + (Number(c.tds) || 0);
  return round2(bankPlusTds > 0 ? bankPlusTds : (Number(c.settlementAmount) || 0));
};

const claimOutstandingAmount = (c) => {
  if (isClaimRejected(c) || isClaimPaid(c)) return 0;
  const approved = Number(c.finalApprovalAmount) || 0;
  if (approved > 0) return round2(approved);
  const netBill = (Number(c.hospitalFinalBill) || 0) - (Number(c.mouDiscount) || 0) - (Number(c.deduction) || 0);
  return round2(Math.max(0, netBill));
};

const claimStageAmount = (c) => {
  const approved = Number(c.finalApprovalAmount) || 0;
  if (approved > 0) return approved;
  const bill = Number(c.hospitalFinalBill) || 0;
  if (bill > 0) return bill;
  return Number(c.settlementAmount) || 0;
};

const isDispatched = (c) => Boolean(c.courierSubmitDate || c.onlineSubmitDate);

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const monthKeyAndLabel = (dateVal) => {
  if (!dateVal) return null;
  const dt = new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return null;
  // Shift by +5h30m IST so UTC midnight of 1st or IST midnight stays in the right month
  const ist = new Date(dt.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  return {
    key: `${y}-${String(m + 1).padStart(2, '0')}`,
    label: `${MONTH_ABBR[m]}-${String(y).slice(-2)}`,
  };
};

// Shared filter predicates used both by analytics and getClaims (?dashboardFilter=...)
const DASHBOARD_TRACKER_FILTERS = {
  final_approval_file_pending: (c) =>
    ['cashless', 'cashless_anywhere'].includes(c.claimType) &&
    (FINAL_APPROVAL_STATUSES.has(c.status) || Boolean(c.finalApprovalDate)) &&
    !c.fileReceivedDate,
  file_not_submitted: (c) =>
    !isClaimRejected(c) && Boolean(c.fileReceivedDate) && !c.courierSubmitDate && !c.onlineSubmitDate,
  preauth_no_bill: (c) =>
    !isClaimRejected(c) && PREAUTH_NO_BILL_STATUSES.has(c.status) && (Number(c.hospitalFinalBill) || 0) <= 0,
  billed_not_dispatched: (c) =>
    !isClaimRejected(c) && !isClaimPaid(c) && (Number(c.hospitalFinalBill) || 0) > 0 && !isDispatched(c),
  dispatched_approval_pending: (c) =>
    !isClaimRejected(c) && !isClaimPaid(c) && isDispatched(c) && (Number(c.finalApprovalAmount) || 0) <= 0,
  approved_payment_pending: (c) =>
    !isClaimRejected(c) && !isClaimPaid(c) && (Number(c.finalApprovalAmount) || 0) > 0,
  journey_billed: (c) => (Number(c.hospitalFinalBill) || 0) > 0,
  journey_dispatched: (c) => isDispatched(c),
  journey_approved: (c) => (Number(c.finalApprovalAmount) || 0) > 0,
  journey_paid: (c) => isClaimPaid(c),
};

const buildPipeline = (claimsSubset, stageDefs, { countPaidInSettledAlso = false } = {}) => {
  const knownStatuses = new Set(stageDefs.flatMap((s) => s.statuses));
  const stageBuckets = stageDefs.map((s) => ({
    key: s.key,
    label: s.label,
    statuses: s.statuses,
    count: 0,
    amount: 0,
  }));
  const stageBySlug = new Map();
  for (const b of stageBuckets) {
    for (const slug of b.statuses) {
      if (!stageBySlug.has(slug)) stageBySlug.set(slug, []);
      stageBySlug.get(slug).push(b);
    }
  }

  let stageNotSet = 0;
  let otherStatus = 0;

  for (const c of claimsSubset) {
    const slug = (c.status || '').trim();
    const amt = claimStageAmount(c);
    if (!slug) {
      stageNotSet += 1;
      continue;
    }
    if (!knownStatuses.has(slug)) {
      otherStatus += 1;
      continue;
    }
    const matchingBuckets = stageBySlug.get(slug) || [];
    for (const b of matchingBuckets) {
      b.count += 1;
      b.amount += amt;
    }
    // If a reimbursement claim is marked paid via settlementDate/bankTransferAmount
    // while still holding an approved status, reflect it in Settled too.
    if (countPaidInSettledAlso && isClaimPaid(c) && !PAID_STATUSES.has(slug)) {
      const settledBucket = stageBuckets.find((b) => b.key === 'settled');
      if (settledBucket) {
        settledBucket.count += 1;
        settledBucket.amount += claimReceivedAmount(c) || amt;
      }
    }
  }

  stageBuckets.forEach((b) => { b.amount = round2(b.amount); });

  return {
    total: claimsSubset.length,
    stages: stageBuckets,
    stageNotSet,
    otherStatus,
  };
};

const computeClaimDashboardAnalytics = (claims = [], allStatuses = []) => {
  const cashlessClaims = [];
  const reimbursementClaims = [];
  let cashlessOnlyCount = 0;
  let cashlessAnywhereCount = 0;
  let reimbursementOnlyCount = 0;
  let grievanceCount = 0;

  // KPI accumulators
  let billedClaims = 0;
  let hospitalBill = 0;
  let mouDiscount = 0;
  let approvedAmount = 0;
  let approvedClaims = 0;
  let receivedTotal = 0;
  let receivedBank = 0;
  let receivedTds = 0;
  let outstanding = 0;
  let paidClaims = 0;
  let dispatchedClaims = 0;

  // File trackers & Needs attention
  let finalApprovalFileNotReceived = 0;
  let fileReceivedNotSubmitted = 0;
  let preauthNoBill = 0;
  let queryPending = 0;
  let billedNotDispatched = 0;
  let dispatchedApprovalPending = 0;
  let approvedPaymentPending = 0;

  // Breakdowns
  const hospitalMap = new Map();
  const insuranceMap = new Map();
  const tpaMap = new Map();
  const monthMap = new Map();
  const statusCountMap = new Map();
  const outstandingClaimsList = [];

  const upsertGroup = (map, key, name, claim, vals) => {
    const k = key || '__none__';
    let row = map.get(k);
    if (!row) {
      row = {
        id: key || null,
        name: name || '(no name)',
        claims: 0,
        billed: 0,
        approved: 0,
        received: 0,
        tds: 0,
        outstanding: 0,
        paid: 0,
      };
      map.set(k, row);
    }
    row.claims += 1;
    row.billed += vals.bill;
    row.approved += vals.appr;
    row.received += vals.recv;
    row.tds += vals.tds;
    row.outstanding += vals.out;
    if (vals.paid) row.paid += 1;
  };

  for (const c of claims) {
    // Type grouping
    if (c.claimType === 'cashless') {
      cashlessOnlyCount += 1;
      cashlessClaims.push(c);
    } else if (c.claimType === 'cashless_anywhere') {
      cashlessAnywhereCount += 1;
      cashlessClaims.push(c);
    } else if (c.claimType === 'grievance') {
      grievanceCount += 1;
      reimbursementClaims.push(c);
    } else {
      reimbursementOnlyCount += 1;
      reimbursementClaims.push(c);
    }

    const bill = Number(c.hospitalFinalBill) || 0;
    const mou = Number(c.mouDiscount) || 0;
    const appr = Number(c.finalApprovalAmount) || 0;
    const paid = isClaimPaid(c);
    const recv = claimReceivedAmount(c);
    const tds = paid ? (Number(c.tds) || 0) : 0;
    const bank = paid ? (Number(c.bankTransferAmount) || 0) : 0;
    const out = claimOutstandingAmount(c);
    const disp = isDispatched(c);

    if (bill > 0) billedClaims += 1;
    hospitalBill += bill;
    mouDiscount += mou;
    if (appr > 0) approvedClaims += 1;
    approvedAmount += appr;
    receivedTotal += recv;
    receivedBank += bank;
    receivedTds += tds;
    outstanding += out;
    if (paid) paidClaims += 1;
    if (disp) dispatchedClaims += 1;

    // Status count
    const stKey = (c.status || '').trim() || '__unset__';
    statusCountMap.set(stKey, (statusCountMap.get(stKey) || 0) + 1);

    // Trackers & Needs attention
    if (DASHBOARD_TRACKER_FILTERS.final_approval_file_pending(c)) finalApprovalFileNotReceived += 1;
    if (DASHBOARD_TRACKER_FILTERS.file_not_submitted(c)) fileReceivedNotSubmitted += 1;
    if (DASHBOARD_TRACKER_FILTERS.preauth_no_bill(c)) preauthNoBill += 1;
    if (c.status === 'query') queryPending += 1;
    if (DASHBOARD_TRACKER_FILTERS.billed_not_dispatched(c)) billedNotDispatched += 1;
    if (DASHBOARD_TRACKER_FILTERS.dispatched_approval_pending(c)) dispatchedApprovalPending += 1;
    if (DASHBOARD_TRACKER_FILTERS.approved_payment_pending(c)) approvedPaymentPending += 1;

    // Breakdown groups
    const vals = { bill, appr, recv, tds, out, paid };
    upsertGroup(
      hospitalMap,
      c.isDirectPatient ? '__direct__' : c.hospitalId,
      c.isDirectPatient ? (c.hospital?.name ? `${c.hospital.name} (Direct)` : 'Direct Patient') : (c.hospital?.name || '(no name)'),
      c,
      vals
    );
    upsertGroup(
      insuranceMap,
      c.insuranceCompanyId,
      c.insuranceCompany?.name || '(no insurance)',
      c,
      vals
    );
    upsertGroup(
      tpaMap,
      c.tpaId,
      c.tpa?.name || '(no TPA / Direct)',
      c,
      vals
    );

    // Monthly trend
    const mk = monthKeyAndLabel(c.month || c.createdAt);
    if (mk) {
      let mRow = monthMap.get(mk.key);
      if (!mRow) {
        mRow = { key: mk.key, label: mk.label, billed: 0, received: 0, approved: 0, count: 0 };
        monthMap.set(mk.key, mRow);
      }
      mRow.billed += bill;
      mRow.received += recv;
      mRow.approved += appr;
      mRow.count += 1;
    }

    // Top outstanding individual claims
    if (out > 0) {
      outstandingClaimsList.push({
        id: c.id,
        patientName: c.patientName || '-',
        hospitalName: c.hospital?.name || (c.isDirectPatient ? 'Direct Patient' : '-'),
        insuranceName: c.insuranceCompany?.name || c.tpa?.name || '-',
        outstanding: out,
        status: c.status,
      });
    }
  }

  hospitalBill = round2(hospitalBill);
  mouDiscount = round2(mouDiscount);
  approvedAmount = round2(approvedAmount);
  receivedTotal = round2(receivedTotal);
  receivedBank = round2(receivedBank);
  receivedTds = round2(receivedTds);
  outstanding = round2(outstanding);

  const totalClaims = claims.length;
  const paymentDonePercent = totalClaims > 0 ? Math.round((paidClaims / totalClaims) * 100) : 0;

  // Money flow
  const otherAmount = round2(Math.max(0, hospitalBill - receivedTotal - outstanding));
  const receivedPct = hospitalBill > 0 ? Math.round((receivedTotal / hospitalBill) * 100) : 0;
  const outstandingPct = hospitalBill > 0 ? Math.round((outstanding / hospitalBill) * 100) : 0;
  const collectionDenom = receivedTotal + outstanding;
  const collectionRatePct = collectionDenom > 0 ? Math.round((receivedTotal / collectionDenom) * 100) : 0;

  // Claim journey
  const pctOf = (n) => (totalClaims > 0 ? Math.round((n / totalClaims) * 100) : 0);
  const claimJourney = [
    { key: 'preauth', label: 'Pre-Auth', count: totalClaims, pct: totalClaims > 0 ? 100 : 0, query: '' },
    { key: 'billed', label: 'Billed', count: billedClaims, pct: pctOf(billedClaims), query: 'dashboardFilter=journey_billed' },
    { key: 'dispatched', label: 'Dispatched', count: dispatchedClaims, pct: pctOf(dispatchedClaims), query: 'dashboardFilter=journey_dispatched' },
    { key: 'approved', label: 'Approved', count: approvedClaims, pct: pctOf(approvedClaims), query: 'dashboardFilter=journey_approved' },
    { key: 'paid', label: 'Paid', count: paidClaims, pct: pctOf(paidClaims), query: 'dashboardFilter=journey_paid' },
  ];

  // Claim Status Donut
  const statusMetaBySlug = new Map(allStatuses.map((s) => [s.slug, s]));
  const claimStatusDonut = Array.from(statusCountMap.entries())
    .map(([slug, count]) => {
      if (slug === '__unset__') {
        return { slug: '', label: 'Not updated', color: 'gray', count, pct: pctOf(count) };
      }
      const meta = statusMetaBySlug.get(slug);
      return {
        slug,
        label: meta?.label || slug.replace(/_/g, ' '),
        color: meta?.color || 'gray',
        count,
        pct: pctOf(count),
      };
    })
    .sort((a, b) => b.count - a.count);

  const finalizeGroup = (map) =>
    Array.from(map.values())
      .map((r) => ({
        ...r,
        billed: round2(r.billed),
        approved: round2(r.approved),
        received: round2(r.received),
        tds: round2(r.tds),
        outstanding: round2(r.outstanding),
        other: round2(Math.max(0, r.billed - r.received - r.outstanding)),
      }))
      .sort((a, b) => b.billed - a.billed || b.claims - a.claims);

  const monthlyTrend = Array.from(monthMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((m) => ({
      ...m,
      billed: round2(m.billed),
      received: round2(m.received),
      approved: round2(m.approved),
    }));

  const topOutstanding = outstandingClaimsList
    .sort((a, b) => b.outstanding - a.outstanding)
    .slice(0, 10);

  return {
    generatedAt: new Date().toISOString(),
    counts: {
      total: totalClaims,
      cashless: cashlessOnlyCount,
      cashlessAnywhere: cashlessAnywhereCount,
      reimbursement: reimbursementOnlyCount,
      grievance: grievanceCount,
      billed: billedClaims,
      approved: approvedClaims,
      dispatched: dispatchedClaims,
      paid: paidClaims,
    },
    pipelines: {
      cashless: buildPipeline(cashlessClaims, CASHLESS_STAGES),
      reimbursement: buildPipeline(reimbursementClaims, REIMBURSEMENT_STAGES, { countPaidInSettledAlso: true }),
    },
    fileTrackers: {
      finalApprovalFileNotReceived,
      fileReceivedNotSubmitted,
    },
    kpis: {
      totalClaims,
      billedClaims,
      hospitalBill,
      mouDiscount,
      approvedAmount,
      approvedClaims,
      receivedTotal,
      receivedBank,
      receivedTds,
      outstanding,
      paymentDonePercent,
      paidClaims,
    },
    moneyFlow: {
      received: receivedTotal,
      outstanding,
      other: otherAmount,
      totalBilled: hospitalBill,
      receivedPct,
      outstandingPct,
      collectionRatePct,
    },
    claimJourney,
    claimStatusDonut,
    needsAttention: [
      { key: 'preauth_no_bill', label: 'Pre-Auth done, bill not created', dot: '#ef4444', count: preauthNoBill, query: 'dashboardFilter=preauth_no_bill' },
      { key: 'query_pending', label: 'Query pending - a reply is needed', dot: '#f59e0b', count: queryPending, query: 'status=query' },
      { key: 'billed_not_dispatched', label: 'Billed, file not dispatched yet', dot: '#eab308', count: billedNotDispatched, query: 'dashboardFilter=billed_not_dispatched' },
      { key: 'dispatched_approval_pending', label: 'File dispatched, approval pending', dot: '#a855f7', count: dispatchedApprovalPending, query: 'dashboardFilter=dispatched_approval_pending' },
      { key: 'approved_payment_pending', label: 'Approved, payment pending', dot: '#06b6d4', count: approvedPaymentPending, query: 'dashboardFilter=approved_payment_pending' },
    ],
    breakdown: {
      byHospital: finalizeGroup(hospitalMap),
      byInsurance: finalizeGroup(insuranceMap),
      byTpa: finalizeGroup(tpaMap),
    },
    monthlyTrend,
    topOutstanding,
  };
};

module.exports = {
  CASHLESS_STAGES,
  REIMBURSEMENT_STAGES,
  DASHBOARD_TRACKER_FILTERS,
  computeClaimDashboardAnalytics,
};
