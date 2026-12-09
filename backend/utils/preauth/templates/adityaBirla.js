// Aditya Birla Health Insurance — Activ Care Part-C (Revised), 4 pages (A4).
// Mostly typed underscore lines (text sits 2.5pt above the label baseline),
// plus 12.4pt date / checkbox boxes at a 12.36pt pitch and 14.2pt phone boxes.
// Insurer name and toll-free number are pre-printed. The proposed line of
// treatment is a list of underlines, so the chosen ones get a tick on theirs.
const L = (k, p, y, x, w, extra = {}) => ({ k, p, x, y: y - 2.5, w, ...extra });
const row = (x, top, n, pitch = 12.36, h = 14.7) => ({ x, top, h, pitch, cw: 12.4, n });
const box = (x, top) => [x, top, 12.4, 14.7];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
const treat = (has, y, x) => ({ k: 'lineOfTreatment', p: 1, box: [x, y - 12, 16, 12], has });

const CHRONIC = [
  ['chronicDiabetes', 540, 113.2], ['chronicHeart', 558, 126.0], ['chronicHypertension', 578, 126.0],
  ['chronicHyperlipidemia', 597, 133.1], ['chronicOsteoarthritis', 615, 124.6], ['chronicAsthma', 634, 169.9],
  ['chronicCancer', 653, 100.5], ['chronicAlcohol', 672, 148.7], ['chronicHiv', 692, 195.4],
];

module.exports = {
  id: 'aditya_birla',
  label: 'Aditya Birla Health Insurance',
  kind: 'insurer',
  match: /aditya\s*birla/i,
  file: 'library/aditya-birla.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    L('hospitalName', 0, 192, 126, 455),
    L('hospitalAddress', 0, 211, 92, 490, { lines: 2, lh: 19 }),
    L('rohiniId', 0, 249, 95, 485),
    L('hospitalEmail', 0, 268, 92, 488, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 316, 137, 445),
    { k: 'gender', p: 0, box: box(89.4, 321), eq: 'male' },
    { k: 'gender', p: 0, box: box(134.2, 321), eq: 'female' },
    { k: 'gender', p: 0, box: box(184.1, 321), eq: 'third' },
    L('ageYears', 0, 335, 302, 80, { fmt: 'age', clear: [300, 322, 82, 12] }),
    { k: 'dob', p: 0, cells: row(457.0, 322, 8), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(118.6, 341, 10, 14.23, 16.9) },
    { k: 'relativeContact', p: 0, cells: row(421.9, 341, 10, 14.23, 16.9) },
    L('insuredCardId', 0, 373, 148, 100),
    L('policyAndCorporate', 0, 392, 188, 395),
    L('employeeId', 0, 411, 108, 100),
    ...yesNo('hasOtherInsurance', 0, 417, 290.4, 332.3),
    L('otherInsurer', 0, 449, 127, 455),
    L('otherInsuranceDetails', 0, 468, 115, 467),
    ...yesNo('hasFamilyPhysician', 0, 475, 180.4, 222.2),
    L('familyPhysicianName', 0, 505, 171, 410),
    L('familyPhysicianContact', 0, 524, 146, 436),
    L('patientAddress', 0, 543, 188, 395),
    L('occupation', 0, 581, 172, 410),
    // ── Page 1: treating doctor ──
    L('doctorName', 0, 639, 166, 416),
    L('doctorContact', 0, 658, 122, 100),
    L('complaints', 0, 677, 257, 325),
    L('clinicalFindings', 0, 696, 155, 427),
    L('ailmentDays', 0, 715, 181, 50),
    { k: 'firstConsultDate', p: 0, cells: row(169.7, 723, 8), fmt: 'dmyDigits' },
    L('pastHistory', 0, 760, 212, 370),
    L('diagnosis', 0, 779, 139, 443),
    L('icd10', 0, 798, 120, 462),

    // ── Page 2: treatment / accident / maternity ──
    treat('medical', 57, 155), treat('surgical', 76, 157), treat('intensive', 95, 127),
    treat('investigation', 113, 124), treat('nonAllopathic', 132, 170),
    L('investigationDetails', 1, 151, 286, 296),
    L('drugRoute', 1, 170, 182, 400, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 189, 162, 420),
    L('icd10Pcs', 1, 208, 132, 450),
    L('otherTreatment', 1, 227, 186, 396),
    L('injuryCause', 1, 246, 137, 445),
    ...yesNo('isRta', 1, 272, 123.0, 164.9),
    { k: 'injuryDate', p: 1, cells: row(123.7, 290, 8), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 1, 309, 161.3, 203.2),
    L('firNo', 1, 341, 103, 100),
    ...yesNo('substanceAbuse', 1, 348, 244.3, 286.2),
    ...yesNo('substanceTest', 1, 385, 289.7, 331.6),
    { k: 'matG', p: 1, cells: row(134.6, 405, 1) },
    { k: 'matP', p: 1, cells: row(175.5, 405, 1) },
    { k: 'matL', p: 1, cells: row(216.4, 405, 1) },
    { k: 'matA', p: 1, cells: row(257.3, 405, 1) },
    { k: 'expectedDelivery', p: 1, cells: row(176.6, 424, 8), fmt: 'dmyDigits' },
    // ── Page 2: admission + chronic illness ──
    { k: 'admitDate', p: 1, cells: row(134.5, 464, 8), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: row(134.5, 482, 4), fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(290.4, 499), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(347.6, 499), eq: 'planned' },
    ...CHRONIC.map(([k, top, x]) => ({ k, p: 1, cells: row(x, top, 4), fmt: 'mmyy' })),
    L('chronicOther', 1, 722, 236, 346),
    L('expectedStayDays', 1, 741, 216, 72),
    L('icuDays', 1, 760, 105, 72),
    L('roomType', 1, 779, 103, 200),
    L('costRoom', 1, 797, 289, 170, { fmt: 'money' }),
    L('costInvestigation', 1, 816, 220, 170, { fmt: 'money' }),

    // ── Page 3: rest of cost estimate ──
    L('costIcu', 2, 38, 101, 170, { fmt: 'money' }),
    L('costOt', 2, 57, 101, 170, { fmt: 'money' }),
    L('costProfessional', 2, 76, 312, 170, { fmt: 'money' }),
    L('costMedicines', 2, 95, 335, 170, { fmt: 'money' }),
    L('costOther', 2, 113, 170, 170, { fmt: 'money' }),
    L('costPackage', 2, 132, 230, 170, { fmt: 'money' }),
    L('costTotal', 2, 151, 217, 170, { fmt: 'money' }),
    // ── Page 3: doctor + patient declaration ──
    L('doctorName', 2, 228, 166, 416),
    L('doctorQualification', 2, 247, 109, 470),
    L('doctorRegNo', 2, 266, 198, 384),
    L('patientName', 2, 637, 161, 420),
    L('patientMobile', 2, 656, 122, 130),
    L('email', 2, 656, 349, 230, { upper: false }),
  ],
};
