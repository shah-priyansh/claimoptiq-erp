// IndusInd General Insurance (formerly Reliance General) — Pre-Authorization
// Health Claim Form, 5 pages (A4). A ruled table: labels in the left cell,
// values in the cell beside them (two label / value pairs on many rows).
// Columns: label 36-167, value 167-298, right label 298-363, right value
// 363-559. Tick boxes are printed "o" glyphs; a tick is drawn over the "o".
// Values sit 2.5pt above the label's text bottom. Unique (per the comparison
// sheet): claim no., patient UHID, PAN, agent name / mobile / e-mail,
// attendant name, hospital code, and extra history rows (paralysis / CVA /
// epilepsy, psychiatric). Source-of-funds / income / room-type check rows are
// left for the patient / hospital to tick.
const V = (k, p, labelY, x, w, extra = {}) => ({ k, p, x, y: labelY - 2.5, w, ...extra });
const o = (k, p, x, labelY, extra) => ({ k, p, box: [x - 1.5, labelY - 9, 9, 9], ...extra });
const yesNoO = (k, p, labelY) => [o(k, p, 236, labelY, { eq: 'yes' }), o(k, p, 267, labelY, { eq: 'no' })];
// "Yes" ticked + "since" text when a chronic illness has a since-date.
const history = (k, labelY, fmt = 'my') => [o(k, 1, 236, labelY, { present: true }), V(k, 1, labelY, 302, 250, { fmt })];

