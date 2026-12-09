// IFFCO Tokio General Insurance — Part-C, 2 pages (US letter). A spreadsheet
// export: the whole form sits on one dense page of small cells (~6.5pt
// tall), so text is printed at 6-7pt inside each cell. The PDF's rectangles
// are spreadsheet row fills, not the visible boxes, so positions were read
// off a coordinate grid at 200 dpi. Dates are 6-cell D D M M Y Y groups.
// Unique (per the comparison sheet): name of insured + relationship to the
// primary insured, attendant's name + relationship, policy type
// (individual / corporate), similar-scheme cover, room no., key contact
// person, Rx / tests done so far, LMP, hospital ID, and split cost heads
// (nursing, anaesthetist and consultation lines stay blank; the combined
// professional fee goes on the surgeon line).
const T = (k, p, x, y, w, extra = {}) => ({ k, p, x, y, w, size: 7, ...extra });
const row = (x, top, n, pitch, h = 6.3) => ({ x, top, h, pitch, n, size: 6 });
const box = (x0, x1, top, h = 6.3) => [x0, top, x1 - x0, h];
const tick = (k, p, x0, x1, top, extra) => ({ k, p, box: box(x0, x1, top), ...extra });
// Multi-line cell: [x, top] of the cell, rows ~6.5pt apart.
const area = (k, x, top, w, n = 2, extra = {}) => ({ k, p: 0, x, y: top + 5.5, w, lines: n, lh: 6.5, size: 6, ...extra });

const CHRONIC_TICKS = [385.9, 393.1, 400.3, 408.6, 416.5, 424.1, 431.3, 438.5, 445.7];
const COSTS = [ // [key, cell top]; h / m / n / p lines (nursing, anaesthetist, consultation, implants) stay blank
  ['costRoom', 407.5], ['costInvestigation', 423.0], ['costIcu', 430.6], ['costOt', 437.8],
  ['costProfessional', 445.3], ['costMedOther', 468.0], ['costPackage', 484.2], ['costTotal', 491.4],
];

