// Universal Sompo General Insurance — Part C, 3 pages (A4). Boxes and rules
// are drawn as line segments, so positions were measured from the raster
// (200 dpi) and the label text. Text areas are ruled boxes; dates are 10-cell
// rows with the slashes in their own cells (printed as DD/MM/YYYY), time is
// a 5-cell HH:MM row. The supplied copy carries someone's leftover fill-in
// fields (the renderer strips them). Insurer name is pre-printed.
// No form-specific fields.
const row = (x, top, n, pitch = 11.9, h = 13) => ({ x, top, h, pitch, n });
const box = (x, top, w = 14, h = 13) => [x, top, w, h];
const yesNo = (k, p, top, yesX, noX, w) => [
  { k, p, box: box(yesX, top, w), eq: 'yes' },
  { k, p, box: box(noX, top, w), eq: 'no' },
];
// Text inside a ruled box whose top / bottom rules are at `top` / `bottom`.
const inBox = (k, p, x, top, bottom, w, extra = {}) => {
  const lines = bottom - top > 19 ? 2 : 1;
  return { k, p, x: x + 3, y: lines > 1 ? top + 9 : bottom - 3, w: w - 6, lines, lh: 10, size: 8, ...extra };
};

const CHRONIC_TOPS = [105.8, 121.0, 138.2, 158.8, 177.1, 195.5, 213.8, 232.2, 251.6];
const COST_BOTTOMS = [170.1, 190.6, 207.5, 225.2, 245.3, 263.0, 284.6, 301.9, 318.8];

