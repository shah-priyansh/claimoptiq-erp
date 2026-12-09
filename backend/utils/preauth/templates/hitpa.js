// Health Insurance TPA of India (HITPA) — standard Part-C (Revised), 4 pages
// (A4). A scan with no text layer; positions were read off a 10pt grid. The
// blanks are dotted leaders, so values sit just above the dots. HITPA's own
// name and numbers are pre-printed; it asks for the insurance company.
// No form-specific fields.
const T = (k, p, y, x, w, extra = {}) => ({ k, p, x, y: y - 1, w, ...extra });
const yesNo = (k, p, yes, no) => [{ k, p, box: yes, eq: 'yes' }, { k, p, box: no, eq: 'no' }];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [234, y - 9, 30, 10], has });
const cell = (x) => ({ x, top: 757, h: 11, pitch: 23, n: 1 });

const CHRONIC = [
  ['chronicDiabetes', 148], ['chronicHeart', 165], ['chronicHypertension', 182], ['chronicHyperlipidemia', 199],
  ['chronicOsteoarthritis', 216], ['chronicAsthma', 234], ['chronicCancer', 251], ['chronicAlcohol', 268], ['chronicHiv', 285],
];
const COSTS = [
  ['costRoom', 393, 360], ['costInvestigation', 413, 270], ['costIcu', 433, 120], ['costOt', 454, 115],
  ['costProfessional', 474, 380], ['costMedicines', 495, 400], ['costOther', 537, 205],
  ['costPackage', 557, 290], ['costTotal', 577, 260],
];

module.exports = {
  id: 'hitpa',
  label: 'Health Insurance TPA of India',
  kind: 'tpa',
  match: /health\s*insurance\s*tpa\s*of\s*india|\bhitpa\b/i,
  file: 'library/health-insurance-tpa.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: insurer / hospital ──
    T('insurerName', 0, 146, 205, 350),
    T('hospitalName', 0, 222, 145, 410),
    T('hospitalAddress', 0, 247, 120, 435, { size: 8 }),
    T('rohiniId', 0, 272, 125, 430),
    T('hospitalEmail', 0, 298, 123, 430, { upper: false }),
    // ── Page 1: insured / patient ──
    T('patientName', 0, 348, 152, 400),
    { k: 'gender', p: 0, box: [148, 366, 32, 12], eq: 'male' },
    { k: 'gender', p: 0, box: [221, 366, 33, 12], eq: 'female' },
    { k: 'gender', p: 0, box: [311, 366, 30, 12], eq: 'third' },
    T('ageYears', 0, 400, 110, 190, { fmt: 'age' }),
    T('dob', 0, 425, 160, 140, { fmt: 'dmy' }),
    T('patientMobile', 0, 451, 135, 420),
    T('relativeContact', 0, 476, 232, 320),
    T('insuredCardId', 0, 500, 170, 385),
    T('policyAndCorporate', 0, 526, 220, 335),
    T('employeeId', 0, 552, 112, 440),
    ...yesNo('hasOtherInsurance', 0, [343, 570, 21, 12], [418, 570, 22, 12]),
    T('otherInsurer', 0, 605, 148, 330),
    T('otherInsuranceDetails', 0, 630, 128, 350),
    ...yesNo('hasFamilyPhysician', 0, [290, 648, 24, 12], [377, 648, 22, 12]),
    T('familyPhysicianName', 0, 681, 192, 360),
    T('familyPhysicianContact', 0, 706, 162, 390),
    T('patientAddress', 0, 732, 225, 330, { size: 8 }),
    T('occupation', 0, 757, 198, 355),

    // ── Page 2: treating doctor ──
    T('doctorName', 1, 68, 190, 365),
    T('doctorContact', 1, 89, 132, 420),
    T('complaints', 1, 109, 298, 255, { size: 8 }),
    T('clinicalFindings', 1, 193, 85, 375),
    T('ailmentDays', 1, 270, 210, 70),
    T('firstConsultDate', 1, 290, 192, 360, { fmt: 'dmy' }),
    T('pastHistory', 1, 311, 245, 310),
    T('diagnosis', 1, 332, 155, 400),
    T('icd10', 1, 352, 130, 420),
    paren('medical', 394), paren('surgical', 414), paren('intensive', 434), paren('investigation', 454), paren('nonAllopathic', 474),
    T('investigationDetails', 1, 497, 340, 215, { size: 8 }),
    T('drugRoute', 1, 516, 228, 325, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    T('surgeryName', 1, 537, 190, 365),
    T('icd10Pcs', 1, 557, 177, 375),
    T('otherTreatment', 1, 577, 210, 345),
    T('injuryCause', 1, 597, 152, 400),
    // ── Page 2: accident / maternity ──
    ...yesNo('isRta', 1, [252, 632, 21, 10], [351, 632, 22, 10]),
    T('injuryDate', 1, 659, 165, 230, { fmt: 'dmy' }),
    ...yesNo('reportedToPolice', 1, [256, 673, 22, 10], [355, 673, 21, 10]),
    T('firNo', 1, 701, 140, 150),
    ...yesNo('substanceAbuse', 1, [410, 715, 22, 10], [481, 715, 29, 10]),
    ...yesNo('substanceTest', 1, [410, 736, 22, 10], [481, 736, 29, 10]),
    { k: 'matG', p: 1, cells: cell(286) },
    { k: 'matP', p: 1, cells: cell(351) },
    { k: 'matL', p: 1, cells: cell(408) },
    { k: 'matA', p: 1, cells: cell(476) },
    T('expectedDelivery', 1, 784, 240, 200, { fmt: 'dmy' }),

    // ── Page 3: admission, chronic illness, cost estimate, doctor declaration ──
    T('admitDate', 2, 64, 145, 230, { fmt: 'dmy' }),
    T('admitTime', 2, 85, 145, 230),
    { k: 'admissionType', p: 2, box: [403, 98, 20, 12], eq: 'emergency' },
    { k: 'admissionType', p: 2, box: [465, 98, 26, 12], eq: 'planned' },
    ...CHRONIC.map(([k, y]) => T(k, 2, y - 1, 330, 150, { fmt: 'my', size: 8 })),
    T('chronicOther', 2, 303, 200, 290, { size: 8 }),
    T('expectedStayDays', 2, 330, 260, 200),
    T('icuDays', 2, 351, 120, 340),
    T('roomType', 2, 372, 115, 440),
    ...COSTS.map(([k, y, x]) => T(k, 2, y, x, 150, { fmt: 'money' })),
    T('doctorName', 2, 649, 200, 355),
    T('doctorQualification', 2, 669, 125, 430),
    T('doctorRegNo', 2, 689, 220, 335),

    // ── Page 4: patient declaration ──
    T('patientName', 3, 346, 70, 450),
    T('patientMobile', 3, 362, 140, 160),
    T('email', 3, 362, 425, 130, { upper: false, size: 8 }),
  ],
};
