// Ericson Insurance TPA — standard IRDAI Part-C (Revised), 6 pages. A scan
// with an OCR text layer: labels come from the OCR text, the underlines and
// boxes were measured from the raster (150 dpi). Pages differ slightly in
// size and the scan is a little skewed, so rows are placed individually.
// Text sits 2pt above each detected underline. No form-specific fields.
const L = (k, p, lineY, x, w, extra = {}) => ({ k, p, x, y: lineY - 2, w, ...extra });
const box = (x, top, w = 19.7, h = 12.5) => [x, top, w, h];
const yesNo = (k, p, top, yesX, noX, w) => [
  { k, p, box: box(yesX, top, w), eq: 'yes' },
  { k, p, box: box(noX, top, w), eq: 'no' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [295, y - 9, 9, 9], has });

const CHRONIC = [
  ['chronicDiabetes', 232.3, 386], ['chronicHeart', 244.8, 404], ['chronicHypertension', 259.0, 386],
  ['chronicHyperlipidemia', 271.2, 409], ['chronicOsteoarthritis', 280.1, 382], ['chronicAsthma', 289.7, 380],
  ['chronicCancer', 300.7, 386], ['chronicAlcohol', 312.5, 404], ['chronicHiv', 323.3, 385],
];
const COSTS = [
  ['costRoom', 425.3, 394], ['costInvestigation', 447.4, 402], ['costIcu', 470.2, 394], ['costOt', 494.2, 391],
  ['costProfessional', 513.8, 394], ['costMedicines', 538.6, 401], ['costOther', 562.1, 440],
  ['costPackage', 583.9, 393], ['costTotal', 602.9, 392],
];

module.exports = {
  id: 'ericson',
  label: 'Ericson TPA',
  kind: 'tpa',
  match: /ericson/i,
  file: 'library/ericson.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / hospital ──
    L('payerName', 0, 205.0, 255, 290),
    L('payerPhone', 0, 222.7, 252, 290),
    L('hospitalName', 0, 271.4, 251, 290),
    L('hospitalAddress', 0, 296.6, 255, 290, { size: 7.5 }),
    L('rohiniId', 0, 306.7, 255, 290, { size: 7.5 }),
    L('hospitalEmail', 0, 317.8, 255, 290, { size: 7.5, upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 367.2, 270, 275),
    { k: 'gender', p: 0, box: box(275.0, 377.8), eq: 'male' },
    { k: 'gender', p: 0, box: box(335.0, 380.2), eq: 'female' },
    { k: 'gender', p: 0, box: box(414.7, 380.2, 18.5), eq: 'third' },
    L('ageYears', 0, 412.8, 302, 70, { fmt: 'age', clear: [298, 402, 76, 12] }),
    L('dob', 0, 436.0, 306, 70, { fmt: 'dmy', clear: [302, 426, 78, 12] }),
    L('patientMobile', 0, 454.6, 251, 290),
    L('relativeContact', 0, 482.6, 280, 210),
    L('insuredCardId', 0, 501.8, 253, 260),
    L('policyAndCorporate', 0, 525.1, 255, 288),
    L('employeeId', 0, 545.5, 256, 270),
    ...yesNo('hasOtherInsurance', 0, 559.0, 355.2, 445.4),
    L('otherInsurer', 0, 594.2, 233, 292),
    L('otherInsuranceDetails', 0, 608.9, 257, 268),
    ...yesNo('hasFamilyPhysician', 0, 618.5, 314.4, 422.4),
    L('familyPhysicianName', 0, 650.0, 312, 230),
    L('familyPhysicianContact', 0, 677.0, 283, 255),
    L('patientAddress', 0, 699.4, 260, 285),
    L('occupation', 0, 719.5, 236, 305),

    // ── Page 2: treating doctor ──
    L('doctorName', 1, 141.4, 236, 290),
    L('doctorContact', 1, 163.0, 236, 290),
    L('complaints', 1, 183.4, 294, 178),
    L('clinicalFindings', 1, 204.7, 236, 290),
    L('ailmentDays', 1, 229.0, 349, 45),
    L('firstConsultDate', 1, 250.6, 355, 64, { fmt: 'dmy', clear: [352, 242, 70, 11] }),
    L('pastHistory', 1, 262.6, 270, 260),
    L('diagnosis', 1, 283.4, 236, 290),
    L('icd10', 1, 310.3, 236, 290),
    paren('medical', 354), paren('surgical', 365), paren('intensive', 376), paren('investigation', 388), paren('nonAllopathic', 399),
    L('investigationDetails', 1, 420.0, 327, 155),
    L('drugRoute', 1, 443.0, 249, 280, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 466.8, 239, 290),
    L('icd10Pcs', 1, 489.1, 252, 277),
    L('otherTreatment', 1, 511.0, 237, 290),
    L('injuryCause', 1, 534.5, 237, 290),
    ...yesNo('isRta', 1, 567.4, 409.4, 460.3, 20),
    { k: 'injuryDate', p: 1, x: 405, y: 588.5, w: 70, fmt: 'dmy', size: 8, clear: [399, 579, 76, 12] },
    ...yesNo('reportedToPolice', 1, 589.9, 413.8, 463.2),
    { k: 'firNo', p: 1, x: 180, y: 612.5, w: 150 },
    ...yesNo('substanceAbuse', 1, 612.5, 413.3, 459.8, 15),
    ...yesNo('substanceTest', 1, 624.5, 413.3, 459.8, 15),
    { k: 'matG', p: 1, cells: { x: 347.5, top: 644.6, h: 12.5, pitch: 19, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 398.9, top: 644.6, h: 12.5, pitch: 19, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 446.4, top: 644.6, h: 12.5, pitch: 19, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 482.9, top: 644.6, h: 12.5, pitch: 19, n: 1 } },
    L('expectedDelivery', 1, 677.5, 395, 64, { fmt: 'dmy', clear: [390, 669, 72, 11] }),

    // ── Page 3: admission, chronic illness, cost estimate ──
    L('admitDate', 2, 143.3, 392, 70, { fmt: 'dmy', clear: [388, 133, 78, 11] }),
    L('admitTime', 2, 163.0, 395, 40, { clear: [386, 154, 58, 11] }),
    { k: 'admissionType', p: 2, box: box(440.2, 176.2), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(500.2, 176.2), eq: 'planned' },
    ...CHRONIC.map(([k, y, x]) => L(k, 2, y, x + 2, 110, { fmt: 'my', size: 7.5 })),
    L('chronicOther', 2, 334.3, 381, 118, { size: 7.5 }),
    L('expectedStayDays', 2, 355.2, 392, 65),
    L('icuDays', 2, 378.2, 397, 60),
    { k: 'roomType', p: 2, x: 150, y: 399, w: 220 },
    ...COSTS.map(([k, y, x]) => L(k, 2, y, x + 2, 110, { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    L('doctorName', 3, 182.4, 235, 290),
    L('doctorQualification', 3, 195.4, 235, 290, { size: 8 }),
    L('doctorRegNo', 3, 206.4, 254, 272, { size: 8 }),

    // ── Page 5: patient declaration ──
    L('patientName', 4, 434.4, 218, 222),
    { k: 'patientMobile', p: 4, x: 130, y: 456, w: 200 },
    { k: 'email', p: 4, x: 425, y: 455, w: 120, upper: false },
  ],
};
