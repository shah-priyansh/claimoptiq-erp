// Volo Health Insurance TPA (formerly East West Assist) — standard Part-C
// (Revised), 6 pages (A4). A 150 dpi scan with no text layer, so positions
// were measured from the raster against a calibration grid; the hand-drawn
// rules drift a little, so values sit on each label's text bottom rather
// than on the rule. Printed "DD/MM/YYYY" / "( HH : MM )" hints where the
// value goes are whited out first. No form-specific fields.
const T = (k, p, y, x, w, extra = {}) => ({ k, p, x, y, w, ...extra });
const box = (x, top, w = 18.5, h = 13) => [x, top, w, h];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [293, y - 9, 16, 10], has });

const CHRONIC = ['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
  'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'];
const CHRONIC_Y = [226.6, 237.6, 248.2, 261.6, 270.7, 281.8, 293.3, 304.3, 314.9];
const COSTS = [['costRoom', 417, 394], ['costInvestigation', 438.5, 394], ['costIcu', 460.5, 394], ['costOt', 484, 390],
  ['costProfessional', 504, 393], ['costMedicines', 528, 401], ['costOther', 551.5, 393], ['costPackage', 572.5, 393],
  ['costTotal', 592, 392]];

module.exports = {
  id: 'volo',
  label: 'Volo Health TPA',
  kind: 'tpa',
  match: /\bvolo\b|east\s*west\s*assist/i,
  file: 'library/volo.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / hospital ──
    T('payerName', 0, 200, 255, 288),
    T('payerPhone', 0, 217.5, 255, 285),
    T('hospitalName', 0, 265.5, 253, 287),
    T('hospitalAddress', 0, 290.5, 256, 288, { size: 7.5 }),
    T('rohiniId', 0, 300.5, 256, 288, { size: 7.5 }),
    T('hospitalEmail', 0, 311, 256, 288, { size: 7.5, upper: false }),
    // ── Page 1: insured / patient ──
    T('patientName', 0, 360, 255, 286),
    { k: 'gender', p: 0, box: box(275.7, 373), eq: 'male' },
    { k: 'gender', p: 0, box: box(334.6, 373), eq: 'female' },
    { k: 'gender', p: 0, box: box(413, 373), eq: 'third' },
    T('ageYears', 0, 405.5, 378, 120, { fmt: 'age' }),
    T('dob', 0, 428, 306, 66, { fmt: 'dmy', clear: [302, 418, 76, 13] }),
    T('patientMobile', 0, 446, 255, 285),
    T('relativeContact', 0, 473.5, 258, 285),
    T('insuredCardId', 0, 493, 255, 286),
    T('policyAndCorporate', 0, 515.5, 254, 286),
    T('employeeId', 0, 535.5, 258, 286),
    ...yesNo('hasOtherInsurance', 0, 551, 354, 443),
    T('otherInsurer', 0, 584, 235, 287),
    T('otherInsuranceDetails', 0, 598, 235, 287),
    ...yesNo('hasFamilyPhysician', 0, 607.6, 314, 421.7),
    T('familyPhysicianName', 0, 639, 255, 287),
    T('familyPhysicianContact', 0, 665, 258, 287),
    T('patientAddress', 0, 687, 258, 273, { size: 7.5 }),
    T('occupation', 0, 707, 235, 265),

    // ── Page 2: treating doctor ──
    T('doctorName', 1, 137.5, 235, 288),
    T('doctorContact', 1, 159, 235, 288),
    T('complaints', 1, 179.5, 291, 178, { size: 7.5 }),
    T('clinicalFindings', 1, 200.5, 235, 288),
    T('ailmentDays', 1, 224.5, 346, 44),
    T('firstConsultDate', 1, 247, 352, 62, { fmt: 'dmy', clear: [348, 237, 70, 13] }),
    T('pastHistory', 1, 257.5, 268, 168, { size: 7.5 }),
    T('diagnosis', 1, 278, 235, 288),
    T('icd10', 1, 304.5, 236, 287),
    paren('medical', 347), paren('surgical', 358.6), paren('intensive', 369.6), paren('investigation', 381.1), paren('nonAllopathic', 392.2),
    T('investigationDetails', 1, 413, 323, 154, { size: 7.5 }),
    T('drugRoute', 1, 435, 246, 206, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    T('surgeryName', 1, 458.5, 236, 290),
    T('icd10Pcs', 1, 481, 236, 288),
    T('otherTreatment', 1, 502.5, 236, 288),
    T('injuryCause', 1, 526, 236, 288),
    // ── Page 2: accident / maternity ──
    ...yesNo('isRta', 1, 560.2, 407, 457),
    T('injuryDate', 1, 580, 400, 66, { fmt: 'dmy', clear: [396, 572, 86, 9.5] }),
    ...yesNo('reportedToPolice', 1, 582.7, 410.4, 460),
    T('firNo', 1, 603, 240, 150),
    ...yesNo('substanceAbuse', 1, 603.6, 410.4, 457),
    ...yesNo('substanceTest', 1, 615.3, 410.4, 458),
    { k: 'matG', p: 1, cells: { x: 347.5, top: 640, h: 10.5, pitch: 15, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 397.5, top: 640, h: 10.5, pitch: 15, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 444.5, top: 640, h: 10.5, pitch: 15, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 480.5, top: 640, h: 10.5, pitch: 15, n: 1 } },
    T('expectedDelivery', 1, 668, 392, 62, { fmt: 'dmy', clear: [388, 658.5, 70, 12] }),

    // ── Page 3: admission, chronic illness, cost estimate ──
    T('admitDate', 2, 139, 392, 66, { fmt: 'dmy', clear: [384, 129, 80, 12] }),
    T('admitTime', 2, 160, 400, 30, { clear: [383, 150, 58, 12.5] }),
    { k: 'admissionType', p: 2, box: box(438.6, 172.8), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(497.5, 172.8), eq: 'planned' },
    ...CHRONIC.map((k, i) => T(k, 2, CHRONIC_Y[i], 400, 100, { fmt: 'my', size: 7 })),
    T('chronicOther', 2, 326.4, 386, 115, { size: 7 }),
    T('expectedStayDays', 2, 348.5, 392, 60),
    T('icuDays', 2, 371, 396, 60),
    T('roomType', 2, 392, 392, 150),
    ...COSTS.map(([k, y, x]) => T(k, 2, y, x + 2, 110, { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    T('doctorName', 3, 178.5, 235, 287, { size: 7.5 }),
    T('doctorQualification', 3, 191, 235, 287, { size: 7.5 }),
    T('doctorRegNo', 3, 202.5, 253, 268, { size: 7.5 }),

    // ── Page 5: patient declaration ──
    T('patientName', 4, 425, 220, 285),
    T('patientMobile', 4, 447, 150, 140),
    T('email', 4, 447, 440, 100, { upper: false, size: 7 }),
  ],
};
