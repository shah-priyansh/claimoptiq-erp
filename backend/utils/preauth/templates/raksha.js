// Raksha Health Insurance TPA — standard Part-C (Revised), 6 pages (letter;
// pages 3 and 5 are legal length). Blanks are printed runs of dashes, so a
// value whites out its dash run and is written on the label's baseline;
// grey "DD/MM/YYYY" / "(HH:MM)" hints are whited out the same way. Tick
// boxes sit just before the option word (just after it for emergency /
// planned). The family physician's name has no room (the next label
// follows straight on), so it is left for the hospital. No form-specific fields.
const D = (k, p, y, x, w, extra = {}) => ({ k, p, x: x + 1, y: y - 1, w: w - 2, clear: [x, y - 8.5, w, 10.5], ...extra });
const T = (k, p, y, x, w, extra = {}) => ({ k, p, x, y: y - 1, w, ...extra });
const yesNo = (k, p, yes, no) => [{ k, p, box: yes, eq: 'yes' }, { k, p, box: no, eq: 'no' }];
const big = (x, top) => [x, top, 31, 16];
const small = (x, top) => [x, top, 18, 10];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [272, y - 8, 13, 9], has });

const CHRONIC = [
  ['chronicDiabetes', 215], ['chronicHeart', 226], ['chronicHypertension', 238], ['chronicHyperlipidemia', 249],
  ['chronicOsteoarthritis', 261], ['chronicAsthma', 272], ['chronicCancer', 283], ['chronicAlcohol', 294], ['chronicHiv', 305],
];
const COSTS = [
  ['costRoom', 407, 459], ['costInvestigation', 430, 455], ['costIcu', 453, 456], ['costOt', 475, 456],
  ['costProfessional', 498, 464], ['costMedicines', 529, 480], ['costOther', 552, 460],
  ['costPackage', 574, 460], ['costTotal', 597, 460],
];

