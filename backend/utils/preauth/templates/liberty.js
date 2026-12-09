// Liberty General Insurance — Part C (Revised), 3 pages (A4). Almost every
// answer is a comb row of 11.87pt character cells (one letter per cell);
// small grey "d d / m m / y y" hints inside date cells are whited out with
// the cells. Choice answers are small 5.4pt box glyphs (found in the raster).
// No form-specific fields.
const R = (x, top, n) => ({ x, top, h: 11.8, pitch: 11.87, n });
const tick = (k, p, x, top, extra) => ({ k, p, box: [x - 1, top - 1, 7.5, 7.5], ...extra });
const yesNo = (k, p, top, yesX, noX) => [tick(k, p, yesX, top, { eq: 'yes' }), tick(k, p, noX, top, { eq: 'no' })];
const ddmmyy = (xs, top) => xs.map((x) => R(x, top, 2));

const CHRONIC = ['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
  'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'];
const CHRONIC_BOX_TOPS = [654.8, 666.7, 678.2, 690.1, 702.0, 713.9, 725.4, 737.3, 749.2];
const COSTS = [['costRoom', 676.6], ['costInvestigation', 691.4], ['costIcu', 706.3], ['costOt', 721.1],
  ['costProfessional', 735.9], ['costMedicines', 758.3], ['costPackage', 780.2], ['costTotal', 795.0]];

