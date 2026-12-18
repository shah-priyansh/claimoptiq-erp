const assert = require('node:assert/strict');
const { test } = require('node:test');
const { computeClaimDashboardAnalytics } = require('./claimDashboardAnalytics');

const statuses = [
  { slug: 'admitted', label: 'Patient Admitted', color: 'blue' },
  { slug: 'query', label: 'Query', color: 'yellow' },
  { slug: 'pre_auth_approved', label: 'Pre-auth Approved', color: 'purple' },
  { slug: 'discharge_approved', label: 'Discharge Approved', color: 'purple' },
  { slug: 'claim_rejected', label: 'Claim Rejected', color: 'red' },
  { slug: 'file_pending', label: 'File Pending', color: 'gray' },
  { slug: 'settled', label: 'Claim Settled', color: 'green' },
];

test('computeClaimDashboardAnalytics aggregates pipelines, money flow, breakdowns, and trackers', () => {
  const claims = [
    // Cashless settled
    {
      id: 'c1',
      patientName: 'Ramesh Patel',
      claimType: 'cashless',
      status: 'settled',
      hospitalId: 'h1',
      hospital: { name: 'Shreeji Hospital' },
      insuranceCompanyId: 'i1',
      insuranceCompany: { name: 'New India' },
      tpaId: 't1',
      tpa: { name: 'MediAssist' },
      month: '2026-08-01T00:00:00Z',
      hospitalFinalBill: 100000,
      mouDiscount: 5000,
      deduction: 5000,
      finalApprovalAmount: 90000,
      finalApprovalDate: '2026-08-05T00:00:00Z',
      fileReceivedDate: '2026-08-07T00:00:00Z',
      courierSubmitDate: '2026-08-08T00:00:00Z',
      settlementAmount: 90000,
      bankTransferAmount: 81000,
      tds: 9000,
      settlementDate: '2026-08-15T00:00:00Z',
    },
    // Cashless final approval done, file NOT received, payment pending
    {
      id: 'c2',
      patientName: 'Sita Shah',
      claimType: 'cashless',
      status: 'discharge_approved',
      hospitalId: 'h1',
      hospital: { name: 'Shreeji Hospital' },
      insuranceCompanyId: 'i1',
      insuranceCompany: { name: 'New India' },
      tpaId: 't1',
      tpa: { name: 'MediAssist' },
      month: '2026-08-01T00:00:00Z',
      hospitalFinalBill: 60000,
      mouDiscount: 0,
      deduction: 0,
      finalApprovalAmount: 55000,
      finalApprovalDate: '2026-08-10T00:00:00Z',
      fileReceivedDate: null,
      courierSubmitDate: null,
      onlineSubmitDate: null,
      bankTransferAmount: 0,
      tds: 0,
    },
    // Cashless rejected
    {
      id: 'c3',
      patientName: 'Mohan Desai',
      claimType: 'cashless',
      status: 'claim_rejected',
      hospitalId: 'h2',
      hospital: { name: 'Alpha Hospital' },
      insuranceCompanyId: 'i2',
      insuranceCompany: { name: 'United India' },
      month: '2026-09-01T00:00:00Z',
      hospitalFinalBill: 40000,
      finalApprovalAmount: 0,
    },
    // Reimbursement query + file received not submitted
    {
      id: 'c4',
      patientName: 'Kiran Joshi',
      claimType: 'reimbursement',
      status: 'query',
      hospitalId: 'h2',
      hospital: { name: 'Alpha Hospital' },
      insuranceCompanyId: 'i2',
      insuranceCompany: { name: 'United India' },
      month: '2026-09-01T00:00:00Z',
      hospitalFinalBill: 30000,
      finalApprovalAmount: 0,
      fileReceivedDate: '2026-09-03T00:00:00Z',
      courierSubmitDate: null,
      onlineSubmitDate: null,
    },
  ];

  const out = computeClaimDashboardAnalytics(claims, statuses);
  assert.equal(out.counts.total, 4);
  assert.equal(out.counts.cashless, 3);
  assert.equal(out.counts.reimbursement, 1);

  assert.equal(out.kpis.hospitalBill, 230000);
  assert.equal(out.kpis.mouDiscount, 5000);
  assert.equal(out.kpis.approvedAmount, 145000);
  assert.equal(out.kpis.approvedClaims, 2);
  assert.equal(out.kpis.receivedTotal, 90000);
  assert.equal(out.kpis.receivedBank, 81000);
  assert.equal(out.kpis.receivedTds, 9000);
  // c2 approved 55000 + c4 bill 30000 = 85000 outstanding
  assert.equal(out.kpis.outstanding, 85000);
  assert.equal(out.kpis.paidClaims, 1);
  assert.equal(out.kpis.paymentDonePercent, 25);

  // Money flow
  assert.equal(out.moneyFlow.other, 55000); // 230000 - 90000 - 85000
  assert.equal(out.moneyFlow.collectionRatePct, 51); // 90000 / 175000

  // File trackers
  assert.equal(out.fileTrackers.finalApprovalFileNotReceived, 1);
  assert.equal(out.fileTrackers.fileReceivedNotSubmitted, 1);

  // Pipelines
  const cashlessFinal = out.pipelines.cashless.stages.find((s) => s.key === 'final_approval');
  assert.equal(cashlessFinal.count, 2);
  const reimbQuery = out.pipelines.reimbursement.stages.find((s) => s.key === 'query_received');
  assert.equal(reimbQuery.count, 1);

  // Breakdowns
  assert.equal(out.breakdown.byHospital.length, 2);
  assert.equal(out.breakdown.byHospital[0].name, 'Shreeji Hospital');
  assert.equal(out.breakdown.byHospital[0].paid, 1);
  assert.equal(out.topOutstanding.length, 2);
  assert.equal(out.topOutstanding[0].patientName, 'Sita Shah');
  assert.equal(out.monthlyTrend.length, 2);
});
