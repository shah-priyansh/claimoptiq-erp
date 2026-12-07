// Medi Assist India TPA — Part-C (Revised), 2 pages (612 x 792). Almost every
// field is a row of 10 x 12pt character boxes at an 11.78pt pitch. TPA name,
// phone and fax are pre-printed. Unique: Medi Assist hospital ID and an
// alternate patient contact number.
const PITCH = 11.78;
const row = (x, top, n, extra = {}) => ({ x, top, h: 12, pitch: PITCH, cw: 10, n, ...extra });
const box = (x, top) => [x, top, 10, 12];

const CHRONIC_TOPS = [85, 100, 114, 129, 144, 159, 173, 188, 202];
const COST_TOPS = [72, 87, 101, 116, 131, 146, 161, 175, 190];

module.exports = {
  id: 'medi_assist',
  label: 'Medi Assist TPA',
  kind: 'tpa',
  match: /medi\s*-?\s*assist/i,
  file: 'medi-assist.pdf',
  extraFields: [
    { key: 'tpaHospitalId', label: 'Medi Assist Hospital ID', type: 'text' },
    { key: 'alternateContact', label: 'Alternate Contact No.', type: 'text' },
  ],
  placements: [
    // ── Page 1: hospital ──
    { k: 'hospitalName', p: 0, cells: row(106.7, 73, 40) },
    { k: 'hospitalCity', p: 0, cells: row(106.7, 88, 26) },
    { k: 'tpaHospitalId', p: 0, cells: row(460.4, 88, 10) },
    { k: 'hospitalEmail', p: 0, cells: row(106.7, 103, 23), upper: false },
    { k: 'rohiniId', p: 0, cells: row(424.8, 103, 13) },
    // ── Page 1: insured / patient ──
    { k: 'patientName', p: 0, cells: row(107.1, 161, 40) },
    { k: 'gender', p: 0, box: box(76, 175), eq: 'male' },
    { k: 'gender', p: 0, box: box(107, 175), eq: 'female' },
    { k: 'gender', p: 0, box: box(154, 175), eq: 'third' },
    { k: 'patientMobile', p: 0, cells: row(260.2, 176, 10) },
    { k: 'alternateContact', p: 0, cells: row(460, 177, 10) },
    { k: 'ageYears', p: 0, cells: row(75.7, 192, 2), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(123.7, 192, 2), align: 'right' },
    { k: 'dob', p: 0, cells: row(200.9, 192, 8), fmt: 'dmyDigits' },
    { k: 'insuredCardId', p: 0, cells: row(365.9, 192, 18) },
    { k: 'policyAndCorporate', p: 0, cells: row(142, 206, 23) },
    { k: 'employeeId', p: 0, cells: row(471.8, 207, 9) },
    { k: 'hasOtherInsurance', p: 0, box: box(225, 221), eq: 'yes' },
    { k: 'hasOtherInsurance', p: 0, box: box(249, 221), eq: 'no' },
    { k: 'otherInsurer', p: 0, cells: row(342.1, 221, 20) },
    { k: 'otherInsuranceDetails', p: 0, x: 84, y: 245, w: 488, lines: 2, lh: 10 },
    { k: 'familyPhysicianName', p: 0, cells: row(165.1, 261, 20) },
    { k: 'familyPhysicianContact', p: 0, cells: row(460, 261, 10) },
    { k: 'occupation', p: 0, cells: row(130.1, 276, 18) },
    { k: 'patientAddress', p: 0, x: 124, y: 302, w: 448, lines: 2, lh: 12 },
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(130.6, 342, 24) },
    { k: 'doctorContact', p: 0, cells: row(460, 342, 10) },
    { k: 'complaints', p: 0, x: 39, y: 379, w: 258, lines: 2, lh: 11 },
    { k: 'clinicalFindings', p: 0, x: 311, y: 379, w: 262, lines: 2, lh: 11 },
    { k: 'ailmentDays', p: 0, x: 136, y: 413, w: 40 },
    { k: 'firstConsultDate', p: 0, cells: row(291.8, 405, 8), fmt: 'dmyDigits' },
    { k: 'pastHistory', p: 0, x: 153, y: 434, w: 419 },
    { k: 'diagnosis', p: 0, x: 40, y: 459, w: 413, lines: 2, lh: 11 },
    { k: 'icd10', p: 0, cells: row(460.1, 449, 10) },
    { k: 'lineOfTreatment', p: 0, box: box(131, 484), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(223, 484), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(308, 484), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(383, 484), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(450, 485), has: 'nonAllopathic' },
    { k: 'investigationDetails', p: 0, x: 39, y: 522, w: 258, lines: 2, lh: 11 },
    { k: 'drugRoute', p: 0, box: box(307, 513), eq: 'iv' },
    { k: 'drugRoute', p: 0, box: box(333, 513), eq: 'oral' },
    { k: 'drugRoute', p: 0, box: box(362, 513), eq: 'other' },
    { k: 'surgeryName', p: 0, x: 40, y: 564, w: 413, lines: 2, lh: 11 },
    { k: 'icd10Pcs', p: 0, cells: row(460.1, 556, 10) },
    { k: 'otherTreatment', p: 0, x: 39, y: 609, w: 258, lines: 2, lh: 11 },
    { k: 'injuryCause', p: 0, x: 311, y: 609, w: 262, lines: 2, lh: 11 },
    // ── Page 1: accident / maternity ──
    { k: 'isRta', p: 0, box: box(137, 634), eq: 'yes' },
    { k: 'isRta', p: 0, box: box(160, 634), eq: 'no' },
    { k: 'injuryDate', p: 0, cells: row(236.8, 634, 8), fmt: 'dmyDigits' },
    { k: 'reportedToPolice', p: 0, box: box(407, 634), eq: 'yes' },
    { k: 'reportedToPolice', p: 0, box: box(431, 634), eq: 'no' },
    { k: 'firNo', p: 0, cells: row(495.1, 634, 7) },
    { k: 'substanceAbuse', p: 0, box: box(231, 654), eq: 'yes' },
    { k: 'substanceAbuse', p: 0, box: box(254, 654), eq: 'no' },
    { k: 'substanceTest', p: 0, box: box(465, 654), eq: 'yes' },
    { k: 'substanceTest', p: 0, box: box(489, 654), eq: 'no' },
    { k: 'matG', p: 0, x: 123, y: 682, w: 44 },
    { k: 'matP', p: 0, x: 189, y: 682, w: 44 },
    { k: 'matL', p: 0, x: 257, y: 682, w: 44 },
    { k: 'matA', p: 0, x: 321, y: 682, w: 44 },
    { k: 'expectedDelivery', p: 0, cells: row(482.9, 673, 8), fmt: 'dmyDigits' },
    // ── Page 1: admission ──
    { k: 'admitDate', p: 0, cells: row(98, 707, 8), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 0, cells: row(264.7, 707, 4), fmt: 'hhmm' },
    { k: 'admissionType', p: 0, box: box(348, 707), eq: 'emergency' },
    { k: 'admissionType', p: 0, box: box(406, 707), eq: 'planned' },
    { k: 'expectedStayDays', p: 0, x: 149, y: 733, w: 40 },
    { k: 'icuDays', p: 0, x: 269, y: 734, w: 40 },
    { k: 'roomType', p: 0, x: 409, y: 733, w: 164 },

    // ── Page 2: cost estimate (8 right-aligned digit boxes) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(246.7, COST_TOPS[i], 8), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: chronic illness (tick + MM YY boxes) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(356, CHRONIC_TOPS[i]), present: true },
      { k, p: 1, cells: row(526.3, CHRONIC_TOPS[i], 4, { pitch: 13.1 }), fmt: 'mmyy' },
    ]),
    { k: 'chronicOther', p: 1, x: 370, y: 239, w: 203, lines: 2, lh: 11 },
    // ── Page 2: doctor + patient declaration ──
    { k: 'doctorName', p: 1, cells: row(128.4, 292, 38) },
    { k: 'doctorQualification', p: 1, cells: row(128.4, 308, 16) },
    { k: 'doctorRegNo', p: 1, cells: row(458.7, 308, 10) },
    { k: 'patientName', p: 1, cells: row(130.4, 453, 38) },
    { k: 'patientMobile', p: 1, cells: row(131, 467, 10) },
    { k: 'email', p: 1, cells: row(318.5, 469, 22), upper: false },
  ],
};
