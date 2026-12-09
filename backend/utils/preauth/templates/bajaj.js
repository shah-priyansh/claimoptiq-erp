// Bajaj (Allianz) General Insurance — Cashless Form, 4 pages (A4). Fully
// scanned, so positions were measured from the raster (vertical comb edges at
// 200 dpi) and checked against a coordinate grid. Fields are open "comb"
// boxes at a ~12.46pt pitch, or underlines. Dates on page 1 are 10-cell combs
// with spacer cells: D D _ M M _ Y Y Y Y. Unique (per the comparison sheet):
// split City / State / Landmark / Pin Code, Hospital ID & TPA desk no.,
// insured e-mail, and LMP date next to the expected date of delivery.
// Page-1 dates are three comb groups: D D | M M | Y Y Y Y.
const PITCH = 12.46;
const row = (x, top, n, pitch = PITCH, h = 11.9) => ({ x, top, h, pitch, n });
const box = (x, top, w = 12.5, h = 11.9) => [x, top, w, h];
// D D | M M | Y Y Y Y comb groups, `x` = left edge of the first D cell.
const dateComb = (x, top) => [row(x, top, 2, 12.3), row(x + 28.8, top, 2, 12.15), row(x + 57.7, top, 4, 12.6)];
const line = (k, p, x, y, w, extra = {}) => ({ k, p, x, y, w, ...extra });

const COST_TOPS = [131.8, 145.8, 162.0, 178.2, 194.4, 227.9, 260.3, 276.5, 292.7];
const CHRONIC_TICK_TOPS = [55.1, 68.0, 83.2, 99.4, 115.6, 131.8, 148.0, 165.2, 181.4];
const CHRONIC_DATE_TOPS = [52.9, 65.9, 81.0, 96.1, 113.4, 129.6, 145.8, 162.0, 178.2];

