// Paramount Health Services & Insurance TPA — standard IRDAI Part-C, 5 pages
// (US letter). Underlines and checkboxes are drawn as thin filled rules (a
// checkbox = a top and a bottom rule); positions come from those rules and
// the label text. TPA name, toll-free phone and fax are pre-printed; grey
// "DD/MM/YYYY" / "HH:MM" placeholders are whited out before writing.
// No form-specific fields.
const L = (k, p, ruleY, x, w, extra = {}) => ({ k, p, x: x + 2, y: ruleY - 2.5, w: w - 4, ...extra });
// Checkbox from its top/bottom rules: x range + top rule y + bottom rule y.
const cb = (x0, x1, top, bot) => [x0, top, x1 - x0, bot - top];
const yesNo = (k, p, top, bot, yes, no) => [
  { k, p, box: cb(yes[0], yes[1], top, bot), eq: 'yes' },
  { k, p, box: cb(no[0], no[1], top, bot), eq: 'no' },
];
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [244, y - 9, 14, 11], has });

const CHRONIC = ['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
  'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'];
const CHRONIC_RULES = [189, 212, 235, 258, 281, 304, 327, 350, 373];
const COSTS = ['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal'];
const COST_RULES = [506, 532, 559, 585, 611, 636, 662, 688, 714];

module.exports = {
  id: 'paramount',
  label: 'Paramount Health Services TPA',
  kind: 'tpa',
  match: /paramount/i,
  file: 'library/paramount.pdf', // same file the TPA master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital ──
    L('hospitalName', 0, 189, 182, 374),
    L('hospitalAddress', 0, 218, 135, 421),
    L('rohiniId', 0, 236, 135, 421),
    L('hospitalEmail', 0, 254, 135, 421, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 298, 182, 374),
    { k: 'gender', p: 0, box: cb(136, 183, 312, 325), eq: 'male' },
    { k: 'gender', p: 0, box: cb(273, 319, 312, 325), eq: 'female' },
    { k: 'gender', p: 0, box: cb(399, 434, 312, 325), eq: 'third' },
    { k: 'ageYears', p: 0, x: 205, y: 350, w: 24 },
    { k: 'ageMonths', p: 0, x: 292, y: 350, w: 26 },
    { k: 'dob', p: 0, x: 287, y: 376, w: 70, fmt: 'dmy', clear: [285, 364, 74, 15] },
    L('patientMobile', 0, 404, 182, 374),
    L('relativeContact', 0, 430, 229, 327),
    L('insuredCardId', 0, 457, 182, 374),
    L('policyAndCorporate', 0, 483, 229, 327),
    L('employeeId', 0, 510, 182, 374),
    ...yesNo('hasOtherInsurance', 0, 523, 539, [365, 400], [434, 469]),
    L('otherInsurer', 0, 565, 182, 374),
    L('otherInsuranceDetails', 0, 591, 182, 374),
    ...yesNo('hasFamilyPhysician', 0, 605, 620, [319, 365], [399, 434]),
    L('familyPhysicianName', 0, 647, 229, 327),
    L('familyPhysicianContact', 0, 673, 229, 327),
    L('patientAddress', 0, 700, 229, 327),
    L('occupation', 0, 726, 229, 327),

    // ── Page 2: treating doctor ──
    L('doctorName', 1, 59, 229, 327),
    L('doctorContact', 1, 85, 182, 374),
    L('complaints', 1, 112, 319, 237),
    L('clinicalFindings', 1, 138, 182, 374),
    L('ailmentDays', 1, 165, 273, 46),
    { k: 'firstConsultDate', p: 1, x: 381, y: 183, w: 70, fmt: 'dmy', clear: [379, 171, 74, 15] },
    L('pastHistory', 1, 198, 273, 283),
    L('diagnosis', 1, 225, 182, 374),
    L('icd10', 1, 248, 182, 374),
    paren('medical', 287), paren('surgical', 300), paren('intensive', 313), paren('investigation', 326), paren('nonAllopathic', 339),
    L('investigationDetails', 1, 366, 364, 192),
    L('drugRoute', 1, 393, 229, 327, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 415, 229, 327),
    L('icd10Pcs', 1, 435, 229, 327),
    L('otherTreatment', 1, 461, 229, 327),
    L('injuryCause', 1, 488, 182, 374),
    ...yesNo('isRta', 1, 527, 541, [399, 434], [469, 506]),
    { k: 'injuryDate', p: 1, x: 443, y: 561, w: 70, fmt: 'dmy', clear: [439, 549, 80, 15] },
    ...yesNo('reportedToPolice', 1, 571, 585, [399, 434], [469, 506]),
    { k: 'firNo', p: 1, x: 136, y: 605, w: 240 },
    ...yesNo('substanceAbuse', 1, 615, 628, [399, 434], [469, 506]),
    ...yesNo('substanceTest', 1, 637, 650, [399, 434], [469, 506]),
    { k: 'matG', p: 1, cells: { x: 183, top: 667, h: 13, pitch: 47, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 273, top: 667, h: 13, pitch: 46, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 365, top: 667, h: 13, pitch: 35, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 434, top: 667, h: 13, pitch: 35, n: 1 } },
    { k: 'expectedDelivery', p: 1, x: 359, y: 703, w: 70, fmt: 'dmy', clear: [355, 693, 78, 15] },

    // ── Page 3: admission, chronic illness, cost estimate ──
    { k: 'admitDate', p: 2, x: 380, y: 69, w: 70, fmt: 'dmy', clear: [376, 57, 78, 15] },
    { k: 'admitTime', p: 2, x: 398, y: 98, w: 40, clear: [390, 86, 52, 15] },
    { k: 'admissionType', p: 2, box: cb(365, 400, 114, 130), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: cb(469, 506, 114, 130), eq: 'planned' },
    ...CHRONIC.map((k, i) => L(k, 2, CHRONIC_RULES[i], 229, 327, { fmt: 'my' })),
    L('chronicOther', 2, 396, 229, 327),
    L('expectedStayDays', 2, 427, 319, 150),
    L('icuDays', 2, 453, 319, 150),
    { k: 'roomType', p: 2, x: 120, y: 478, w: 300 },
    ...COSTS.map((k, i) => L(k, 2, COST_RULES[i], 364, 192, { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    L('doctorName', 3, 112, 229, 327),
    L('doctorQualification', 3, 130, 229, 327),
    L('doctorRegNo', 3, 149, 229, 327),

    // ── Page 5: patient declaration (no rules — text after the labels) ──
    { k: 'patientName', p: 4, x: 190, y: 310, w: 360 },
    { k: 'patientMobile', p: 4, x: 155, y: 331, w: 155 },
    { k: 'email', p: 4, x: 405, y: 331, w: 150, upper: false },
  ],
};