module.exports = {
  id: 'universal_sompo',
  label: 'Universal Sompo General Insurance',
  kind: 'insurer',
  match: /sompo/i,
  file: 'library/universal-sompo.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    inBox('hospitalName', 0, 113, 141.5, 154.6, 465),
    inBox('hospitalAddress', 0, 113, 164.3, 187.2, 465),
    { k: 'rohiniId', p: 0, cells: row(113.2, 196.6, 13, 11.99, 17.3) },
    inBox('hospitalEmail', 0, 351, 196.7, 214.2, 227, { upper: false }),
    // ── Page 1: insured / patient ──
    inBox('patientName', 0, 113, 245.7, 261.5, 465),
    { k: 'gender', p: 0, box: box(110.5, 268.9, 16.7, 15), eq: 'male' },
    { k: 'gender', p: 0, box: box(145.4, 268.9, 16.7, 15), eq: 'female' },
    { k: 'gender', p: 0, box: box(183.8, 273.2, 11.5, 11.9), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(292.5, 273.2, 2, 11.7, 11.9), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(351.2, 273.2, 2, 11.7, 11.9), align: 'right' },
    { k: 'dob', p: 0, cells: row(458.6, 273.2, 10, 11.76, 11.9), fmt: 'dmy' },
    inBox('patientMobile', 0, 113, 292.1, 307.1, 145),
    inBox('relativeContact', 0, 446.4, 292.1, 307.1, 131),
    { k: 'insuredCardId', p: 0, cells: row(113.2, 315.4, 15, 11.93, 14) },
    inBox('policyAndCorporate', 0, 113, 337.5, 350.8, 240),
    inBox('employeeId', 0, 446.4, 337.5, 350.8, 131),
    ...yesNo('hasOtherInsurance', 0, 358.6, 244.6, 280.1, 13.5),
    inBox('otherInsurer', 0, 399.6, 359.5, 371.0, 178),
    inBox('otherInsuranceDetails', 0, 113, 376.7, 397.4, 465),
    ...yesNo('hasFamilyPhysician', 0, 401.8, 136.6, 172.0, 15.7),
    inBox('familyPhysicianName', 0, 304.2, 401.9, 419.8, 132),
    inBox('familyPhysicianContact', 0, 506.2, 401.9, 419.8, 72),
    inBox('patientAddress', 0, 148, 427.0, 451.6, 288),
    inBox('occupation', 0, 506.2, 427.0, 451.6, 72),
    // ── Page 1: treating doctor ──
    inBox('doctorName', 0, 113, 479.7, 493.9, 193),
    inBox('doctorContact', 0, 399.6, 479.7, 493.9, 178),
    inBox('complaints', 0, 113, 503.5, 529.0, 193),
    inBox('clinicalFindings', 0, 399.6, 503.5, 529.0, 178),
    { k: 'ailmentDays', p: 0, x: 116, y: 551, w: 20 },
    { k: 'firstConsultDate', p: 0, cells: row(207.0, 541.1, 8, 12.21), fmt: 'dmyDigits' },
    inBox('pastHistory', 0, 399.6, 542.0, 565.2, 178),
    inBox('diagnosis', 0, 113, 574.4, 596.3, 193),
    inBox('icd10', 0, 399.6, 574.4, 596.3, 178),
    { k: 'lineOfTreatment', p: 0, box: box(110.5, 598.3, 13.7, 14), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(191.9, 600.5, 16.6, 13), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(280.3, 601.6, 12.2, 10.8), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(351.2, 601.6, 11.7, 10.8), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(411.5, 601.6, 11.7, 10.8), has: 'nonAllopathic' },
    inBox('investigationDetails', 0, 113, 627.7, 654.7, 193),
    inBox('drugRoute', 0, 399.6, 627.7, 654.7, 178, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    inBox('surgeryName', 0, 113, 661.5, 692.5, 193),
    inBox('icd10Pcs', 0, 399.6, 661.5, 692.5, 178),
    inBox('otherTreatment', 0, 113, 700.7, 729.5, 193),
    inBox('injuryCause', 0, 399.6, 700.7, 729.5, 178),
    // ── Page 1: accident / maternity ──
    ...yesNo('isRta', 0, 743.0, 136.6, 172.0, 15.7),
    { k: 'injuryDate', p: 0, cells: row(257.0, 743.0, 8, 11.8, 10.8), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 0, 743.0, 446.6, 471.4, 12.1),
    { k: 'firNo', p: 0, x: 547, y: 751, w: 30, size: 7 },
    ...yesNo('substanceAbuse', 0, 763.6, 257.0, 292.5, 15.7),
    ...yesNo('substanceTest', 0, 763.6, 446.6, 471.4, 12.1),
    { k: 'matG', p: 0, cells: row(113.2, 780.8, 1, 16.7, 10.8) },
    { k: 'matP', p: 0, cells: row(148.4, 780.8, 1, 16.7, 10.8) },
    { k: 'matL', p: 0, cells: row(183.5, 780.8, 1, 16.7, 10.8) },
    { k: 'matA', p: 0, cells: row(218.7, 780.8, 1, 16.7, 10.8) },
    { k: 'expectedDelivery', p: 0, cells: row(411.5, 780.8, 10, 11.82, 10.8), fmt: 'dmy' },

    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: row(99.5, 84.2, 10, 11.94, 15.1), fmt: 'dmy' },
    { k: 'admitTime', p: 1, cells: row(257.0, 84.2, 5, 11.79, 15.1) },
    { k: 'admissionType', p: 1, box: box(241.6, 102.6, 16.9, 15.1), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(290.9, 102.6, 14.6, 15.1), eq: 'planned' },
    { k: 'expectedStayDays', p: 1, x: 162, y: 131, w: 20 },
    { k: 'icuDays', p: 1, x: 295, y: 131, w: 20 },
    inBox('roomType', 1, 245.2, 139.1, 151.9, 84),
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, x: 248, y: COST_BOTTOMS[i] - 2.5, w: 78, size: 8, fmt: 'money' })),
    // ── Page 2: chronic illness (tick + MM / YY) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(375.7, CHRONIC_TOPS[i], 11.5, 11.5), present: true },
      { k, p: 1, cells: [row(517.9, CHRONIC_TOPS[i], 2, 11.66, 11), row(552.6, CHRONIC_TOPS[i], 2, 11.66, 11)], fmt: 'mmyy' },
    ]),
    { k: 'chronicOther', p: 1, box: box(375.7, 272.2, 11.5, 11.5), present: true },
    inBox('chronicOther', 1, 387, 290.0, 318.8, 191),
    // ── Page 2: doctor + patient declaration ──
    inBox('doctorName', 1, 124.9, 347.9, 362.0, 122),
    inBox('doctorQualification', 1, 387, 347.9, 362.0, 191),
    inBox('doctorRegNo', 1, 124.9, 374.4, 392.9, 122),
    { k: 'patientName', p: 1, x: 140, y: 705, w: 430, size: 8.5 },
    { k: 'patientMobile', p: 1, x: 140, y: 728.5, w: 105, size: 8.5 },
    { k: 'email', p: 1, x: 331, y: 728.5, w: 240, size: 8.5, upper: false },
  ],
};
