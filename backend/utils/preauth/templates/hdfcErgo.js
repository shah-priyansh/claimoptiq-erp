// HDFC ERGO General Insurance — Part-C, 2 pages (612 x 1008, legal). Small
// 10.1pt character boxes at a 10.08pt pitch; clinical text goes in stacked
// 10pt-tall line boxes. Insurer name and customer-service number are
// pre-printed. Unique: split First / Middle / Last name boxes and a two-row
// address box. L&T General Insurance (merged into HDFC ERGO) uses this form.
const PITCH = 10.08;
const row = (x, top, n) => ({ x, top, h: 10.1, pitch: PITCH, n });
const box = (x, top) => [x, top, 10.1, 10.1];
const date = (top, dd, mm, yyyy) => [row(dd, top, 2), row(mm, top, 2), row(yyyy, top, 4)];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
// Stacked line boxes: first row's top + 7.6 is the baseline, 10.1pt apart.
const lines = (k, x, top, w, n, extra = {}) => ({ k, p: 0, x: x + 2.5, y: top + 7.6, w: w - 5, lines: n, lh: 10.1, size: 7.5, ...extra });

const COST_TOPS = [839, 852, 864, 878, 891, 903, 916, 929, 943];
const CHRONIC_TOPS = [806, 819, 831, 844, 857, 870, 883, 896, 909];

