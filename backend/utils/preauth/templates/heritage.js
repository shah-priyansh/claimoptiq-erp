// Heritage Health Insurance TPA — standard IRDAI Part-C (Revised), 6 pages
// (US letter). Typed underscore lines; dates / times / age are typed
// templates like "_____DD_____MM______YYYY", so each part goes on its own
// blank (underscore ≈ 5pt at this size). Checkboxes are vector rectangles.
// TPA name and toll-free numbers are pre-printed. No form-specific fields.
// (poppler's pdftotext crashes on this file; positions were read from a
// pdftocairo rewrite, which keeps the geometry.)
const L = (k, p, y, x, w, extra = {}) => ({ k, p, x: x + 2, y: y - 2.5, w: w - 4, ...extra });
const box = (x, top) => [x, top, 17, 14];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
// "_____DD_____MM______YYYY" starting at x0: blanks at +0, +39.4, +82.2.
const dateParts = (k, p, y, x0) => [
  { k, p, x: x0 + 6, y: y - 2.5, w: 22, fmt: 'dd' },
  { k, p, x: x0 + 45, y: y - 2.5, w: 22, fmt: 'mm' },
  { k, p, x: x0 + 86, y: y - 2.5, w: 28, fmt: 'yyyy' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [329, y - 10, 26, 11], has });

const CHRONIC = [
  ['chronicDiabetes', 176, 252], ['chronicHeart', 199, 252], ['chronicHypertension', 222, 252],
  ['chronicHyperlipidemia', 245, 252], ['chronicOsteoarthritis', 269, 252], ['chronicAsthma', 292, 288],
  ['chronicCancer', 315, 252], ['chronicAlcohol', 338, 288], ['chronicHiv', 362, 324],
];
const COSTS = [
  ['costRoom', 478, 363], ['costInvestigation', 501, 288], ['costIcu', 524, 252], ['costOt', 547, 252],
  ['costProfessional', 571, 396], ['costMedicines', 594, 432], ['costOther', 617, 252],
  ['costPackage', 640, 324], ['costTotal', 663, 288],
];

module.exports = {
  id: 'heritage',
  label: 'Heritage Health TPA',
  kind: 'tpa',
  match: /heritage/i,
  file: 'library/heritage.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    L('hospitalName', 0, 249, 216, 324),
    L('hospitalAddress', 0, 272, 216, 324),
    L('rohiniId', 0, 296, 216, 324),
    L('hospitalEmail', 0, 319, 216, 324, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 367, 216, 324),
    { k: 'gender', p: 0, box: box(219.0, 380.3), eq: 'male' },
    { k: 'gender', p: 0, box: box(293.3, 381.8), eq: 'female' },
    { k: 'gender', p: 0, box: box(369.0, 381.8), eq: 'third' },
    { k: 'ageYears', p: 0, x: 224, y: 410.5, w: 24 },
    { k: 'ageMonths', p: 0, x: 280, y: 410.5, w: 24 },
    ...dateParts('dob', 0, 436, 216),
    L('patientMobile', 0, 459, 216, 324),
    L('relativeContact', 0, 483, 288, 252),
    L('insuredCardId', 0, 506, 216, 324),
    L('policyAndCorporate', 0, 529, 288, 252),
    L('employeeId', 0, 552, 216, 324),
    ...yesNo('hasOtherInsurance', 0, 562.5, 369.0, 437.3),
    L('otherInsurer', 0, 599, 216, 324),
    L('otherInsuranceDetails', 0, 622, 216, 324),
    ...yesNo('hasFamilyPhysician', 0, 630.8, 259.5, 331.5),
    L('familyPhysicianName', 0, 668, 288, 252),
    L('familyPhysicianContact', 0, 692, 216, 324),
    L('patientAddress', 0, 715, 288, 252),
    L('occupation', 0, 738, 288, 252),

    // ── Page 2: treating doctor ──
    L('doctorName', 1, 82, 252, 288),
    L('doctorContact', 1, 105, 252, 288),
    L('complaints', 1, 128, 324, 216),
    L('clinicalFindings', 1, 151, 252, 288),
    L('ailmentDays', 1, 174, 252, 60),
    ...dateParts('firstConsultDate', 1, 198, 288),
    L('pastHistory', 1, 221, 324, 216),
    L('diagnosis', 1, 244, 252, 288),
    L('icd10', 1, 267, 252, 288),
    paren('medical', 314), paren('surgical', 325), paren('intensive', 337), paren('investigation', 348), paren('nonAllopathic', 360),
    L('investigationDetails', 1, 383, 353, 187),
    L('drugRoute', 1, 406, 303, 237, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 429, 252, 288),
    L('icd10Pcs', 1, 452, 252, 288),
    L('otherTreatment', 1, 476, 252, 288),
    L('injuryCause', 1, 499, 252, 288),
    ...yesNo('isRta', 1, 531.0, 404.3, 474.8),
    ...dateParts('injuryDate', 1, 569, 252),
    ...yesNo('reportedToPolice', 1, 577.5, 404.3, 474.8),
    L('firNo', 1, 615, 252, 288),
    ...yesNo('substanceAbuse', 1, 626.3, 404.3, 474.8),
    ...yesNo('substanceTest', 1, 663.0, 404.3, 474.8),
    { k: 'matG', p: 1, cells: { x: 264.8, top: 682.5, h: 14, pitch: 17, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 338.3, top: 682.5, h: 14, pitch: 17, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 404.3, top: 682.5, h: 14, pitch: 17, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 474.8, top: 682.5, h: 14, pitch: 17, n: 1 } },
    ...dateParts('expectedDelivery', 1, 719, 324),

    // ── Page 3: admission, chronic illness, cost estimate ──
    ...dateParts('admitDate', 2, 83, 396),
    { k: 'admitTime', p: 2, x: 402, y: 103.5, w: 18, fmt: 'hh' },
    { k: 'admitTime', p: 2, x: 441, y: 103.5, w: 18, fmt: 'min' },
    { k: 'admissionType', p: 2, box: box(444.8, 117.5), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(504.8, 117.5), eq: 'planned' },
    ...CHRONIC.map(([k, y, x]) => L(k, 2, y, x, 540 - x, { fmt: 'my' })),
    L('chronicOther', 2, 385, 324, 216),
    L('expectedStayDays', 2, 408, 432, 80),
    L('icuDays', 2, 431, 432, 80),
    L('roomType', 2, 454, 252, 288),
    ...COSTS.map(([k, y, x]) => L(k, 2, y, x, Math.max(540 - x, 110), { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    L('doctorName', 3, 108, 252, 288),
    L('doctorQualification', 3, 134, 252, 288),
    L('doctorRegNo', 3, 160, 288, 252),

    // ── Page 5: patient declaration ──
    L('patientName', 4, 382, 252, 288),
    L('patientMobile', 4, 405, 216, 110),
    L('email', 4, 405, 441, 100, { upper: false }),
  ],
};
