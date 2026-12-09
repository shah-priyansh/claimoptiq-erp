// Niva Bupa (formerly Max Bupa) — Part-C, 5 pages (A4). Dotted character
// boxes, 13.75pt pitch, each box drawn as separate dashed segments. Positions
// come from those vector segments (rows whose detected height is ~9.2 are
// shifted 2.4pt low by the dash pattern, corrected here) and were checked on a
// coordinate grid. Dates are pairs of boxes with gaps: DD MM YY YY.
// Insurer name and helpline are pre-printed. Pages 4-5 (annexure / consent
// letter) are left blank.
const P = 13.75;
const row = (x, top, n, pitch = P, h = 13.75) => ({ x, top, h, pitch, n });
const box = (x, top, s = 13.75) => [x, top, s, s];
// 8-box date: four 2-box pairs. `x` = first box, `gaps` = offsets of pairs 2-4.
const date8 = (x, top, gaps = [29.9, 59.9, 88.4], pitch = 13.5) =>
  [row(x, top, 2, pitch), ...gaps.map((g) => row(x + g, top, 2, pitch))];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];

const COST_TOPS = [381.1, 419.6, 447.7, 469.7, 503.4, 534.0, 566.5, 591.0, 620.2];
const CHRONIC_TOPS = [399.4, 417.4, 435.4, 453.4, 471.4, 489.4, 507.4, 525.4, 543.4];