module.exports = {
  id: 'indusind',
  label: 'IndusInd General Insurance',
  kind: 'insurer',
  match: /indusind|reliance\s*general/i,
  file: 'library/indusind.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'insurerClaimNo', label: 'IndusInd Claim No.', type: 'text' },
    { key: 'insuredName', label: 'Insured Name (proposer)', type: 'text', hint: 'Defaults to patient name' },
    { key: 'proposerPan', label: 'PAN No.', type: 'text' },
    { key: 'patientUhid', label: 'Patient UHID', type: 'text' },
    { key: 'attendantName', label: 'Attendant Name', type: 'text' },
    { key: 'agentName', label: 'Agent / Sub-Agent Name', type: 'text' },
    { key: 'agentMobile', label: 'Agent Mobile No.', type: 'text' },
    { key: 'agentEmail', label: 'Agent E-mail', type: 'text' },
    { key: 'tpaHospitalId', label: 'IndusInd Hospital Code', type: 'text' },
    { key: 'keyContactName', label: 'Hospital Contact Person', type: 'text' },
    { key: 'keyContactMobile', label: 'Hospital Contact Mobile', type: 'text' },
    { key: 'chronicParalysis', label: 'Paralysis / CVA / Epilepsy (since)', type: 'monthYear' },
    { key: 'chronicPsychiatric', label: 'Psychiatric Condition (since)', type: 'monthYear' },
    { key: 'lmpDate', label: 'LMP Date (maternity)', type: 'date' },
  ],
  derive: (v) => ({
    insuredName: v.insuredName || v.patientName,
    // The doctor cell is pre-printed "Name: Dr." — don't print a second "Dr.".
    doctorNameNoDr: String(v.doctorName || '').replace(/^\s*dr\.?\s*/i, ''),
    ailmentDaysText: v.ailmentDays ? `${v.ailmentDays} days` : '',
  }),
  placements: [
    // ── Page 1: insured ──
    V('insurerClaimNo', 0, 95, 482, 75, { size: 8 }),
    V('insuredName', 0, 179, 170, 385),
    V('patientMobile', 0, 199, 170, 125),
    V('policyNo', 0, 199, 366, 190),
    V('email', 0, 218, 170, 385, { upper: false }),
    V('corporateName', 0, 245, 170, 125),
    V('employeeId', 0, 245, 366, 190),
    V('proposerPan', 0, 266, 170, 125),
    V('agentName', 0, 323, 170, 385),
    V('agentMobile', 0, 346, 170, 125),
    V('agentEmail', 0, 352, 366, 190, { upper: false }),
    // ── Page 1: patient ──
    V('patientName', 0, 403, 170, 385),
    V('patientUhid', 0, 422, 170, 125),
    { k: 'ageYears', p: 0, x: 333, y: 419.5, w: 24 },
    { k: 'dob', p: 0, x: 434, y: 419.5, w: 105, fmt: 'dmy', clear: [430, 412, 112, 11] },
    o('gender', 0, 171, 442, { eq: 'male' }),
    o('gender', 0, 207, 442, { eq: 'female' }),
    V('patientMobile', 0, 442, 386, 170),
    V('email', 0, 462, 170, 385, { upper: false }),
    V('patientAddress', 0, 500, 170, 385),
    V('attendantName', 0, 539, 170, 385),
    // ── Page 1: service provider ──
    V('hospitalName', 0, 623, 170, 190),
    V('tpaHospitalId', 0, 625, 410, 145),
    V('hospitalAddress', 0, 647, 170, 385),
    V('hospitalCity', 0, 666, 170, 125),
    V('hospitalPincode', 0, 666, 366, 190),
    V('keyContactName', 0, 704, 170, 125),
    V('doctorNameNoDr', 0, 704, 349, 205),
    V('keyContactMobile', 0, 723, 170, 125),
    V('doctorQualification', 0, 723, 366, 190),

    // ── Page 2: provider (cont.) + case information ──
    V('doctorRegNo', 1, 106, 374, 182),
    V('hospitalEmail', 1, 125, 170, 125, { upper: false }),
    V('doctorContact', 1, 125, 366, 190),
    V('complaints', 1, 180, 170, 385),
    V('ailmentDaysText', 1, 199, 170, 125),
    { k: 'firstConsultDate', p: 1, x: 434, y: 196.5, w: 105, fmt: 'dmy', clear: [430, 189, 112, 11] },
    V('pastHistory', 1, 228, 170, 385),
    V('clinicalFindings', 1, 246, 170, 385),
    V('investigationDetails', 1, 266, 170, 385),
    V('diagnosis', 1, 286, 170, 385),
    o('lineOfTreatment', 1, 171, 305, { has: 'medical' }),
    o('lineOfTreatment', 1, 219, 305, { has: 'surgical' }),
    V('matG', 1, 343, 183, 14, { size: 8 }),
    V('matP', 1, 343, 207, 14, { size: 8 }),
    V('matL', 1, 343, 231, 14, { size: 8 }),
    V('matA', 1, 343, 258, 14, { size: 8 }),
    V('lmpDate', 1, 343, 370, 60, { fmt: 'dmy' }),
    V('expectedDelivery', 1, 343, 512, 45, { fmt: 'dmy' }),
    o('substanceAbuse', 1, 171, 384, { eq: 'yes' }),
    o('substanceAbuse', 1, 201, 384, { eq: 'no' }),
    V('firNo', 1, 409, 170, 125),
    // ── Page 2: past medical history (Yes + since month / year) ──
    ...history('chronicHypertension', 447),
    ...history('chronicHeart', 467),
    ...history('chronicDiabetes', 486),
    ...history('chronicAsthma', 506),
    ...history('chronicParalysis', 526),
    ...history('chronicOsteoarthritis', 545),
    ...history('chronicCancer', 565),
    ...history('chronicHiv', 584),
    ...history('chronicAlcohol', 604),
    ...history('chronicPsychiatric', 624),
    o('chronicOther', 1, 236, 643, { present: true }),
    V('chronicOther', 1, 643, 302, 250),
    V('roomType', 1, 726, 170, 385),

    // ── Page 3: admission + billing ──
    o('admissionType', 2, 171, 106, { eq: 'planned' }),
    o('admissionType', 2, 219, 106, { eq: 'emergency' }),
    { k: 'admitDate', p: 2, x: 434, y: 103.5, w: 105, fmt: 'dmy', clear: [430, 96, 112, 11] },
    { k: 'expectedStayDays', p: 2, x: 182, y: 121.5, w: 40 },
    o('costPackage', 2, 432, 125, { present: true }),
    V('costPackage', 2, 143, 170, 125, { fmt: 'money' }),
    ...[['costRoom', 218], ['costProfessional', 238], ['costOt', 277], ['costInvestigation', 316], ['costMedicines', 336], ['costTotal', 375]]
      .map(([k, y]) => V(k, 2, y, 205, 90, { fmt: 'money' })),
  ],
};
