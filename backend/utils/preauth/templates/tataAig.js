// TATA AIG General Insurance — Part-C, 3 pages (595 x 842). Character boxes
// (13.7pt tall, ~14.14pt pitch) for most identity fields, underline rows for
// clinical text. Unique: split First / Middle / Surname boxes, hospital phone
// extension, Member / UHID No., and age + ailment duration as YY MM DD.
const row = (x, top, n, pitch = 14.14) => ({ x, top, h: 13.7, pitch, n });
const box = (x, top) => [x, top, 14.7, 13.7];
const yesNo = (k, p, top, yesX = 332.6, noX = 375.3) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];

module.exports = {
  id: 'tata_aig',
  label: 'TATA AIG General Insurance',
  kind: 'insurer',
  match: /tata\s*-?\s*aig/i,
  file: 'tata-aig.pdf',
  extraFields: [
    { key: 'memberUhid', label: 'Member / UHID No.', type: 'text', hint: 'Defaults to Client ID' },
    { key: 'hospitalExtension', label: 'Hospital Phone Extension No.', type: 'text' },
  ],
  // Values derived for this form only (run after the common resolver).
  derive: (v) => ({ memberUhid: v.memberUhid || v.insuredCardId }),
  placements: [
    // ── Page 1: insurer / hospital ──
    { k: 'insurerName', p: 0, cells: [row(150.6, 154.6, 30, 14.13), row(122.3, 172.5, 32)] },
    { k: 'hospitalName', p: 0, cells: row(122.3, 190.4, 32) },
    { k: 'hospitalPhone', p: 0, cells: row(122.3, 208.7, 11, 14.25) },
    { k: 'hospitalExtension', p: 0, cells: row(417.9, 208.7, 11, 14.25) },
    { k: 'hospitalAddress', p: 0, cells: row(122.3, 227.2, 32) },
    { k: 'rohiniId', p: 0, cells: row(122.3, 244.2, 32) },
    { k: 'hospitalEmail', p: 0, cells: row(122.3, 261.2, 32), upper: false },
    // ── Page 1: insured / patient ──
    { k: 'patientFirst', p: 0, cells: row(122.3, 310.9, 11) },
    { k: 'patientMiddle', p: 0, cells: row(277.8, 310.9, 10) },
    { k: 'patientLast', p: 0, cells: row(419.2, 310.9, 11) },
    { k: 'gender', p: 0, box: box(122.3, 340.5), eq: 'male' },
    { k: 'gender', p: 0, box: box(164.7, 340.5), eq: 'female' },
    { k: 'gender', p: 0, box: box(211.4, 340.5), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(310, 340.5, 6, 13.97), fmt: 'ageYymmdd' },
    { k: 'dob', p: 0, cells: row(462.2, 340.5, 8, 14.06), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(122.3, 357.5, 11, 14.24) },
    { k: 'relativeContact', p: 0, cells: row(418, 357.5, 11, 14.24) },
    { k: 'memberUhid', p: 0, cells: row(122.3, 374.5, 11, 14.24) },
    { k: 'policyAndCorporate', p: 0, cells: row(164.6, 391.5, 29) },
    { k: 'employeeId', p: 0, cells: row(122.3, 408.5, 11, 14.24) },
    ...yesNo('hasOtherInsurance', 0, 425.5, 250.5, 293.2),
    { k: 'otherInsurer', p: 0, cells: row(122.3, 442.6, 32) },
    { k: 'otherInsuranceDetails', p: 0, cells: row(122.3, 459.6, 32) },
    ...yesNo('hasFamilyPhysician', 0, 476.6, 150.5, 193.1),
    { k: 'familyPhysicianName', p: 0, cells: row(150.5, 493.6, 30) },
    { k: 'familyPhysicianContact', p: 0, cells: row(136.2, 510.6, 11, 14.24) },
    { k: 'patientAddress', p: 0, cells: row(164.6, 527.6, 29) },
    { k: 'occupation', p: 0, cells: row(150.4, 544.6, 30) },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(136.2, 598.2, 31, 14.15) },
    { k: 'doctorContact', p: 0, cells: row(136.2, 615.2, 11, 14.24) },
    { k: 'complaints', p: 0, x: 228, y: 641, w: 345 },
    { k: 'clinicalFindings', p: 0, x: 132, y: 658, w: 440 },
    { k: 'ailmentDays', p: 0, cells: row(150.7, 666.2, 6, 13.97), fmt: 'daysYymmdd' },
    { k: 'firstConsultDate', p: 0, cells: row(136.2, 683.2, 8, 14.06), fmt: 'dmyDigits' },
    { k: 'pastHistory', p: 0, x: 185, y: 708, w: 388 },
    { k: 'diagnosis', p: 0, x: 115, y: 725, w: 458 },
    { k: 'icd10', p: 0, cells: row(86.7, 734.3, 11, 14.24) },
    { k: 'lineOfTreatment', p: 0, box: box(120.6, 768), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(238, 767.7), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(329.5, 767.7), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(420.4, 767.8), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(559.9, 767.9), has: 'nonAllopathic' },

    // ── Page 2: treatment / accident / maternity ──
    { k: 'investigationDetails', p: 1, x: 225, y: 37, w: 348 },
    { k: 'drugRoute', p: 1, x: 150, y: 54, w: 200, fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } },
    { k: 'surgeryName', p: 1, x: 145, y: 71, w: 428 },
    { k: 'icd10Pcs', p: 1, cells: row(105.9, 79.6, 11, 14.24) },
    { k: 'otherTreatment', p: 1, x: 160, y: 105, w: 413 },
    { k: 'injuryCause', p: 1, x: 112, y: 122, w: 460 },
    ...yesNo('isRta', 1, 147.8),
    { k: 'injuryDate', p: 1, x: 420, y: 175, fmt: 'dmy' },
    ...yesNo('reportedToPolice', 1, 181.8),
    { k: 'firNo', p: 1, x: 70, y: 209, w: 250 },
    ...yesNo('substanceAbuse', 1, 215.8),
    ...yesNo('substanceTest', 1, 232.8),
    { k: 'matG', p: 1, x: 335, y: 260, w: 11 },
    { k: 'matP', p: 1, x: 378, y: 260, w: 11 },
    { k: 'matL', p: 1, x: 420, y: 260, w: 11 },
    { k: 'matA', p: 1, x: 463, y: 260, w: 11 },
    { k: 'expectedDelivery', p: 1, cells: row(138.4, 266.8, 8, 14.06), fmt: 'dmyDigits' },
    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: row(131.6, 314.8, 8, 14.06), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: [row(417.7, 314.8, 2, 14.24), row(453.5, 314.8, 2, 14.24)], fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(296.9, 332.9), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(387.8, 332.9), eq: 'planned' },
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv', 'chronicOther']
      .map((k, i) => ({ k, p: 1, x: 210, y: 375 + i * 17, w: 140, fmt: k === 'chronicOther' ? undefined : 'my' })),
    { k: 'expectedStayDays', p: 1, x: 215, y: 545, w: 50 },
    { k: 'icuDays', p: 1, x: 215, y: 562, w: 50 },
    { k: 'roomType', p: 1, x: 120, y: 579, w: 200 },
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, x: 378, y: 596 + i * 17, w: 190, fmt: 'money' })),

    // ── Page 3: doctor + patient declaration ──
    { k: 'doctorName', p: 2, x: 180, y: 79, w: 390 },
    { k: 'doctorQualification', p: 2, x: 180, y: 96, w: 390 },
    { k: 'doctorRegNo', p: 2, x: 180, y: 113, w: 390 },
    { k: 'patientName', p: 2, x: 150, y: 371, w: 420 },
    { k: 'patientMobile', p: 2, x: 150, y: 388, w: 420 },
    { k: 'email', p: 2, x: 150, y: 405, w: 420, upper: false },
  ],
};
