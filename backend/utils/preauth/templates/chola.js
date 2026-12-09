// Cholamandalam MS General Insurance — Request for Cashless Hospitalisation,
// 3 pages (594 x 1008, legal; page 3 is the Form 60 annexure, left blank).
// Fully scanned: positions were measured from the raster (box borders at
// 200 dpi) and checked against a coordinate grid. Character boxes are ~10pt
// wide at a ~12.08pt pitch; text areas are ruled rectangles. Dates use
// two-digit years (D D | M M | Y Y). Unique (per the comparison sheet):
// patient PAN, Aadhaar No. & Aadhaar Enrolment No., other insurance's policy
// no. and sum insured, and an LMP date (there is no expected-delivery field).
const row = (x, top, n, pitch = 12.08, h = 9.7) => ({ x, top, h, pitch, cw: 10.2, n });
const box = (x, top, w = 7.6, h = 7.6) => [x, top, w, h];
const yesNo = (k, p, top, yesX, noX, w, h) => [
  { k, p, box: box(yesX, top, w, h), eq: 'yes' },
  { k, p, box: box(noX, top, w, h), eq: 'no' },
];
// D D | M M | Y Y box groups.
const date6 = (top, dd, mm, yy) => [row(dd, top, 2, 11.88), row(mm, top, 2, 12.24), row(yy, top, 2, 11.88)];
// Ruled text area: [x, top] = its top-left corner; rows are ~10.4pt apart.
const area = (k, x, top, w, n = 2, extra = {}) => ({ k, p: 0, x: x + 3, y: top + 8.2, w: w - 6, lines: n, lh: 10.4, size: 7.5, ...extra });
const line = (k, p, x, y, w, extra = {}) => ({ k, p, x, y, w, ...extra });

const COST_TOPS = [706.6, 722.5, 737.8, 752.8, 769.0, 787.3, 804.8, 820.8, 836.1];
const CHRONIC_TICK_TOPS = [648.7, 664.6, 680.8, 697.0, 713.2, 729.4, 745.2, 761.4, 777.6];
const CHRONIC_DATE_TOPS = [647.6, 662.8, 677.9, 694.4, 710.6, 726.1, 742.7, 759.2, 775.4];

