// SBI General Insurance — Part C (Revised), 3 pages (A4). The form body is a
// scanned image, so positions were measured from the raster (box top borders
// at 200 dpi) and checked against a coordinate grid. Boxes are ~9.5pt wide
// with small gaps, ~10.25pt pitch. The header (Hospital ID / Name /
// Location / Email / Hosp ID / Rohini ID) is real text the supplied copy had
// pre-filled for another hospital; those values were stripped and their
// original positions are reused here. Unique: the SBI hospital ID, shown
// twice in the header, and an alternate contact number.
const row = (x, top, n, pitch = 10.25, h = 10.8) => ({ x, top, h, pitch, cw: 9.5, n });
const box = (x, top, h = 11.2) => [x, top, 9.6, h];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
// Large write-in boxes: [x, top] of the box's top-left corner.
const area = (k, p, x, top, w, n = 2, extra = {}) => ({ k, p, x: x + 3, y: top + 9.5, w: w - 6, lines: n, lh: 10.5, size: 8, ...extra });

const COST_TOPS = [189.1, 202.8, 215.5, 229.0, 241.4, 253.7, 265.9, 278.6, 291.1];
const CHRONIC_TOPS = [191.0, 204.7, 217.9, 231.4, 244.6, 257.8, 271.7, 284.9, 297.6];

