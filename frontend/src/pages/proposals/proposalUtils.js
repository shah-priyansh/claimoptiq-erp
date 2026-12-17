// Client-side mirror of backend/utils/proposalRates.js formatting so the
// live Schedule preview matches the generated Proposal PDF 1:1.

export const CALC_BASIS_OPTIONS = [
  { value: 'hospital_final_bill', label: 'Hospital Final Bill' },
  { value: 'final_approval', label: 'Final Approval Amount' },
  { value: 'settlement_amount', label: 'Settlement Amount' },
];

export const BILLING_TYPE_OPTIONS = [
  { value: 'fixed_onetime', label: 'Fixed One-Time' },
  { value: 'fixed_monthly', label: 'Fixed Monthly' },
  { value: 'per_claim_slab', label: 'Per Claim Slab' },
  { value: 'percentage', label: 'Percentage' },
];

export const OVER_LIMIT_OPTIONS = [
  { value: 'per_claim', label: 'Per Claim' },
  { value: 'percentage', label: 'Percentage' },
  { value: 'per_claim_slab', label: 'Per Claim Slab' },
];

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

export const formatIndianInt = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');

export const formatIndianMoney = (n) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const ordinalDay = (day) => {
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

export const formatSlabRange = (rangeStart, rangeEnd) => {
  const start = Number(rangeStart) || 0;
  const end = Number(rangeEnd) || 0;
  const startLabel = start === 0 ? '00000' : formatIndianInt(start);
  if (end <= 0) return `Above ${startLabel}`;
  return `${startLabel} - ${formatIndianInt(end)}`;
};

export const computeActivityPreview = (svc, empanelmentApplicationFee = 100000) => {
  const name = (svc.serviceName || '').trim() || 'Consultancy Service';
  const billingType = svc.billingType || 'fixed_onetime';
  const isEmpanelment = svc.isEmpanelment !== undefined
    ? Boolean(svc.isEmpanelment)
    : /empanel|gic|cashless tie/i.test(name);
  const isNabh = /nabh/i.test(name);

  let rateText = '';
  let rateSubText = '';
  let slabTable = null;

  if (svc.rateTextOverride) {
    rateText = svc.rateTextOverride;
    rateSubText = svc.rateSubTextOverride || '';
  } else if (billingType === 'fixed_onetime') {
    const amt = formatIndianInt(svc.fixedAmount || 0);
    if (svc.overLimitInsuranceWise) {
      rateText = `Rs. ${amt}/- (Per Company).`;
      if (svc.includeApplicationFeeNote !== false && isEmpanelment && Number(empanelmentApplicationFee) > 0) {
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
      }
    }
  } else if (billingType === 'percentage') {
    const basis = CALC_BASIS_LABELS[svc.calculationBasis] || 'Billing Amount';
    rateText = `${Number(svc.percentageRate) || 0}% of ${basis}`;
  } else if (billingType === 'per_claim_slab') {
    rateText = '(Per File) as per below.';
  }

  const hasSlabs = billingType === 'per_claim_slab' ||
    (billingType === 'fixed_monthly' && svc.overLimitBehavior === 'per_claim_slab');
  if (hasSlabs && Array.isArray(svc.slabs) && svc.slabs.length > 0) {
    const sorted = [...svc.slabs].sort((a, b) => (a.rangeStart || 0) - (b.rangeStart || 0));
    const rows = sorted.map((s, idx) => ({
      sno: `${idx + 1}.`,
      rangeLabel: formatSlabRange(s.rangeStart, s.rangeEnd),
      priceLabel: formatIndianMoney(s.price),
    }));
    let incrementalNote = '';
    if (svc.slabMode === 'both' && Number(svc.slabIncrementRange) > 0 && Number(svc.slabIncrementPrice) > 0) {
      const last = sorted[sorted.length - 1];
      const threshold = (last && Number(last.rangeEnd) > 0)
        ? Number(last.rangeEnd)
        : (Number(svc.slabRangeStart) || 0);
      incrementalNote = threshold > 0
        ? `For every addition of ${formatIndianInt(svc.slabIncrementRange)}/-, an automatic addition of ${formatIndianInt(svc.slabIncrementPrice)}/- will be made after reaching ${formatIndianInt(threshold)}/-.`
        : `For every addition of ${formatIndianInt(svc.slabIncrementRange)}/-, an automatic addition of ${formatIndianInt(svc.slabIncrementPrice)}/- will be made.`;
    }
    slabTable = {
      serviceName: name,
      basisHeader: CALC_BASIS_HEADERS[svc.calculationBasis] || CALC_BASIS_HEADERS.none,
      rows,
      incrementalNote,
    };
  }

  return { rateText, rateSubText, slabTable, isEmpanelment };
};

export const PRESET_ACTIVITIES = {
  gic: () => ({
    serviceName: 'GIC Empanelment with Insurance Company (Private / PSU Company)',
    subtitle: '',
    billingType: 'fixed_onetime',
    fixedAmount: 25000,
    overLimitInsuranceWise: true,
    isEmpanelment: true,
    includeApplicationFeeNote: true,
    calculationBasis: 'hospital_final_bill',
    percentageRate: 0,
    claimLimit: 0,
    overLimitBehavior: 'per_claim',
    overLimitPerClaimAmount: 0,
    slabMode: 'slab_wise',
    slabRangeStart: 0,
    slabIncrementRange: 0,
    slabIncrementPrice: 0,
    slabs: [],
  }),
  nabh: () => ({
    serviceName: 'NABH ACCREDITATION',
    subtitle: '(Excluding NABH Certificate fees and Physical/ Virtual audit fees.)',
    billingType: 'fixed_onetime',
    fixedAmount: 120000,
    overLimitInsuranceWise: false,
    isEmpanelment: false,
    includeApplicationFeeNote: false,
    calculationBasis: 'hospital_final_bill',
    percentageRate: 0,
    claimLimit: 0,
    overLimitBehavior: 'per_claim',
    overLimitPerClaimAmount: 0,
    slabMode: 'slab_wise',
    slabRangeStart: 0,
    slabIncrementRange: 0,
    slabIncrementPrice: 0,
    slabs: [],
  }),
  tpa: () => ({
    serviceName: 'TPA Desk',
    subtitle: '',
    billingType: 'per_claim_slab',
    fixedAmount: 0,
    overLimitInsuranceWise: false,
    isEmpanelment: false,
    includeApplicationFeeNote: false,
    calculationBasis: 'hospital_final_bill',
    percentageRate: 0,
    claimLimit: 0,
    overLimitBehavior: 'per_claim',
    overLimitPerClaimAmount: 0,
    slabMode: 'both',
    slabRangeStart: 0,
    slabIncrementRange: 50000,
    slabIncrementPrice: 500,
    slabs: [
      { rangeStart: 0, rangeEnd: 50000, price: 1500 },
      { rangeStart: 50001, rangeEnd: 100000, price: 2000 },
    ],
  }),
  custom: () => ({
    serviceName: '',
    subtitle: '',
    billingType: 'fixed_onetime',
    fixedAmount: 0,
    overLimitInsuranceWise: false,
    isEmpanelment: false,
    includeApplicationFeeNote: false,
    calculationBasis: 'hospital_final_bill',
    percentageRate: 0,
    claimLimit: 0,
    overLimitBehavior: 'per_claim',
    overLimitPerClaimAmount: 0,
    slabMode: 'slab_wise',
    slabRangeStart: 0,
    slabIncrementRange: 0,
    slabIncrementPrice: 0,
    slabs: [],
  }),
};