module.exports = {
  id: 'hdfc_ergo',
  label: 'HDFC ERGO General Insurance',
  kind: 'insurer',
  match: /hdfc|l\s*&\s*t\s*general/i,
  file: 'library/hdfc-ergo.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital (underline rows) ──
    { k: 'hospitalName', p: 0, x: 95, y: 166, w: 478 },
    { k: 'hospitalAddress', p: 0, x: 76, y: 178, w: 497 },
    { k: 'rohiniId', p: 0, x: 78, y: 190, w: 495 },
    { k: 'hospitalEmail', p: 0, x: 78, y: 202, w: 495, upper: false },
    // ── Page 1: insured / patient ──
    { k: 'patientFirst', p: 0, cells: row(131.8, 239, 15) },
    { k: 'patientMiddle', p: 0, cells: row(131.8 + 15 * PITCH, 239, 14) },
    { k: 'patientLast', p: 0, cells: row(131.8 + 29 * PITCH, 239, 15) },
    { k: 'gender', p: 0, box: box(131.8, 263), eq: 'male' },
    { k: 'gender', p: 0, box: box(161.8, 263), eq: 'female' },
    { k: 'gender', p: 0, box: box(197.9, 263), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(303.0, 263, 2), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(354.1, 263, 2), align: 'right' },
    { k: 'dob', p: 0, cells: date(263, 479.4, 507.5, 535.3), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(131.8, 281, 10) },
    { k: 'relativeContact', p: 0, cells: row(475.1, 281, 10) },
    { k: 'insuredCardId', p: 0, cells: row(131.8, 299, 16) },
    { k: 'policyAndCorporate', p: 0, cells: row(414.6, 299, 16) },
    { k: 'employeeId', p: 0, cells: row(131.8, 318, 9) },
    ...yesNo('hasOtherInsurance', 0, 335, 185.9, 228.5),
    { k: 'otherInsurer', p: 0, cells: row(131.8, 352, 27) },
    { k: 'otherInsuranceDetails', p: 0, cells: row(131.8, 370, 44) },
    ...yesNo('hasFamilyPhysician', 0, 387, 131.8, 165.8),
    { k: 'familyPhysicianName', p: 0, cells: row(313.2, 387, 26) },
    { k: 'familyPhysicianContact', p: 0, cells: row(131.8, 406, 10) },
    { k: 'patientAddress', p: 0, cells: [row(131.8, 423, 44), row(131.8, 435, 44)] },
    { k: 'occupation', p: 0, cells: row(131.8, 453, 44) },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(131.8, 500, 27) },
    { k: 'doctorContact', p: 0, cells: row(474.3, 500, 10) },
    lines('complaints', 131.8, 521.7, 170.6, 3),
    lines('clinicalFindings', 404.5, 521.7, 170.6, 3),
    { k: 'ailmentDays', p: 0, cells: row(131.8, 560, 3), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: date(560, 277.8, 305.9, 333.7), fmt: 'dmyDigits' },
    lines('pastHistory', 455.3, 561.1, 119.8, 2),
    lines('diagnosis', 131.9, 578.5, 165.7, 2),
    { k: 'icd10', p: 0, cells: row(414.6, 587, 16) },
    { k: 'lineOfTreatment', p: 0, box: box(131.8, 608), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(229.0, 608), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(330.6, 608), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(416.9, 608), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(492.4, 608), has: 'nonAllopathic' },
    lines('investigationDetails', 131.9, 627.3, 165.7, 2),
    lines('drugRoute', 410.0, 627.3, 165.7, 2, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    lines('surgeryName', 131.9, 655.4, 165.7, 2),
    { k: 'icd10Pcs', p: 0, cells: row(410.0, 657, 16) },
    lines('otherTreatment', 131.9, 683.4, 165.7, 2),
    lines('injuryCause', 410.0, 683.4, 165.7, 2),
    // ── Page 1: accident / maternity ──
    ...yesNo('isRta', 0, 710, 160.6, 190.3),
    { k: 'injuryDate', p: 0, cells: date(710, 267.7, 295.8, 323.7), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 0, 710, 432.5, 462.2),
    { k: 'firNo', p: 0, cells: row(524.9, 710, 5) },
    ...yesNo('substanceAbuse', 0, 730, 222.6, 252.3),
    ...yesNo('substanceTest', 0, 730, 378.8, 408.5),
    { k: 'matG', p: 0, cells: row(100.0, 744, 1) },
    { k: 'matP', p: 0, cells: row(129.6, 744, 1) },
    { k: 'matL', p: 0, cells: row(159.8, 744, 1) },
    { k: 'matA', p: 0, cells: row(189.5, 744, 1) },
    { k: 'expectedDelivery', p: 0, cells: date(757, 123.8, 151.9, 179.7), fmt: 'dmyDigits' },
    // ── Page 1: admission ──
    { k: 'admitDate', p: 0, cells: date(785, 93.7, 121.8, 149.6), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 0, cells: [row(286.1, 785, 2), row(313.4, 785, 2)], fmt: 'hhmm' },
    { k: 'admissionType', p: 0, box: box(227.2, 799), eq: 'emergency' },
    { k: 'admissionType', p: 0, box: box(286.1, 799), eq: 'planned' },
    { k: 'expectedStayDays', p: 0, cells: row(140.1, 812, 3), align: 'right' },
    { k: 'icuDays', p: 0, cells: row(78.5, 825, 3), align: 'right' },
    { k: 'roomType', p: 0, x: 289, y: 833.4, w: 76, size: 7.5 },
    // ── Page 1: cost estimate (8 right-aligned digit boxes) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 0, cells: row(286.1, COST_TOPS[i], 8), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 1: chronic illness (tick + MM / YY boxes) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 0, box: box(411.3, CHRONIC_TOPS[i]), present: true },
      { k, p: 0, cells: [row(527.2, CHRONIC_TOPS[i], 2), row(555.3, CHRONIC_TOPS[i], 2)], fmt: 'mmyy' },
    ]),
    lines('chronicOther', 424.5, 933.4, 151.2, 2),

    // ── Page 2: doctor + patient declaration ──
    { k: 'doctorName', p: 1, cells: row(131.8, 69, 44) },
    { k: 'doctorQualification', p: 1, cells: row(131.8, 85, 7) },
    { k: 'doctorRegNo', p: 1, cells: row(321.1, 85, 8) },
    { k: 'patientName', p: 1, x: 126, y: 317, w: 440 },
    { k: 'patientMobile', p: 1, x: 85, y: 344, w: 170 },
    { k: 'email', p: 1, x: 333, y: 344, w: 235, upper: false },
  ],
};