module.exports = {
  id: 'chola',
  label: 'Cholamandalam MS General Insurance',
  kind: 'insurer',
  match: /chola/i,
  file: 'library/chola.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'patientPan', label: 'Patient PAN', type: 'text' },
    { key: 'patientAadhaar', label: 'Patient Aadhaar No.', type: 'text' },
    { key: 'aadhaarEnrolment', label: 'Aadhaar Enrolment No.', type: 'text', hint: 'If Aadhaar applied for' },
    { key: 'otherPolicyNo', label: 'Other Insurance Policy No.', type: 'text' },
    { key: 'otherSumInsured', label: 'Other Insurance Sum Insured', type: 'money' },
    { key: 'lmpDate', label: 'LMP Date (maternity)', type: 'date' },
  ],
  placements: [
    // ── TPA / insurer / hospital ──
    line('payerName', 0, 130, 136, 220),
    line('payerPhone', 0, 97, 151, 150),
    line('rohiniId', 0, 393, 151, 172),
    // ── Insured / patient ──
    line('patientName', 0, 113, 181.5, 449),
    { k: 'gender', p: 0, box: box(109.4, 190.4), eq: 'male' },
    { k: 'gender', p: 0, box: box(137.9, 190.4), eq: 'female' },
    { k: 'gender', p: 0, box: box(174.2, 190.4), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(402.5, 188.6, 2, 12.24), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(449.6, 188.6, 2, 11.88), align: 'right' },
    { k: 'patientMobile', p: 0, cells: row(109.4, 202.7, 10, 11.08, 9.0) },
    { k: 'relativeContact', p: 0, cells: row(325.8, 202.7, 10, 11.08, 9.0) },
    { k: 'insuredCardId', p: 0, cells: row(109.4, 217.4, 15, 12.09) },
    { k: 'policyAndCorporate', p: 0, cells: row(375.8, 217.4, 16, 12.05) },
    { k: 'employeeId', p: 0, cells: row(109.4, 233.6, 7, 12.06) },
    ...yesNo('hasOtherInsurance', 0, 235.8, 389.2, 425.2),
    area('otherInsurer', 110, 251.2, 237, 1),
    area('otherInsuranceDetails', 389, 251.2, 177, 1),
    { k: 'otherPolicyNo', p: 0, cells: row(109.4, 267.1, 20, 12.09, 10.1) },
    { k: 'otherSumInsured', p: 0, cells: row(417.2, 267.1, 7, 12.06, 10.1), fmt: 'moneyDigits', align: 'right' },
    area('familyPhysicianName', 110, 282.6, 276, 1),
    { k: 'familyPhysicianContact', p: 0, cells: row(448.2, 283.3, 10) },
    area('patientAddress', 123.8, 299.7, 443, 1),
    area('occupation', 123.8, 313.2, 199, 1),
    { k: 'patientPan', p: 0, cells: row(362.5, 313.2, 10) },
    { k: 'patientAadhaar', p: 0, cells: row(109.8, 328.0, 16, 11.76, 10.1) },
    { k: 'aadhaarEnrolment', p: 0, cells: row(362.9, 328.0, 18, 11.52, 10.1) },
    // ── Treating doctor ──
    area('doctorName', 110, 370.4, 276, 1),
    { k: 'doctorContact', p: 0, cells: row(448.2, 370.4, 10) },
    area('complaints', 110, 388.4, 191.5, 3),
    area('clinicalFindings', 388, 388.4, 179, 3),
    { k: 'ailmentDays', p: 0, cells: row(109.8, 425.9, 3, 12.06, 10.1), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: date6(425.9, 243.0, 279.0, 315.4), fmt: 'dmyShortDigits' },
    area('pastHistory', 388, 425.4, 179, 2),
    area('diagnosis', 110, 443.6, 191.5, 2),
    { k: 'icd10', p: 0, cells: row(388.1, 454.0, 10, 12.08, 10.1) },
    { k: 'lineOfTreatment', p: 0, box: box(110.5, 473.0), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(195.1, 473.0), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(279.7, 473.0), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(353.9, 473.0), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(413.3, 473.0), has: 'nonAllopathic' },
    area('investigationDetails', 110, 491.4, 191.5, 2),
    area('drugRoute', 388, 491.4, 179, 2, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    area('surgeryName', 110, 519.8, 191.5, 2),
    { k: 'icd10Pcs', p: 0, cells: row(388.1, 518.8, 10, 12.08, 10.1) },
    area('otherTreatment', 110, 549.0, 191.5, 2),
    area('injuryCause', 388, 549.0, 179, 2),
    // ── Accident / maternity ──
    ...yesNo('isRta', 0, 577.4, 116.6, 141.1),
    { k: 'injuryDate', p: 0, cells: date6(577.4, 212.4, 248.4, 284.8), fmt: 'dmyShortDigits' },
    ...yesNo('reportedToPolice', 0, 577.4, 371.9, 397.1),
    { k: 'firNo', p: 0, cells: row(448.6, 577.4, 10) },
    ...yesNo('substanceAbuse', 0, 599.0, 220.5, 245.0),
    ...yesNo('substanceTest', 0, 599.0, 373.5, 398.3),
    // G / P / L / A boxes are only 7.6pt — print the count just after each label.
    line('matG', 0, 127, 621.5, 14, { size: 8 }),
    line('matP', 0, 163, 621.5, 14, { size: 8 }),
    line('matL', 0, 199, 621.5, 14, { size: 8 }),
    line('matA', 0, 235, 621.5, 14, { size: 8 }),
    { k: 'lmpDate', p: 0, cells: date6(614.5, 352.1, 388.1, 424.4), fmt: 'dmyShortDigits' },
    // ── Admission ──
    { k: 'admitDate', p: 0, cells: date6(647.6, 109.8, 145.8, 182.2), fmt: 'dmyShortDigits' },
    { k: 'admitTime', p: 0, cells: [row(254.9, 647.6, 2, 11.88), row(291.2, 647.6, 2, 11.88)], fmt: 'hhmm' },
    { k: 'admissionType', p: 0, box: box(181.8, 662.8, 10.4, 7.9), eq: 'emergency' },
    { k: 'admissionType', p: 0, box: box(242.3, 662.8, 10.1, 7.9), eq: 'planned' },
    { k: 'expectedStayDays', p: 0, cells: row(133.6, 677.9, 3, 12.06, 10.1), align: 'right' },
    area('roomType', 243, 678.6, 85, 1),
    { k: 'icuDays', p: 0, cells: row(72.0, 693.4, 3, 12.06), align: 'right' },
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 0, cells: row(241.9, COST_TOPS[i], 7, 12.66, 10.1), fmt: 'moneyDigits', align: 'right' })),
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 0, box: box(364.3, CHRONIC_TICK_TOPS[i]), present: true },
      { k, p: 0, cells: [row(508.7, CHRONIC_DATE_TOPS[i], 2, 11.88), row(544.7, CHRONIC_DATE_TOPS[i], 2, 11.88)], fmt: 'mmyy' },
    ]),
    area('chronicOther', 380, 802.0, 186, 3),
    // ── Doctor declaration (name box carries grey SURNAME / FIRST NAME guides) ──
    line('doctorName', 0, 113, 889.5, 450, { clear: [111.5, 881.5, 453, 11] }),
    area('doctorQualification', 72, 900.0, 107, 1),
    { k: 'doctorRegNo', p: 0, cells: row(278.6, 899.3, 8, 12.03) },

    // ── Page 2: patient declaration ──
    line('patientName', 1, 158, 318.5, 395),
    line('patientMobile', 1, 131, 359.5, 140),
  ],
};