module.exports = {
  id: 'liberty',
  label: 'Liberty General Insurance',
  kind: 'insurer',
  match: /liberty/i,
  file: 'library/liberty.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / hospital ──
    { k: 'payerName', p: 0, cells: R(189.3, 119.3, 32) },
    { k: 'payerPhone', p: 0, cells: R(189.3, 131.1, 32) },
    { k: 'hospitalName', p: 0, cells: R(189.3, 154.6, 32) },
    { k: 'hospitalAddress', p: 0, cells: [R(189.3, 166.4, 32), R(189.3, 178.3, 32)] },
    { k: 'rohiniId', p: 0, cells: R(189.3, 190.1, 32) },
    { k: 'hospitalEmail', p: 0, cells: R(189.3, 201.9, 32), upper: false },
    // ── Page 1: insured / patient ──
    { k: 'patientName', p: 0, cells: R(142.0, 235.9, 36) },
    tick('gender', 0, 158.0, 250.9, { eq: 'male' }),
    tick('gender', 0, 194.4, 250.9, { eq: 'female' }),
    tick('gender', 0, 248.4, 250.9, { eq: 'third' }),
    { k: 'ageYears', p: 0, cells: R(308.2, 247.7, 2), align: 'right' },
    { k: 'ageMonths', p: 0, cells: R(355.6, 247.7, 2), align: 'right' },
    { k: 'patientMobile', p: 0, cells: R(450.6, 247.7, 10) },
    { k: 'relativeContact', p: 0, cells: R(189.5, 259.6, 10) },
    { k: 'insuredCardId', p: 0, cells: R(142.0, 271.3, 17) },
    { k: 'policyNo', p: 0, cells: R(450.6, 271.3, 10) },
    { k: 'employeeId', p: 0, cells: R(142.0, 283.1, 11) },
    ...yesNo('hasOtherInsurance', 0, 286.2, 513.4, 548.6),
    { k: 'otherInsurer', p: 0, cells: R(142.0, 294.9, 21) },
    { k: 'otherInsuranceDetails', p: 0, cells: R(142.0, 306.7, 21) },
    ...yesNo('hasFamilyPhysician', 0, 323.3, 190.8, 226.4),
    { k: 'familyPhysicianName', p: 0, cells: R(176.4, 331.2, 19) },
    { k: 'familyPhysicianContact', p: 0, cells: R(176.4, 342.9, 19) },
    { k: 'patientAddress', p: 0, cells: R(176.4, 354.5, 19) },
    { k: 'occupation', p: 0, cells: R(176.4, 366.2, 19) },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: R(165.6, 408.5, 16) },
    { k: 'doctorContact', p: 0, cells: R(450.4, 408.5, 10) },
    { k: 'complaints', p: 0, cells: [R(165.6, 420.3, 16), R(165.6, 432.1, 19), R(165.6, 443.9, 19)] },
    { k: 'clinicalFindings', p: 0, cells: [R(462.3, 420.3, 9), R(403.0, 432.1, 14), R(403.0, 443.9, 14)] },
    { k: 'ailmentDays', p: 0, cells: R(165.6, 455.7, 3), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: ddmmyy([319.9, 343.6, 367.3], 455.7), fmt: 'dmyShortDigits' },
    { k: 'pastHistory', p: 0, cells: [R(474.2, 455.7, 8), R(474.2, 467.5, 8)] },
    { k: 'diagnosis', p: 0, cells: [R(165.6, 467.5, 19), R(165.6, 479.3, 19)] },
    { k: 'icd10', p: 0, cells: R(450.4, 479.3, 10) },
    tick('lineOfTreatment', 0, 165.2, 494.3, { has: 'medical' }),
    tick('lineOfTreatment', 0, 249.8, 494.3, { has: 'surgical' }),
    tick('lineOfTreatment', 0, 335.2, 494.3, { has: 'intensive' }),
    tick('lineOfTreatment', 0, 394.2, 494.3, { has: 'investigation' }),
    tick('lineOfTreatment', 0, 453.6, 494.3, { has: 'nonAllopathic' }),
    { k: 'investigationDetails', p: 0, cells: [R(165.6, 502.9, 19), R(165.6, 514.7, 19)] },
    { k: 'drugRoute', p: 0, cells: R(450.4, 514.7, 10), fmt: 'label', labels: { iv: 'IV', oral: 'ORAL', other: 'OTHER' } },
    { k: 'surgeryName', p: 0, cells: [R(165.6, 526.5, 19), R(165.6, 538.3, 19)] },
    { k: 'icd10Pcs', p: 0, cells: R(450.4, 538.3, 10) },
    { k: 'otherTreatment', p: 0, cells: [R(165.6, 550.1, 19), R(165.6, 561.9, 19)] },
    { k: 'injuryCause', p: 0, cells: [R(450.4, 550.1, 10), R(450.4, 561.9, 10)] },
    // ── Page 1: accident / maternity ──
    ...yesNo('isRta', 0, 577.1, 168.1, 191.9),
    { k: 'injuryDate', p: 0, cells: ddmmyy([272.4, 308.0, 343.6], 573.7), fmt: 'dmyShortDigits' },
    ...yesNo('reportedToPolice', 0, 578.2, 442.1, 465.8),
    { k: 'firNo', p: 0, cells: R(521.7, 573.7, 4) },
    ...yesNo('substanceAbuse', 0, 591.1, 289.4, 313.2),
    ...yesNo('substanceTest', 0, 591.1, 454.3, 478.1),
    { k: 'matG', p: 0, cells: R(141.8, 603.6, 1) },
    { k: 'matP', p: 0, cells: R(165.6, 603.6, 1) },
    { k: 'matL', p: 0, cells: R(189.3, 603.6, 1) },
    { k: 'matA', p: 0, cells: R(213.0, 603.6, 1) },
    { k: 'expectedDelivery', p: 0, cells: ddmmyy([250.5, 286.1, 321.7], 603.2), fmt: 'dmyShortDigits' },
    // ── Page 1: admission, chronic illness, cost estimate ──
    { k: 'admitDate', p: 0, cells: ddmmyy([129.3, 164.9, 200.5], 636.7), fmt: 'dmyShortDigits' },
    { k: 'admitTime', p: 0, cells: R(326.9, 636.7, 4), fmt: 'hhmm' },
    tick('admissionType', 0, 241.6, 651.2, { eq: 'emergency' }),
    tick('admissionType', 0, 295.2, 651.2, { eq: 'planned' }),
    { k: 'expectedStayDays', p: 0, cells: R(190.1, 661.8, 6) },
    { k: 'roomType', p: 0, cells: R(315.8, 661.8, 5) },
    ...CHRONIC.flatMap((k, i) => [
      tick(k, 0, 390.2, CHRONIC_BOX_TOPS[i], { present: true }),
      { k, p: 0, cells: [R(497.3, 651.5 + i * 11.8, 2), R(544.8, 651.5 + i * 11.8, 2)], fmt: 'mmyy' },
    ]),
    { k: 'chronicOther', p: 0, cells: [R(402.3, 783.2, 14), R(402.3, 795.0, 14)] },
    ...COSTS.map(([k, top]) => ({ k, p: 0, cells: R(292.0, top, 7), fmt: 'moneyDigits', align: 'right' })),

    // ── Page 2: doctor declaration ──
    { k: 'doctorName', p: 1, cells: R(177.6, 132.2, 33) },
    { k: 'doctorQualification', p: 1, cells: R(177.6, 144.0, 12) },
    { k: 'doctorRegNo', p: 1, cells: R(462.5, 144.0, 9) },

    // ── Page 3: patient declaration ──
    { k: 'patientName', p: 2, x: 134, y: 304, w: 430 },
    { k: 'patientMobile', p: 2, x: 134, y: 321, w: 135 },
    { k: 'email', p: 2, x: 363, y: 321, w: 205, upper: false },
  ],
};