module.exports = {
  id: 'sbi_general',
  label: 'SBI General Insurance',
  kind: 'insurer',
  match: /\bsbi\s*general/i,
  file: 'library/sbi-general.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'tpaHospitalId', label: 'SBI Hospital ID', type: 'text', hint: 'e.g. SBIGHS028740' },
    { key: 'alternateContact', label: 'Alternate Contact No.', type: 'text' },
  ],
  placements: [
    // ── Page 1: hospital header (text lines) ──
    { k: 'tpaHospitalId', p: 0, x: 214, y: 123.0, w: 140 },
    { k: 'hospitalName', p: 0, x: 214, y: 137.5, w: 335 },
    { k: 'hospitalCity', p: 0, x: 214, y: 152.1, w: 140 },
    { k: 'hospitalEmail', p: 0, x: 214, y: 166.6, w: 140, upper: false },
    { k: 'tpaHospitalId', p: 0, x: 402, y: 152.1, w: 145 },
    { k: 'rohiniId', p: 0, x: 410, y: 166.6, w: 137 },
    // ── Page 1: insured / patient ──
    { k: 'patientName', p: 0, cells: row(126.4, 227.2, 40, 10.23) },
    { k: 'gender', p: 0, box: box(88.9, 244.1), eq: 'male' },
    { k: 'gender', p: 0, box: box(119.2, 244.1), eq: 'female' },
    { k: 'gender', p: 0, box: box(157.3, 244.1), eq: 'third' },
    { k: 'patientMobile', p: 0, cells: row(262.8, 244.1, 10, 10.2, 11.2) },
    { k: 'alternateContact', p: 0, cells: row(434.9, 244.1, 10, 10.24, 11.2) },
    { k: 'ageYears', p: 0, cells: row(95.8, 265.7, 2, 9.72), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(148.0, 265.7, 2, 10.08), align: 'right' },
    { k: 'dob', p: 0, cells: row(231.8, 265.7, 8, 10.29), fmt: 'dmyDigits' },
    { k: 'insuredCardId', p: 0, cells: row(413.6, 265.7, 12, 10.31) },
    { k: 'policyAndCorporate', p: 0, cells: row(176.4, 285.8, 22, 10.22) },
    { k: 'employeeId', p: 0, cells: row(454.7, 285.8, 8, 10.23) },
    ...yesNo('hasOtherInsurance', 0, 301.7, 271.8, 293.4),
    { k: 'otherInsurer', p: 0, cells: row(374.0, 303.8, 16, 10.30) },
    area('otherInsuranceDetails', 0, 101, 321.8, 437),
    { k: 'familyPhysicianName', p: 0, cells: row(198.0, 350.3, 17, 10.37) },
    { k: 'familyPhysicianContact', p: 0, cells: row(434.9, 350.3, 10, 10.36) },
    { k: 'occupation', p: 0, cells: row(157.3, 364.3, 21, 10.33, 10.4) },
    area('patientAddress', 0, 146.3, 380.6, 391),
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(153.4, 424.4, 21, 10.33) },
    { k: 'doctorContact', p: 0, cells: row(433.8, 424.4, 10, 10.36) },
    area('complaints', 0, 45.9, 455.4, 239),
    area('clinicalFindings', 0, 290.3, 455.4, 244),
    { k: 'ailmentDays', p: 0, x: 171, y: 493.5, w: 25 },
    { k: 'firstConsultDate', p: 0, cells: row(321.5, 483.1, 8, 10.29, 11.5), fmt: 'dmyDigits' },
    area('pastHistory', 0, 174.6, 503.0, 361, 1),
    area('diagnosis', 0, 45.9, 534.7, 375),
    { k: 'icd10', p: 0, cells: row(433.4, 538.9, 10, 10.40, 11.5) },
    { k: 'lineOfTreatment', p: 0, box: box(150.8, 564.5), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(236.5, 564.5), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(325.4, 564.5), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(386.6, 564.5), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(444.2, 564.5), has: 'nonAllopathic' },
    area('investigationDetails', 0, 45.9, 595.0, 264),
    { k: 'drugRoute', p: 0, box: box(311.8, 601.6), eq: 'iv' },
    { k: 'drugRoute', p: 0, box: box(334.4, 601.6), eq: 'oral' },
    { k: 'drugRoute', p: 0, box: box(363.2, 601.6), eq: 'other' },
    area('surgeryName', 0, 45.9, 635.5, 375),
    { k: 'icd10Pcs', p: 0, cells: row(431.3, 642.2, 10, 10.32, 11.2) },
    area('otherTreatment', 0, 45.9, 675.0, 240),
    area('injuryCause', 0, 293.4, 675.0, 244),
    // ── Page 1: accident / maternity ──
    ...yesNo('isRta', 0, 704.9, 156.6, 177.8),
    { k: 'injuryDate', p: 0, cells: row(256.7, 704.9, 8, 10.23), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 0, 704.9, 412.9, 434.2),
    { k: 'firNo', p: 0, cells: row(487.1, 704.9, 5, 10.53) },
    ...yesNo('substanceAbuse', 0, 718.6, 282.2, 303.8),
    ...yesNo('substanceTest', 0, 718.6, 500.8, 522.0),
    { k: 'matG', p: 0, x: 142, y: 745, w: 22 },
    { k: 'matP', p: 0, x: 191, y: 745, w: 22 },
    { k: 'matL', p: 0, x: 241, y: 745, w: 22 },
    { k: 'matA', p: 0, x: 293, y: 745, w: 22 },
    { k: 'expectedDelivery', p: 0, cells: row(461.9, 735.1, 8, 10.18), fmt: 'dmyDigits' },

    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: row(113.0, 123.8, 8, 10.13, 11.2), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: row(265.3, 123.8, 4, 10.56, 11.2), fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(351.7, 123.8), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(419.0, 123.8), eq: 'planned' },
    { k: 'expectedStayDays', p: 1, x: 116, y: 149.5, w: 24 },
    { k: 'icuDays', p: 1, x: 267, y: 149.5, w: 22 },
    { k: 'roomType', p: 1, x: 401, y: 149.5, w: 128 },
    // ── Page 2: cost estimate (8 right-aligned digit boxes, whole rupees) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(252.5, COST_TOPS[i], 8, 11.25, 10.6), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: chronic illness (MM / YY boxes) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv']
      .map((k, i) => ({ k, p: 1, cells: [row(493.7, CHRONIC_TOPS[i], 2, 11.0, 10.4), row(522.0, CHRONIC_TOPS[i], 2, 10.8, 10.4)], fmt: 'mmyy' })),
    area('chronicOther', 1, 357.8, 317.3, 182),
    // ── Page 2: doctor + patient declaration ──
    { k: 'doctorName', p: 1, cells: row(152.3, 388.1, 38, 10.33, 10.1) },
    { k: 'doctorQualification', p: 1, cells: row(152.3, 401.4, 16, 10.37) },
    { k: 'doctorRegNo', p: 1, cells: row(441.7, 401.4, 10, 10.36) },
    { k: 'patientName', p: 1, cells: row(156.6, 683.3, 38, 10.25, 11.2) },
    { k: 'patientMobile', p: 1, cells: row(157.3, 696.2, 10, 10.24, 11.2) },
    { k: 'email', p: 1, cells: row(320.8, 697.7, 22, 10.23, 11.2), upper: false },
  ],
};
