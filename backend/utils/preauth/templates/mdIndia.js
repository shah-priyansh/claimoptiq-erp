// MD India Health Insurance TPA — standard Part-C (Revised), 6 pages (US
// letter). Vector underline rules and ~19 x 13pt checkboxes; text sits 2pt
// above each rule. Grey date / time hints ("DD/MM/YYYY", "( HH : MM )")
// printed where the value goes are whited out first. TPA name and toll-free
// numbers are pre-printed. No form-specific fields.
const L = (k, p, ruleY, x, w, extra = {}) => ({ k, p, x: x + 2, y: ruleY - 2, w: w - 4, ...extra });
const box = (x, top) => [x, top, 19.5, 13];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [290, y - 9, 18, 10], has });

const CHRONIC = ['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
  'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'];
const CHRONIC_RULES = [182, 200, 218, 236, 253, 272, 289, 307, 325];
const COSTS = ['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal'];
const COST_RULES = [432, 451, 468, 486, 502, 521, 545, 565, 586];

module.exports = {
  id: 'md_india',
  label: 'MD India TPA',
  kind: 'tpa',
  match: /\bmd\s*india/i,
  file: 'library/md-india.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    L('hospitalName', 0, 179, 258, 324),
    L('hospitalAddress', 0, 206, 261, 321),
    L('rohiniId', 0, 225, 261, 321),
    L('hospitalEmail', 0, 243, 261, 321, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 313, 219, 363),
    { k: 'gender', p: 0, box: box(217.8, 319.6), eq: 'male' },
    { k: 'gender', p: 0, box: box(289.8, 319.6), eq: 'female' },
    { k: 'gender', p: 0, box: box(361.9, 319.6), eq: 'third' },
    { k: 'ageYears', p: 0, x: 300, y: 350, w: 90, fmt: 'age' },
    { k: 'dob', p: 0, x: 221, y: 368.5, w: 64, fmt: 'dmy', clear: [216, 356, 74, 15] },
    L('patientMobile', 0, 390, 219, 363),
    L('relativeContact', 0, 410, 220, 365),
    L('insuredCardId', 0, 431, 218, 364),
    L('policyAndCorporate', 0, 452, 219, 365),
    L('employeeId', 0, 471, 218, 364),
    ...yesNo('hasOtherInsurance', 0, 483.6, 311.5, 395.5),
    L('otherInsurer', 0, 511, 155, 317),
    L('otherInsuranceDetails', 0, 529, 155, 317),
    ...yesNo('hasFamilyPhysician', 0, 548.3, 312.2, 384.4),
    L('familyPhysicianName', 0, 578, 220, 365),
    L('familyPhysicianContact', 0, 597, 221, 361),
    L('patientAddress', 0, 616, 222, 363),
    L('occupation', 0, 635, 221, 363),

    // ── Page 2: treating doctor ──
    L('doctorName', 1, 85, 250, 335),
    L('doctorContact', 1, 103, 250, 335),
    L('complaints', 1, 121, 250, 335),
    L('clinicalFindings', 1, 139, 250, 335),
    L('ailmentDays', 1, 154, 294, 61),
    { k: 'firstConsultDate', p: 1, x: 340, y: 177.5, w: 64, fmt: 'dmy', clear: [335, 166, 74, 15] },
    L('pastHistory', 1, 197, 258, 325),
    { k: 'diagnosis', p: 1, x: 252, y: 220, w: 330 },
    { k: 'icd10', p: 1, x: 252, y: 238, w: 330 },
    paren('medical', 281), paren('surgical', 298), paren('intensive', 317), paren('investigation', 335), paren('nonAllopathic', 354),
    L('investigationDetails', 1, 376, 286, 296),
    L('drugRoute', 1, 394, 238, 345, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 415, 239, 343),
    L('icd10Pcs', 1, 435, 239, 343),
    L('otherTreatment', 1, 456, 239, 343),
    L('injuryCause', 1, 474, 239, 343),
    ...yesNo('isRta', 1, 527.5, 389.5, 461.5),
    { k: 'injuryDate', p: 1, x: 391, y: 556.5, w: 70, fmt: 'dmy', clear: [385, 545, 78, 15] },
    ...yesNo('reportedToPolice', 1, 563.5, 389.5, 461.5),
    L('firNo', 1, 592, 390, 90),
    ...yesNo('substanceAbuse', 1, 599.5, 389.5, 461.5),
    ...yesNo('substanceTest', 1, 623.5, 389.5, 461.5),
    { k: 'matG', p: 1, cells: { x: 239.5, top: 647.5, h: 13, pitch: 19, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 305.5, top: 647.5, h: 13, pitch: 19, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 383.5, top: 647.5, h: 13, pitch: 19, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 455.5, top: 647.5, h: 13, pitch: 19, n: 1 } },
    { k: 'expectedDelivery', p: 1, x: 420, y: 688.5, w: 64, fmt: 'dmy', clear: [415, 677, 74, 15] },

    // ── Page 3: admission, chronic illness, cost estimate ──
    { k: 'admitDate', p: 2, x: 405, y: 99, w: 68, fmt: 'dmy', clear: [399, 87, 80, 15] },
    { k: 'admitTime', p: 2, x: 410, y: 117, w: 40, clear: [399, 105, 58, 15] },
    { k: 'admissionType', p: 2, box: box(425.6, 125.0), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(521.5, 124.8), eq: 'planned' },
    ...CHRONIC.map((k, i) => L(k, 2, CHRONIC_RULES[i], 367, 210, { fmt: 'my' })),
    L('chronicOther', 2, 342, 367, 210),
    L('expectedStayDays', 2, 372, 368, 147),
    L('icuDays', 2, 394, 368, 147),
    L('roomType', 2, 415, 367, 209),
    ...COSTS.map((k, i) => L(k, 2, COST_RULES[i], 367, 209, { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    L('doctorName', 3, 147, 258, 232),
    L('doctorQualification', 3, 170, 259, 230),
    L('doctorRegNo', 3, 193, 254, 234),

    // ── Page 5: patient declaration ──
    L('patientName', 4, 416, 230, 299),
    L('patientMobile', 4, 439, 194, 138),
    L('email', 4, 439, 410, 108, { upper: false, size: 8 }),
  ],
};