module.exports = {
  id: 'iffco_tokio',
  label: 'IFFCO Tokio General Insurance',
  kind: 'insurer',
  match: /iffco/i,
  file: 'library/iffco-tokio.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'insuredName', label: 'Name of Insured (primary)', type: 'text', hint: 'Defaults to patient name' },
    { key: 'relationToInsured', label: 'Relationship to Primary Insured', type: 'text' },
    { key: 'attendantName', label: 'Name of Person Attending Patient', type: 'text' },
    { key: 'attendantRelation', label: 'Attendant Relationship to Patient', type: 'text' },
    { key: 'otherPolicyNo', label: 'Other Policy No.', type: 'text' },
    { key: 'otherSumInsured', label: 'Other Policy Sum Insured', type: 'money' },
    { key: 'similarScheme', label: 'Covered under similar health scheme? (details)', type: 'text' },
    { key: 'roomNo', label: 'Room No.', type: 'text' },
    { key: 'lmpDate', label: 'LMP Date (maternity)', type: 'date' },
    { key: 'tpaHospitalId', label: 'IFFCO Hospital ID', type: 'text' },
    { key: 'keyContactName', label: 'Hospital Key Contact Person', type: 'text' },
    { key: 'keyContactMobile', label: 'Key Contact Mobile', type: 'text' },
    { key: 'rxTestDone', label: 'Rx / Tests done so far', type: 'text' },
  ],
  derive: (v) => ({
    insuredName: v.insuredName || v.patientName,
    costMedOther: String((Number(v.costMedicines) || 0) + (Number(v.costOther) || 0) || ''),
  }),
  placements: [
    // ── TPA / insurer ──
    T('tpaName', 0, 150, 60, 412),
    T('insurerName', 0, 150, 69.5, 412),
    T('payerPhone', 0, 150, 79, 150),
    // ── Insured / patient ──
    T('insuredName', 0, 122, 107, 440),
    T('patientName', 0, 122, 116, 440),
    tick('gender', 0, 146.9, 160.2, 117.0, { eq: 'male' }),
    tick('gender', 0, 195.5, 208.0, 117.0, { eq: 'female' }),
    { k: 'ageYears', p: 0, cells: row(254.5, 117.0, 2, 12.2), align: 'right' },
    { k: 'ageMonths', p: 0, cells: row(301.3, 117.0, 2, 12.0), align: 'right' },
    { k: 'dob', p: 0, cells: row(347.4, 117.0, 6, 12.0), fmt: 'dmyShortDigits' },
    T('relationToInsured', 0, 504, 122.5, 60),
    T('attendantName', 0, 163, 130.5, 125),
    T('attendantRelation', 0, 352, 130.5, 64),
    T('relativeContact', 0, 433, 130.5, 130),
    T('patientAddress', 0, 122, 140.5, 440),
    T('patientMobile', 0, 257, 159.5, 114),
    T('email', 0, 410, 159.5, 152, { upper: false }),
    T('insuredCardId', 0, 122, 170, 178),
    T('policyNo', 0, 352, 170, 212),
    tick('policyType', 0, 119.5, 135.7, 174.2, { eq: 'retail' }),
    tick('policyType', 0, 160.2, 172.8, 174.2, { eq: 'corporate' }),
    T('corporateName', 0, 221, 180, 127),
    T('employeeId', 0, 84, 190, 133),
    tick('hasOtherInsurance', 0, 372.6, 384.4, 184.7, { eq: 'yes' }),
    tick('hasOtherInsurance', 0, 396.0, 407.5, 184.7, { eq: 'no' }),
    T('otherPolicyNo', 0, 468, 190, 96),
    T('otherInsurer', 0, 122, 197.5, 236),
    T('otherSumInsured', 0, 434, 197.5, 128, { fmt: 'money' }),
    T('familyPhysicianName', 0, 138, 207, 220),
    T('familyPhysicianContact', 0, 422, 207, 142),
    T('similarScheme', 0, 304, 219, 258),

    // ── Treating doctor ──
    T('doctorName', 0, 138, 245.5, 220),
    T('doctorContact', 0, 422, 245.5, 142),
    area('complaints', 138, 248.5, 162),
    area('clinicalFindings', 387, 248.5, 176),
    { k: 'ailmentDays', p: 0, cells: row(146.9, 265.3, 3, 12.2), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: row(266.4, 265.3, 6, 11.8), fmt: 'dmyShortDigits' },
    area('pastHistory', 387, 265.3, 176),
    area('diagnosis', 138, 283.7, 162),
    { k: 'icd10', p: 0, cells: row(395.3, 289.8, 10, 11.8) },
    tick('lineOfTreatment', 0, 135.7, 147.6, 297.0, { has: 'medical' }),
    tick('lineOfTreatment', 0, 231.1, 243.3, 297.0, { has: 'surgical' }),
    tick('lineOfTreatment', 0, 313.9, 325.8, 297.0, { has: 'intensive' }),
    tick('lineOfTreatment', 0, 384.4, 396.0, 297.0, { has: 'investigation' }),
    tick('lineOfTreatment', 0, 442.8, 455.4, 297.0, { has: 'nonAllopathic' }),
    area('investigationDetails', 138, 304.2, 162),
    area('drugRoute', 387, 304.2, 176, 2, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    area('surgeryName', 138, 322.2, 162),
    { k: 'icd10Pcs', p: 0, cells: row(384.4, 322.9, 10, 12.8) },
    area('otherTreatment', 138, 335.5, 162),
    area('injuryCause', 387, 335.5, 176),
    // ── Accident / maternity ──
    tick('isRta', 0, 146.9, 160.2, 349.9, { eq: 'yes' }),
    tick('isRta', 0, 172.8, 184.3, 349.9, { eq: 'no' }),
    { k: 'injuryDate', p: 0, cells: row(243.7, 349.9, 6, 11.6), fmt: 'dmyShortDigits' },
    tick('reportedToPolice', 0, 372.6, 384.4, 349.9, { eq: 'yes' }),
    tick('reportedToPolice', 0, 396.0, 407.5, 349.9, { eq: 'no' }),
    { k: 'firNo', p: 0, cells: row(442.8, 349.9, 10, 12.2) },
    tick('substanceAbuse', 0, 231.1, 243.3, 356.4, { eq: 'yes' }),
    tick('substanceAbuse', 0, 254.9, 266.4, 356.4, { eq: 'no' }),
    tick('substanceTest', 0, 372.6, 384.4, 356.4, { eq: 'yes' }),
    tick('substanceTest', 0, 396.0, 407.5, 356.4, { eq: 'no' }),
    { k: 'matG', p: 0, cells: row(135.7, 364.3, 1, 11.9) },
    { k: 'matP', p: 0, cells: row(172.1, 364.3, 1, 11.9) },
    { k: 'matL', p: 0, cells: row(207.7, 364.3, 1, 11.9) },
    { k: 'matA', p: 0, cells: row(243.7, 364.3, 1, 11.9) },
    { k: 'lmpDate', p: 0, cells: [row(302.4, 364.3, 2, 11.2), row(337.3, 364.3, 2, 11.4), row(372.6, 364.3, 2, 11.7)], fmt: 'dmyShortDigits' },

    // ── Admission (grey placeholder guides are whited out) ──
    T('admitDate', 0, 90, 391.5, 92, { fmt: 'dmy', clear: [86.5, 386.5, 97.5, 5.6] }),
    T('admitTime', 0, 211, 391.5, 18, { fmt: 'hh', clear: [208.5, 386.5, 21.5, 5.6] }),
    T('admitTime', 0, 247, 391.5, 18, { fmt: 'min', clear: [244, 386.5, 22, 5.6] }),
    T('roomNo', 0, 316, 391.5, 32),
    tick('admissionType', 0, 195.5, 207.7, 393.1, { eq: 'emergency' }),
    tick('admissionType', 0, 254.9, 266.4, 393.1, { eq: 'planned' }),
    { k: 'expectedStayDays', p: 0, cells: row(160.2, 400.3, 3, 11.8), align: 'right' },
    T('roomType', 0, 257, 406, 90),
    ...COSTS.map(([k, top]) => ({ k, p: 0, cells: row(254.9, top, 8, 11.8), fmt: 'moneyDigits', align: 'right' })),
    // ── Chronic illness (tick + MM / YY) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      tick(k, 0, 372.6, 384.4, CHRONIC_TICKS[i], { present: true }),
      { k, p: 0, cells: [row(490.6, CHRONIC_TICKS[i], 2, 11.2), row(525.6, CHRONIC_TICKS[i], 2, 10.8)], fmt: 'mmyy' },
    ]),
    area('chronicOther', 375, 461.5, 188, 3),

    // ── Hospital details ──
    T('hospitalName', 0, 122, 527.5, 296),
    { k: 'tpaHospitalId', p: 0, cells: row(455.4, 522.0, 9, 12.2) },
    T('hospitalAddress', 0, 122, 536.5, 440),
    T('hospitalCity', 0, 122, 546.5, 178),
    T('hospitalState', 0, 327, 546.5, 136),
    { k: 'hospitalPincode', p: 0, cells: row(490.6, 541.0, 6, 12.4) },
    T('hospitalPhone', 0, 150, 556.8, 160, { clear: [148, 552.3, 164, 5.2] }),
    T('hospitalEmail', 0, 352, 556.8, 210, { upper: false }),
    T('keyContactName', 0, 138, 566.3, 244),
    T('keyContactMobile', 0, 422, 566.3, 126),
    T('doctorQualification', 0, 149, 576.5, 139),
    { k: 'doctorRegNo', p: 0, cells: row(349.2, 571.0, 6, 11.7) },
    T('rxTestDone', 0, 469, 576.5, 94),

    // ── Page 2: doctor declaration + patient declaration ──
    T('doctorName', 1, 138, 46.5, 420),
    T('doctorQualification', 1, 138, 55, 115),
    { k: 'doctorRegNo', p: 1, cells: row(349.2, 49.7, 10, 11.7) },
    T('patientName', 1, 122, 179, 142, { size: 8 }),
    T('patientMobile', 1, 316, 179, 125, { size: 8 }),
  ],
};
