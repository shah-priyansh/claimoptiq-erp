// Care Health Insurance (formerly Religare) — Pre-Authorisation Form, 3 pages
// (A4). Character boxes are 14.5pt squares at a 14.43pt pitch throughout.
// The supplied PDF has a broken xref table; library/care.pdf is a clean rewrite
// of it (pdftocairo), same page geometry. Unique layout bits: split First /
// Middle / Last name boxes, phone numbers as [5] - [10] boxes (STD code +
// number — the number goes in the 10), dates as DD / MM / YYYY box groups.
const PITCH = 14.43;
const row = (x, top, n) => ({ x, top, h: 14.5, pitch: PITCH, n });
const box = (x, top) => [x, top, 14.5, 14.5];
const date = (top, dd, mm, yyyy) => [row(dd, top, 2), row(mm, top, 2), row(yyyy, top, 4)];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];

const COST_TOPS = [358, 377, 395, 414, 432, 452, 471, 490, 509];
const CHRONIC_TOPS = [547, 565, 583, 601, 619, 637, 655, 673, 691];

module.exports = {
  id: 'care',
  label: 'Care Health Insurance',
  kind: 'insurer',
  match: /\bcare\s*health|religare/i,
  file: 'library/care.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / insurer / hospital ──
    { k: 'payerName', p: 0, cells: row(164.4, 182, 28) },
    { k: 'payerPhone', p: 0, cells: row(111.2, 200, 12) },
    { k: 'hospitalName', p: 0, cells: row(111.2, 219, 32) },
    { k: 'hospitalAddress', p: 0, cells: row(111.2, 237, 32) },
    { k: 'rohiniId', p: 0, cells: row(111.2, 256, 32) },
    { k: 'hospitalEmail', p: 0, cells: row(111.2, 275, 32), upper: false },
    // ── Page 1: insured / patient ──
    { k: 'patientFirst', p: 0, cells: row(114.9, 315, 11) },
    { k: 'patientMiddle', p: 0, cells: row(114.9 + 11 * PITCH, 315, 11) },
    { k: 'patientLast', p: 0, cells: row(114.9 + 22 * PITCH, 315, 9) },
    { k: 'gender', p: 0, box: box(78.8, 344), eq: 'male' },
    { k: 'gender', p: 0, box: box(120.6, 344), eq: 'female' },
    { k: 'gender', p: 0, box: box(162.4, 344), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(249.5, 344, 2), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(298.4, 344, 2), align: 'right' },
    { k: 'dob', p: 0, cells: date(344, 438.2, 475.0, 511.8), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(191.7, 363, 10) },
    { k: 'relativeContact', p: 0, cells: row(268.8, 382, 10) },
    { k: 'insuredCardId', p: 0, cells: row(133.5, 401, 30) },
    { k: 'policyAndCorporate', p: 0, cells: row(170.0, 420, 27) },
    { k: 'employeeId', p: 0, cells: row(88.8, 439, 33) },
    ...yesNo('hasOtherInsurance', 0, 458, 256.3, 313.2),
    { k: 'otherInsurer', p: 0, cells: row(114.8, 477, 31) },
    { k: 'otherInsuranceDetails', p: 0, x: 96, y: 506, w: 460 },
    ...yesNo('hasFamilyPhysician', 0, 514, 148.9, 205.8),
    { k: 'familyPhysicianName', p: 0, cells: row(144.6, 533, 28) },
    { k: 'familyPhysicianContact', p: 0, cells: row(212.2, 552, 10) },
    { k: 'patientAddress', p: 0, cells: row(180.4, 571, 27) },
    { k: 'occupation', p: 0, cells: row(151.4, 590, 29) },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(151.4, 631, 29) },
    { k: 'doctorContact', p: 0, cells: row(238.0, 650, 10) },
    { k: 'complaints', p: 0, x: 225, y: 681, w: 332 },
    { k: 'clinicalFindings', p: 0, x: 123, y: 699, w: 434 },
    { k: 'ailmentDays', p: 0, cells: row(155.0, 707, 3), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: date(725, 155.0, 191.8, 228.7), fmt: 'dmyDigits' },
    { k: 'pastHistory', p: 0, x: 182, y: 756, w: 375 },
    { k: 'diagnosis', p: 0, x: 113, y: 775, w: 444 },
    { k: 'icd10', p: 0, cells: row(105.5, 782, 12) },

    // ── Page 2: treatment / accident / maternity ──
    { k: 'lineOfTreatment', p: 1, box: box(137.7, 34), has: 'medical' },
    { k: 'lineOfTreatment', p: 1, box: box(257.7, 34), has: 'surgical' },
    { k: 'lineOfTreatment', p: 1, box: box(377.0, 34), has: 'intensive' },
    { k: 'lineOfTreatment', p: 1, box: box(470.5, 34), has: 'investigation' },
    { k: 'lineOfTreatment', p: 1, box: box(137.7, 54), has: 'nonAllopathic' },
    { k: 'investigationDetails', p: 1, x: 240, y: 83, w: 318 },
    { k: 'drugRoute', p: 1, x: 155, y: 102, w: 200, fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } },
    { k: 'surgeryName', p: 1, x: 137, y: 121, w: 420 },
    { k: 'icd10Pcs', p: 1, cells: row(120.0, 129, 12) },
    { k: 'otherTreatment', p: 1, x: 162, y: 159, w: 395 },
    { k: 'injuryCause', p: 1, x: 117, y: 178, w: 440 },
    ...yesNo('isRta', 1, 186, 146.9, 203.8),
    { k: 'injuryDate', p: 1, cells: date(186, 325.2, 362.0, 398.8), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 1, 204, 121.4, 178.3),
    { k: 'firNo', p: 1, cells: row(301.9, 204, 12) },
    ...yesNo('substanceAbuse', 1, 224, 289.9, 346.8),
    ...yesNo('substanceTest', 1, 243, 165.2, 222.1),
    { k: 'matG', p: 1, cells: row(112.7, 262, 1) },
    { k: 'matP', p: 1, cells: row(160.2, 262, 1) },
    { k: 'matL', p: 1, cells: row(205.9, 262, 1) },
    { k: 'matA', p: 1, cells: row(251.9, 262, 1) },
    { k: 'expectedDelivery', p: 1, cells: date(262, 378.2, 415.0, 451.8), fmt: 'dmyDigits' },
    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: date(300, 108.9, 145.8, 182.6), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: [row(416.8, 300, 2), row(453.7, 300, 2)], fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(224.9, 319), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(314.0, 319), eq: 'planned' },
    { k: 'expectedStayDays', p: 1, cells: row(170.4, 340, 3), align: 'right' },
    { k: 'icuDays', p: 1, cells: row(322.2, 340, 3), align: 'right' },
    { k: 'roomType', p: 1, x: 467, y: 351, w: 92 },
    // ── Page 2: cost estimate (7 right-aligned digit boxes) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(425.7, COST_TOPS[i], 7), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: chronic illness (tick + MM / YY boxes) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(21.4, CHRONIC_TOPS[i]), present: true },
      { k, p: 1, cells: [row(289.0, CHRONIC_TOPS[i], 2), row(326.0, CHRONIC_TOPS[i], 2)], fmt: 'mmyy' },
    ]),
    { k: 'chronicOther', p: 1, x: 151, y: 719, w: 405 },

    // ── Page 3: doctor + patient declaration ──
    { k: 'doctorName', p: 2, cells: row(139.2, 73, 30) },
    { k: 'doctorQualification', p: 2, cells: row(86.5, 92, 33) },
    { k: 'doctorRegNo', p: 2, cells: row(155.0, 111, 29) },
    { k: 'patientName', p: 2, cells: row(141.3, 374, 30) },
    { k: 'patientMobile', p: 2, cells: row(202.6, 394, 10) },
    { k: 'email', p: 2, x: 452, y: 404, w: 120, upper: false },
  ],
};
