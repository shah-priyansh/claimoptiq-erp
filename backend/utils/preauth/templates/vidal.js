// Vidal Health Insurance TPA — standard Part-C (Revised), 4 pages (A4).
// Vector underline rules and 21 x 14pt checkboxes; text sits 2pt above each
// rule, and grey "(DD/MM/YYYY)" hints to the right of a rule are left as is.
// TPA name is pre-printed. No form-specific fields. Link-K TPA's form is the
// same layout (see linkK.js).
const L = (k, p, ruleY, x, w, extra = {}) => ({ k, p, x: x + 2, y: ruleY - 2, w: w - 4, ...extra });
const box = (x, top) => [x, top, 21, 14];
const yesNo = (k, p, top, yesX, noX, noTop = top) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, noTop), eq: 'no' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [308, y - 9, 12, 10], has });

const CHRONIC = [
  ['chronicDiabetes', 151], ['chronicHeart', 163], ['chronicHypertension', 175], ['chronicHyperlipidemia', 187],
  ['chronicOsteoarthritis', 199], ['chronicAsthma', 212], ['chronicCancer', 224], ['chronicAlcohol', 235], ['chronicHiv', 247],
];
const COSTS = [
  ['costRoom', 353, 369], ['costInvestigation', 378, 369], ['costIcu', 399, 370], ['costOt', 422, 369],
  ['costProfessional', 444, 370], ['costMedicines', 468, 393], ['costOther', 492, 370],
  ['costPackage', 513, 370], ['costTotal', 539, 369],
];

module.exports = {
  id: 'vidal',
  label: 'Vidal Health TPA',
  kind: 'tpa',
  match: /vidal/i,
  file: 'library/vidal.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / hospital ──
    L('payerPhone', 0, 142, 261, 289),
    L('hospitalName', 0, 191, 261, 289),
    L('hospitalAddress', 0, 215, 261, 289),
    L('rohiniId', 0, 236, 261, 289),
    L('hospitalEmail', 0, 260, 261, 289, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 329, 261, 289),
    { k: 'gender', p: 0, box: box(286, 338), eq: 'male' },
    { k: 'gender', p: 0, box: box(354, 338), eq: 'female' },
    { k: 'gender', p: 0, box: box(426, 338), eq: 'third' },
    // Age rule has a printed "/" at x 280: years before it, months after.
    L('ageYears', 0, 376, 261, 18),
    L('ageMonths', 0, 376, 286, 30),
    L('dob', 0, 400, 261, 182, { fmt: 'dmy' }),
    L('patientMobile', 0, 426, 261, 289),
    L('relativeContact', 0, 450, 265, 287),
    L('insuredCardId', 0, 474, 261, 289),
    L('policyAndCorporate', 0, 495, 264, 285),
    L('employeeId', 0, 521, 261, 289),
    ...yesNo('hasOtherInsurance', 0, 528, 383, 450, 527),
    L('otherInsurer', 0, 564, 261, 289),
    L('otherInsuranceDetails', 0, 585, 261, 289),
    ...yesNo('hasFamilyPhysician', 0, 599, 357, 425),
    L('familyPhysicianName', 0, 634, 261, 289),
    L('familyPhysicianContact', 0, 655, 261, 289),
    L('patientAddress', 0, 681, 262, 287),
    L('occupation', 0, 705, 261, 289),

    // ── Page 2: treating doctor / accident / maternity ──
    L('doctorName', 1, 51, 261, 289),
    L('doctorContact', 1, 73, 261, 289),
    L('complaints', 1, 96, 316, 232),
    L('clinicalFindings', 1, 122, 261, 289),
    L('ailmentDays', 1, 142, 261, 80),
    L('firstConsultDate', 1, 164, 261, 198, { fmt: 'dmy' }),
    L('pastHistory', 1, 189, 317, 233),
    L('diagnosis', 1, 213, 261, 289),
    L('icd10', 1, 238, 261, 289),
    paren('medical', 293), paren('surgical', 308), paren('intensive', 323), paren('investigation', 338), paren('nonAllopathic', 353),
    L('investigationDetails', 1, 376, 399, 153),
    L('drugRoute', 1, 399, 263, 289, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 421, 263, 289),
    L('icd10Pcs', 1, 448, 263, 289),
    L('otherTreatment', 1, 471, 263, 289),
    L('injuryCause', 1, 496, 263, 289),
    ...yesNo('isRta', 1, 546, 440, 509),
    L('injuryDate', 1, 579, 261, 179, { fmt: 'dmy' }),
    ...yesNo('reportedToPolice', 1, 590, 440, 508),
    L('firNo', 1, 627, 261, 289),
    ...yesNo('substanceAbuse', 1, 637, 440, 508),
    ...yesNo('substanceTest', 1, 660, 440, 508, 659),
    { k: 'matG', p: 1, cells: { x: 325, top: 688, h: 14, pitch: 21, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 393, top: 687, h: 14, pitch: 21, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 458, top: 688, h: 14, pitch: 21, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 526, top: 687, h: 14, pitch: 21, n: 1 } },
    L('expectedDelivery', 1, 729, 261, 179, { fmt: 'dmy' }),

    // ── Page 3: admission, chronic illness, cost estimate, doctor declaration ──
    L('admitDate', 2, 58, 369, 118, { fmt: 'dmy' }),
    L('admitTime', 2, 80, 369, 118),
    { k: 'admissionType', p: 2, box: box(427, 90), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(499, 90), eq: 'planned' },
    // "MM/YYYY" lined up so its slash falls on the printed "/" at x 383.
    ...CHRONIC.map(([k, y]) => L(k, 2, y, 371, 175, { fmt: 'my', size: 8 })),
    L('chronicOther', 2, 259, 369, 179, { size: 8 }),
    L('expectedStayDays', 2, 283, 369, 129),
    L('icuDays', 2, 309, 370, 128),
    L('roomType', 2, 332, 370, 180),
    ...COSTS.map(([k, y, x]) => L(k, 2, y, x, 180, { fmt: 'money' })),
    L('doctorName', 2, 627, 222, 299),
    L('doctorQualification', 2, 651, 222, 299),
    L('doctorRegNo', 2, 678, 227, 293),

    // ── Page 4: patient declaration ──
    L('patientName', 3, 315, 176, 307),
    L('patientMobile', 3, 331, 130, 138),
    L('email', 3, 331, 360, 116, { upper: false }),
  ],
};