module.exports = {
  id: 'niva_bupa',
  label: 'Niva Bupa Health Insurance',
  kind: 'insurer',
  match: /bupa/i,
  file: 'library/niva-bupa.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    { k: 'hospitalName', p: 0, cells: row(132.4, 194.2, 32) },
    { k: 'hospitalAddress', p: 0, cells: row(132.4, 211.2, 32) },
    { k: 'rohiniId', p: 0, cells: row(132.4, 228.1, 32) },
    { k: 'hospitalEmail', p: 0, cells: row(132.4, 245.0, 32), upper: false },
    // ── Page 1: insured / patient ──
    { k: 'patientName', p: 0, cells: row(146.2, 284.5, 31) },
    { k: 'gender', p: 0, box: box(110.6, 301.2), eq: 'male' },
    { k: 'gender', p: 0, box: box(182.1, 301.2), eq: 'female' },
    { k: 'gender', p: 0, box: box(269.5, 301.2), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(398.9, 301.2, 2, 13.7), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(472.3, 301.2, 2, 13.7), align: 'right' },
    { k: 'dob', p: 0, cells: date8(113.2, 318.2), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(435.3, 318.2, 10) },
    { k: 'relativeContact', p: 0, cells: row(283.7, 335.2, 21) },
    { k: 'insuredCardId', p: 0, cells: row(173.7, 352.1, 29) },
    { k: 'patientAddress', p: 0, cells: [row(214.9, 369.1, 26), row(22.5, 387.1, 40)] },
    { k: 'occupation', p: 0, cells: row(201.2, 404.0, 27) },
    { k: 'policyAndCorporate', p: 0, cells: row(228.7, 421.0, 25) },
    { k: 'employeeId', p: 0, cells: row(132.4, 437.8, 13) },
    ...yesNo('hasOtherInsurance', 0, 454.7, 357.0, 409.5),
    { k: 'otherInsurer', p: 0, cells: row(132.4, 471.7, 32) },
    { k: 'otherInsuranceDetails', p: 0, cells: row(132.4, 488.6, 32) },
    ...yesNo('hasFamilyPhysician', 0, 505.4, 211.0, 263.5),
    { k: 'familyPhysicianName', p: 0, cells: row(214.9, 522.4, 26) },
    { k: 'familyPhysicianContact', p: 0, cells: row(159.6, 539.2, 13) },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(189.4, 589.5, 28, 13.67) },
    { k: 'doctorContact', p: 0, cells: row(189.4, 606.5, 10, 13.67) },
    { k: 'complaints', p: 0, cells: [row(298.7, 623.6, 20, 13.67), row(22.9, 640.5, 40, 13.73)] },
    { k: 'clinicalFindings', p: 0, cells: [row(175.7, 657.7, 29, 13.67), row(22.9, 674.6, 40, 13.73)] },
    { k: 'ailmentDays', p: 0, cells: row(202.9, 691.7, 3, 13.67), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: date8(456.5, 691.7, [29.6, 59.2, 88.0]), fmt: 'dmyDigits' },
    { k: 'pastHistory', p: 0, cells: row(244.1, 708.9, 24, 13.67) },
    { k: 'diagnosis', p: 0, cells: row(148.4, 725.9, 31, 13.67) },
    { k: 'icd10', p: 0, cells: row(121.0, 742.8, 15, 13.67) },
    { k: 'lineOfTreatment', p: 0, box: box(131.1, 768.0), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(227.0, 768.0), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(321.4, 768.0), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(393.5, 768.0), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(482.0, 768.0), has: 'nonAllopathic' },
    { k: 'investigationDetails', p: 0, cells: row(330.0, 793.2, 18, 13.45) },

    // ── Page 2: treatment / accident / maternity ──
    { k: 'drugRoute', p: 1, cells: row(190.7, 54.9, 28, 13.64), fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } },
    { k: 'surgeryName', p: 1, cells: row(190.7, 90.8, 28, 13.64) },
    { k: 'icd10Pcs', p: 1, cells: row(122.1, 108.8, 15, 13.67) },
    { k: 'otherTreatment', p: 1, cells: row(210.4, 127.0, 26, 13.92) },
    { k: 'injuryCause', p: 1, cells: row(146.4, 145.0, 31) },
    ...yesNo('isRta', 1, 163.0, 220.2, 278.3),
    { k: 'injuryDate', p: 1, cells: date8(457.0, 163.0, [29.6, 59.2, 88.0]), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 1, 181.2, 154.5, 209.8),
    { k: 'firNo', p: 1, cells: row(338.9, 181.2, 17) },
    ...yesNo('substanceAbuse', 1, 199.1, 428.9, 484.3),
    ...yesNo('substanceTest', 1, 217.2, 219.7, 275.0),
    { k: 'matG', p: 1, cells: row(153.1, 235.3, 1) },
    { k: 'matP', p: 1, cells: row(186.3, 235.3, 1) },
    { k: 'matL', p: 1, cells: row(219.4, 235.3, 1) },
    { k: 'matA', p: 1, cells: row(250.2, 235.3, 1) },
    { k: 'expectedDelivery', p: 1, cells: date8(453.6, 235.3, [29.6, 59.2, 88.0]), fmt: 'dmyDigits' },
    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: date8(135.4, 294.3, [30.8, 61.0, 91.5], 13.7), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: [row(135.4, 313.9, 2, 13.7), row(166.2, 313.9, 2, 13.7)], fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(77.2, 348.5), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(174.2, 348.5), eq: 'planned' },
    { k: 'expectedStayDays', p: 1, cells: row(489.9, 296.9, 6), align: 'right' },
    { k: 'icuDays', p: 1, cells: row(489.9, 326.9, 6), align: 'right' },
    { k: 'roomType', p: 1, cells: row(489.9, 349.5, 6) },
    // ── Page 2: chronic illness (tick + MM YYYY) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(22.5, CHRONIC_TOPS[i]), present: true },
      { k, p: 1, cells: [row(177.7, CHRONIC_TOPS[i], 2, 13.4, 13), row(207.0, CHRONIC_TOPS[i], 2, 13.5, 13), row(237.0, CHRONIC_TOPS[i], 2, 13.5, 13)], fmt: 'myDigits' },
    ]),
    { k: 'chronicOther', p: 1, cells: [row(22.9, 600.8, 18), row(22.9, 620.2, 18)] },
    // ── Page 2: cost estimate (6 right-aligned boxes) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(489.9, COST_TOPS[i], 6), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: doctor declaration (name box carries grey SURNAME / FIRST / MIDDLE guides) ──
    { k: 'doctorName', p: 1, x: 186, y: 717.3, w: 384, clear: [183, 708.5, 389, 11.2] },
    { k: 'doctorQualification', p: 1, cells: row(110.0, 727.2, 9, 13.2, 13) },
    { k: 'doctorRegNo', p: 1, cells: row(440.6, 727.2, 10, 13.2, 13) },

    // ── Page 3: patient declaration ──
    { k: 'patientName', p: 2, cells: row(169.6, 291.5, 29, 13.89) },
    { k: 'patientMobile', p: 2, cells: row(169.6, 310.0, 10, 13.89) },
    { k: 'email', p: 2, cells: row(169.6, 328.6, 29, 13.89), upper: false },
  ],
};
