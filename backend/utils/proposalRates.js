// Pure helpers that convert a Hospital's rate versions & billing services
// into structured Proposal activities, slab tables, and payment terms.

const { resolveRateVersion } = require('./rateVersions');
const { round2 } = require('./money');

const CALC_BASIS_LABELS = {
  hospital_final_bill: 'Hospital Final Bill',
  final_approval: 'Final Approval Amount',
  settlement_amount: 'Settlement Amount',
  none: 'Billing Amount',
};

const CALC_BASIS_HEADERS = {
  hospital_final_bill: 'HOSPITAL BILLING AMT. (RS.)',
  final_approval: 'FINAL APPROVAL AMT. (RS.)',
  settlement_amount: 'SETTLEMENT AMT. (RS.)',
  none: 'BILLING AMT. (RS.)',
};

const formatIndianInt = (n) => {
  const num = Math.round(Number(n) || 0);
  return num.toLocaleString('en-IN');
};

const formatIndianMoney = (n) => {
  const v = round2(Number(n) || 0);
  return v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const ordinalDay = (day) => {
  const d = Math.max(1, Math.min(31, parseInt(day, 10) || 7));
  const mod100 = d % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${d}th`;
  switch (d % 10) {
    case 1: return `${d}st`;
    case 2: return `${d}nd`;
    case 3: return `${d}rd`;
    default: return `${d}th`;
  }
};

// Formats a date or YYYY-MM-DD string as DD-MM-YYYY without local-TZ drift.
const formatProposalDate = (val) => {
  if (!val) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(val));
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return String(val);
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = dt.getUTCFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

const isEmpanelmentServiceName = (name = '') =>
  /empanel|gic|cashless tie/i.test(String(name));

const isNabhServiceName = (name = '') =>
  /nabh/i.test(String(name));

const isTpaDeskServiceName = (name = '') =>
  /tpa/i.test(String(name));

const formatSlabRange = (rangeStart, rangeEnd) => {
  const start = Number(rangeStart) || 0;
  const end = Number(rangeEnd) || 0;
  const startLabel = start === 0 ? '00000' : formatIndianInt(start);
  if (end <= 0) return `Above ${startLabel}`;
  return `${startLabel} - ${formatIndianInt(end)}`;
};

const buildSlabTableForService = (svc) => {
  const slabs = [...(svc.slabs || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.rangeStart - b.rangeStart);
  const rows = slabs.map((slab, idx) => ({
    sno: `${idx + 1}.`,
    rangeLabel: formatSlabRange(slab.rangeStart, slab.rangeEnd),
    priceLabel: formatIndianMoney(slab.price),
  }));

  let incrementalNote = '';
  const hasIncremental = svc.slabMode === 'both' && Number(svc.slabIncrementRange) > 0 && Number(svc.slabIncrementPrice) > 0;
  if (hasIncremental) {
    const lastSlab = slabs[slabs.length - 1];
    const threshold = (lastSlab && Number(lastSlab.rangeEnd) > 0)
      ? Number(lastSlab.rangeEnd)
      : (Number(svc.slabRangeStart) || 0);
    const incRange = formatIndianInt(svc.slabIncrementRange);
    const incPrice = formatIndianInt(svc.slabIncrementPrice);
    incrementalNote = threshold > 0
      ? `For every addition of ${incRange}/-, an automatic addition of ${incPrice}/- will be made after reaching ${formatIndianInt(threshold)}/-.`
      : `For every addition of ${incRange}/-, an automatic addition of ${incPrice}/- will be made.`;
  }

  return {
    serviceName: svc.serviceName || 'TPA Desk',
    basisHeader: CALC_BASIS_HEADERS[svc.calculationBasis] || CALC_BASIS_HEADERS.none,
    rows,
    incrementalNote,
  };
};

// Formats a single HospitalBillingService (or Proposal activity item) into
// display strings for the "Schedule of Project Activities" table.
const formatActivityRow = (svc, opts = {}) => {
  const empanelmentApplicationFee = Number(opts.empanelmentApplicationFee) || 0;
  const name = (svc.serviceName || '').trim() || 'Consultancy Service';
  const billingType = svc.billingType || 'fixed_onetime';
  const isEmpanelment = svc.isEmpanelment !== undefined ? Boolean(svc.isEmpanelment) : isEmpanelmentServiceName(name);
  const isNabh = isNabhServiceName(name);
  const isTpa = isTpaDeskServiceName(name) || billingType === 'per_claim_slab' || billingType === 'fixed_monthly';

  let subtitle = typeof svc.subtitle === 'string' ? svc.subtitle.trim() : '';
  if (!subtitle && isNabh && !svc._customSubtitleCleared) {
    subtitle = '(Excluding NABH Certificate fees and Physical/ Virtual audit fees.)';
  }

  let rateText = '';
  let rateSubText = '';
  let slabTable = null;

  if (svc.rateTextOverride) {
    rateText = String(svc.rateTextOverride);
    rateSubText = svc.rateSubTextOverride ? String(svc.rateSubTextOverride) : '';
  } else if (billingType === 'fixed_onetime') {
    const amt = formatIndianInt(svc.fixedAmount || 0);
    if (svc.overLimitInsuranceWise) {
      rateText = `Rs. ${amt}/- (Per Company).`;
      const showAppFee = svc.includeApplicationFeeNote !== false && isEmpanelment && empanelmentApplicationFee > 0;
      if (showAppFee) {
        rateSubText = `*Rs. ${formatIndianInt(empanelmentApplicationFee)}/- one time application charges extra.`;
      }
    } else if (isNabh) {
      rateText = `${amt}/-`;
    } else {
      rateText = `Rs. ${amt}/- (One-Time)`;
    }
  } else if (billingType === 'fixed_monthly') {
    const amt = formatIndianInt(svc.fixedAmount || 0);
    rateText = `Rs. ${amt}/- Per Month`;
    const limit = Number(svc.claimLimit) || 0;
    if (limit > 0) {
      if (svc.overLimitBehavior === 'per_claim') {
        const extra = formatIndianInt(svc.overLimitPerClaimAmount || 0);
        const unit = svc.overLimitInsuranceWise ? 'Per Company' : 'Per Claim';
        rateSubText = `Up to ${limit} claims/month. Beyond limit: Rs. ${extra}/- (${unit}).`;
      } else if (svc.overLimitBehavior === 'percentage') {
        const basis = CALC_BASIS_LABELS[svc.calculationBasis] || 'Billing Amount';
        rateSubText = `Up to ${limit} claims/month. Beyond limit: ${Number(svc.percentageRate) || 0}% of ${basis}.`;
      } else if (svc.overLimitBehavior === 'per_claim_slab') {
        rateSubText = `Up to ${limit} claims/month. Beyond limit: (Per File) as per below.`;
        slabTable = buildSlabTableForService(svc);
      }
    }
  } else if (billingType === 'percentage') {
    const basis = CALC_BASIS_LABELS[svc.calculationBasis] || 'Billing Amount';
    rateText = `${Number(svc.percentageRate) || 0}% of ${basis}`;
  } else if (billingType === 'per_claim_slab') {
    rateText = '(Per File) as per below.';
    slabTable = buildSlabTableForService(svc);
  }

  return {
    id: svc.id || undefined,
    serviceName: name,
    subtitle,
    billingType,
    fixedAmount: Number(svc.fixedAmount) || 0,
    claimLimit: Number(svc.claimLimit) || 0,
    overLimitBehavior: svc.overLimitBehavior || 'per_claim',
    overLimitPerClaimAmount: Number(svc.overLimitPerClaimAmount) || 0,
    overLimitInsuranceWise: Boolean(svc.overLimitInsuranceWise),
    calculationBasis: svc.calculationBasis || 'hospital_final_bill',
    percentageRate: Number(svc.percentageRate) || 0,
    slabMode: svc.slabMode || 'slab_wise',
    slabRangeStart: Number(svc.slabRangeStart) || 0,
    slabIncrementRange: Number(svc.slabIncrementRange) || 0,
    slabIncrementPrice: Number(svc.slabIncrementPrice) || 0,
    slabs: (svc.slabs || []).map((s, i) => ({
      rangeStart: Number(s.rangeStart) || 0,
      rangeEnd: Number(s.rangeEnd) || 0,
      price: Number(s.price) || 0,
      order: s.order ?? i,
    })),
    isEmpanelment,
    isTpa,
    includeApplicationFeeNote: svc.includeApplicationFeeNote !== false,
    rateText,
    rateSubText,
    slabTable,
  };
};

// Picks the requested rate version from `hospital.rateVersions` (by `rateVersionId`
// or by `proposalDate` via `resolveRateVersion`), falling back to `hospital.billingServices`.
const pickServicesForProposal = (hospital, { rateVersionId = null, proposalDate = null } = {}) => {
  const versions = Array.isArray(hospital?.rateVersions) ? hospital.rateVersions : [];
  if (rateVersionId && versions.length) {
    const matched = versions.find((v) => v.id === rateVersionId);
    if (matched) return { version: matched, services: matched.billingServices || [] };
  }
  if (versions.length) {
    const dt = proposalDate ? new Date(proposalDate) : new Date();
    const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
    const services = resolveRateVersion(versions, validDt);
    // Find which version object matched for UI display
    const matched = versions.find((v) => v.billingServices === services) || versions.find((v) => v.effectiveFromMonth == null) || versions[0];
    return { version: matched || null, services };
  }
  return { version: null, services: Array.isArray(hospital?.billingServices) ? hospital.billingServices : [] };
};

// Converts a hospital + options into the full normalized schedule & terms flags.
const buildProposalSchedule = (hospital, options = {}) => {
  const {
    rateVersionId = null,
    proposalDate = null,
    empanelmentApplicationFee = 100000,
    customActivities = null,
  } = options;

  let rawServices;
  let resolvedVersion = null;
  if (Array.isArray(customActivities)) {
    rawServices = customActivities;
  } else {
    const picked = pickServicesForProposal(hospital, { rateVersionId, proposalDate });
    resolvedVersion = picked.version;
    rawServices = (picked.services || []).filter((s) => s.isActive !== false);
  }

  const activities = rawServices.map((svc) => formatActivityRow(svc, { empanelmentApplicationFee }));
  const slabTables = activities.filter((a) => a.slabTable && a.slabTable.rows.length > 0).map((a) => a.slabTable);

  const hasEmpanelmentActivity = activities.some((a) => a.isEmpanelment);
  const hasTpaActivity = activities.some((a) => a.isTpa || a.billingType === 'per_claim_slab' || a.billingType === 'fixed_monthly');

  return {
    resolvedRateVersionId: resolvedVersion?.id || null,
    activities,
    slabTables,
    hasEmpanelmentActivity,
    hasTpaActivity,
  };
};

module.exports = {
  CALC_BASIS_LABELS,
  CALC_BASIS_HEADERS,
  formatIndianInt,
  formatIndianMoney,
  ordinalDay,
  formatProposalDate,
  formatSlabRange,
  formatActivityRow,
  buildSlabTableForService,
  pickServicesForProposal,
  buildProposalSchedule,
};