module.exports = {
  id: 'raksha',
  label: 'Raksha TPA',
  kind: 'tpa',
  match: /raksha/i,
  file: 'library/raksha.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: TPA / hospital (no blanks printed; value after the label) ──
    T('payerName', 0, 197, 280, 285),
    T('payerPhone', 0, 218, 280, 285),
    T('hospitalName', 0, 260, 250, 315),
    D('hospitalAddress', 0, 280, 183, 380, { size: 8 }),
    D('rohiniId', 0, 291, 198, 360, { size: 8 }),
    D('hospitalEmail', 0, 303, 199, 360, { size: 8, upper: false }),
    // ── Page 1: insured / patient ──
    D('patientName', 0, 352, 217, 345),
    { k: 'gender', p: 0, box: big(214.6, 361.0), eq: 'male' },
    { k: 'gender', p: 0, box: big(313.7, 361.0), eq: 'female' },
    { k: 'gender', p: 0, box: big(394.6, 361.0), eq: 'third' },
    T('ageYears', 0, 395, 395, 150, { fmt: 'age' }),
    T('dob', 0, 416, 314, 74, { fmt: 'dmy', clear: [310, 405, 82, 13] }),
    D('patientMobile', 0, 437, 200, 360),
    D('relativeContact', 0, 458, 295, 265),
    D('insuredCardId', 0, 479, 238, 325),
    D('policyAndCorporate', 0, 499, 282, 280),
    D('employeeId', 0, 520, 189, 370),
    ...yesNo('hasOtherInsurance', 0, [452, 533, 9, 9], [471, 533, 9, 9]),
    D('otherInsurer', 0, 562, 244, 320),
    D('otherInsuranceDetails', 0, 585, 231, 330),
    ...yesNo('hasFamilyPhysician', 0, big(282.2, 591.5), big(388.3, 591.5)),
    D('familyPhysicianContact', 0, 627, 385, 175),
    D('patientAddress', 0, 648, 284, 280, { size: 8 }),
    D('occupation', 0, 670, 262, 300),

    // ── Page 2: treating doctor ──
    D('doctorName', 1, 128, 253, 310),
    D('doctorContact', 1, 148, 200, 360),
    D('complaints', 1, 168, 357, 205, { size: 7.5 }),
    D('clinicalFindings', 1, 182, 248, 315),
    T('ailmentDays', 1, 202, 300, 40, { clear: [272, 193.5, 85, 10.5] }),
    T('firstConsultDate', 1, 225, 302, 70, { fmt: 'dmy', clear: [298, 214, 77, 13] }),
    D('pastHistory', 1, 235, 314, 250),
    D('diagnosis', 1, 256, 222, 340),
    D('icd10', 1, 277, 212, 350),
    paren('medical', 319), paren('surgical', 329), paren('intensive', 340), paren('investigation', 350), paren('nonAllopathic', 361),
    D('investigationDetails', 1, 382, 391, 170, { size: 7.5 }),
    D('drugRoute', 1, 403, 289, 270, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    D('surgeryName', 1, 424, 245, 315),
    D('icd10Pcs', 1, 444, 235, 325),
    D('otherTreatment', 1, 465, 271, 290),
    D('injuryCause', 1, 487, 222, 340),
    // ── Page 2: accident / maternity ──
    ...yesNo('isRta', 1, [250.2, 514.1, 36, 13], [356.2, 514.1, 36, 13]),
    T('injuryDate', 1, 553, 268, 70, { fmt: 'dmy', clear: [264, 542, 77, 13] }),
    ...yesNo('reportedToPolice', 1, [242.6, 563.2, 36, 13], [356.2, 565.3, 36, 13]),
    D('firNo', 1, 602, 191, 370),
    ...yesNo('substanceAbuse', 1, small(452.4, 625.9), [494.2, 625.9, 16, 10]),
    ...yesNo('substanceTest', 1, small(450.0, 653.4), [493.4, 652.7, 16, 10]),
    { k: 'matG', p: 1, cells: { x: 279.5, top: 700.7, h: 10, pitch: 18, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 329.6, top: 700.7, h: 10, pitch: 18, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 382.7, top: 700.7, h: 10, pitch: 18, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 422.5, top: 700.7, h: 10, pitch: 18, n: 1 } },
    T('expectedDelivery', 1, 737, 329, 62, { fmt: 'dmy', clear: [325, 726, 68, 13] }),

    // ── Page 3: admission, chronic illness, cost estimate ──
    T('admitDate', 2, 125, 398, 80, { fmt: 'dmy', clear: [394, 114, 90, 13] }),
    T('admitTime', 2, 148, 398, 40, { clear: [394, 137, 50, 13] }),
    { k: 'admissionType', p: 2, box: [448.2, 153.7, 25, 13], eq: 'emergency' },
    { k: 'admissionType', p: 2, box: [512.8, 152.2, 25, 14], eq: 'planned' },
    ...CHRONIC.map(([k, y]) => D(k, 2, y, 420, 132, { fmt: 'my', size: 7.5 })),
    D('chronicOther', 2, 317, 295, 257, { size: 7.5 }),
    D('expectedStayDays', 2, 339, 312, 150),
    D('icuDays', 2, 360, 174, 290),
    T('roomType', 2, 385, 180, 300),
    ...COSTS.map(([k, y, x]) => D(k, 2, y, x, 105, { fmt: 'money' })),

    // ── Page 4: doctor declaration (no blanks printed) ──
    T('doctorName', 3, 159, 300, 260, { size: 8 }),
    T('doctorQualification', 3, 171, 300, 260, { size: 8 }),
    T('doctorRegNo', 3, 181, 300, 260, { size: 8 }),

    // ── Page 5: patient declaration ──
    D('patientName', 4, 497, 261, 270),
    D('patientMobile', 4, 519, 210, 140),
    T('email', 4, 519, 448, 110, { upper: false, size: 7.5 }),
  ],
};