module.exports = {
  id: 'bajaj',
  label: 'Bajaj General Insurance',
  kind: 'insurer',
  match: /bajaj/i,
  file: 'library/bajaj.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'tpaHospitalId', label: 'Bajaj Hospital ID', type: 'text' },
    { key: 'tpaDeskNo', label: 'TPA Desk No.', type: 'text' },
    { key: 'hospitalLandmark', label: 'Hospital Landmark', type: 'text' },
    { key: 'lmpDate', label: 'LMP Date (maternity)', type: 'date' },
  ],
  placements: [
    // ── Page 1: provider ──
    line('hospitalName', 0, 172, 160, 375),
    line('hospitalCity', 0, 80, 192.6, 238),
    { k: 'hospitalPincode', p: 0, cells: row(378.0, 185.8, 14) },
    line('hospitalState', 0, 85, 208.6, 235),
    { k: 'tpaHospitalId', p: 0, cells: row(378.0, 202.0, 14) },
    line('hospitalLandmark', 0, 80, 224.9, 240),
    { k: 'rohiniId', p: 0, cells: row(378.0, 217.1, 14) },
    line('hospitalPhone', 0, 117, 241, 70),
    line('tpaDeskNo', 0, 323, 241, 45),
    line('hospitalEmail', 0, 400, 241, 150, { upper: false }),
    // ── Page 1: insured / patient ──
    line('patientName', 0, 124, 283.6, 425),
    line('patientAddress', 0, 176, 299.5, 375),
    { k: 'gender', p: 0, box: box(100.1, 320.8), eq: 'male' },
    { k: 'gender', p: 0, box: box(147.1, 320.8), eq: 'female' },
    { k: 'ageYears', p: 0, cells: row(219.1, 320.8, 2, 12.42), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(278.8, 320.8, 2, 12.42), align: 'right' },
    { k: 'dob', p: 0, cells: dateComb(376.3, 320.8), fmt: 'dmyDigits' },
    { k: 'relativeContact', p: 0, cells: row(377.1, 337.0, 10) },
    { k: 'patientMobile', p: 0, cells: row(114.1, 353.2, 10, PITCH, 13.0) },
    { k: 'insuredCardId', p: 0, cells: row(352.8, 353.2, 16, 12.47, 13.0) },
    line('occupation', 0, 160, 377.7, 105),
    line('policyAndCorporate', 0, 401, 377.7, 150),
    { k: 'employeeId', p: 0, cells: row(100.1, 385.6, 16, 12.47) },
    { k: 'hasOtherInsurance', p: 0, box: box(272.3, 400.9), eq: 'yes' },
    { k: 'hasOtherInsurance', p: 0, box: box(302.4, 400.9), eq: 'no' },
    line('otherInsurer', 0, 111, 426.1, 440),
    line('otherInsuranceDetails', 0, 93, 441.5, 455),
    { k: 'hasFamilyPhysician', p: 0, box: box(163.0, 450.4), eq: 'yes' },
    { k: 'hasFamilyPhysician', p: 0, box: box(193.0, 450.4), eq: 'no' },
    line('familyPhysicianName', 0, 338, 457.8, 210),
    { k: 'familyPhysicianContact', p: 0, cells: row(137.3, 466.6, 10) },
    line('email', 0, 110, 488.5, 165, { upper: false }),
    // ── Page 1: treating doctor ──
    line('doctorName', 0, 160, 522.3, 190),
    { k: 'doctorContact', p: 0, cells: row(427.1, 515.2, 10, PITCH, 13.0) },
    line('complaints', 0, 246, 539, 302),
    line('clinicalFindings', 0, 142, 554.6, 406),
    { k: 'ailmentDays', p: 0, cells: row(164.3, 562.7, 3, 12.51), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: dateComb(321.5, 562.7), fmt: 'dmyDigits' },
    line('pastHistory', 0, 190, 586.5, 360),
    line('diagnosis', 0, 124, 602.4, 246),
    { k: 'icd10', p: 0, cells: row(427.1, 592.9, 10, PITCH, 13.0) },
    { k: 'lineOfTreatment', p: 0, box: box(148.1, 611.3), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(270.4, 611.3), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(423.5, 611.3), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(148.1, 627.5), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(270.4, 627.5), has: 'nonAllopathic' },
    line('investigationDetails', 0, 260, 650.6, 290),
    line('drugRoute', 0, 162, 667.6, 385, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    line('surgeryName', 0, 152, 700, 200),
    { k: 'icd10Pcs', p: 0, cells: row(427.1, 694.4, 10, PITCH, 13.0) },
    line('otherTreatment', 0, 170, 715.8, 380),
    line('injuryCause', 0, 125, 732, 425),
    // ── Page 1: accident / maternity ──
    { k: 'isRta', p: 0, box: box(157.0, 743.0), eq: 'yes' },
    { k: 'isRta', p: 0, box: box(185.4, 743.0), eq: 'no' },
    { k: 'injuryDate', p: 0, cells: dateComb(314.3, 743.0), fmt: 'dmyDigits' },
    { k: 'reportedToPolice', p: 0, box: box(124.7, 759.2), eq: 'yes' },
    { k: 'reportedToPolice', p: 0, box: box(154.0, 759.2), eq: 'no' },
    { k: 'firNo', p: 0, cells: row(314.5, 759.2, 7, 12.48, 13.0) },
    { k: 'substanceAbuse', p: 0, box: box(302.0, 775.4), eq: 'yes' },
    { k: 'substanceAbuse', p: 0, box: box(336.6, 775.4), eq: 'no' },
    { k: 'substanceTest', p: 0, box: box(175.5, 790.6), eq: 'yes' },
    { k: 'substanceTest', p: 0, box: box(207.0, 790.6), eq: 'no' },
    line('matG', 0, 138.5, 816, 10),
    line('matP', 0, 162.5, 816, 10),
    line('matL', 0, 186, 816, 10),
    line('matA', 0, 210.5, 816, 10),
    { k: 'expectedDelivery', p: 0, cells: dateComb(318.4, 806.8), fmt: 'dmyDigits' },
    { k: 'lmpDate', p: 0, cells: dateComb(448.8, 806.8), fmt: 'dmyDigits' },

    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: [row(125.0, 52.9, 2, 10.8), row(153.5, 52.9, 2, 10.8), row(184.8, 52.9, 2, 10.8)], fmt: 'dmyShortDigits' },
    { k: 'admitTime', p: 1, cells: [row(277.4, 52.9, 2, 11.0), row(306.5, 52.9, 2, 11.0)], fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(242.6, 68.0, 12.4), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(298.8, 68.0, 12.4), eq: 'planned' },
    { k: 'expectedStayDays', p: 1, cells: row(179.3, 83.2, 3, 12.42), align: 'right' },
    line('roomType', 1, 298, 94, 50),
    { k: 'icuDays', p: 1, cells: row(149.8, 99.4, 3, 12.51), align: 'right' },
    // ── Page 2: cost estimate (7 right-aligned comb cells) ──
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(267.5, COST_TOPS[i], 7, 12.45), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: chronic illness (tick + MM / YY combs) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(364.3, CHRONIC_TICK_TOPS[i], 12.4), present: true },
      { k, p: 1, cells: [row(499.5, CHRONIC_DATE_TOPS[i], 2, 12.4), row(527.5, CHRONIC_DATE_TOPS[i], 2, 12.4)], fmt: 'mmyy' },
    ]),
    line('chronicOther', 1, 365, 225.5, 186, { lines: 2, lh: 17 }),
    // ── Page 2: doctor declaration ──
    line('doctorName', 1, 152, 360.3, 395),
    line('doctorQualification', 1, 82, 378.5, 140),
    { k: 'doctorRegNo', p: 1, cells: row(415.3, 370.4, 11, 12.47, 13.0) },

    // ── Page 3: patient declaration ──
    line('patientName', 2, 145, 292.8, 400),
    { k: 'patientMobile', p: 2, cells: row(120.2, 303.5, 10) },
    line('email', 2, 120, 325.2, 140, { upper: false }),
  ],
};
