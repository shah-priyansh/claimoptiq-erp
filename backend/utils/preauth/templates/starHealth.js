// Star Health and Allied Insurance — Request for Cashless Hospitalisation,
// 7 pages (652 x 899; page 7 is an A4 KYC addendum, left blank). Mostly
// underline fields drawn as vector lines (text sits 2pt above the line);
// page 5 is an image, measured on a coordinate grid. Insurer name is
// pre-printed. Unique (per the comparison sheet): proposer PAN and CKYC,
// level / grade of surgery, and four extra chronic illnesses (rheumatoid
// arthritis, stroke, liver and kidney disease) — no hyperlipidemia line.
const L = (k, p, lineY, x, w, extra = {}) => ({ k, p, x: x + 2, y: lineY - 2.5, w: w - 4, ...extra });
const box = (x, top, w = 24, h = 14) => [x, top, w, h];
const yesNo = (k, p, top, yesX = 456.4, noX = 534.4) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
// Line-of-treatment "( )" pairs on page 2, by row centre.
const paren = (has, centre) => ({ k: 'lineOfTreatment', p: 1, box: [349, centre - 6, 21, 12], has });

const CHRONIC = [
  ['chronicDiabetes', 269], ['chronicHeart', 285], ['chronicHypertension', 299], ['chronicOsteoarthritis', 313],
  ['chronicAsthma', 327], ['chronicCancer', 340], ['chronicAlcohol', 354], ['chronicHiv', 367],
  ['chronicRheumatoid', 381], ['chronicStroke', 394], ['chronicLiver', 408], ['chronicKidney', 421],
];
const COSTS = [
  ['costRoom', 589, 367], ['costInvestigation', 619, 283], ['costIcu', 645, 173], ['costOt', 673, 167],
  ['costProfessional', 702, 384], ['costMedicines', 731, 401], ['costOther', 757, 237],
  ['costPackage', 782, 301], ['costTotal', 811, 301],
];

module.exports = {
  id: 'star_health',
  label: 'Star Health and Allied Insurance',
  kind: 'insurer',
  match: /\bstar\s*health/i,
  file: 'library/star-health.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'proposerPan', label: 'PAN of Proposer', type: 'text' },
    { key: 'proposerCkyc', label: 'CKYC No. of Proposer', type: 'text', hint: 'If available' },
    { key: 'surgeryGrade', label: 'Level / Grade of Surgery', type: 'text' },
    { key: 'chronicRheumatoid', label: 'Rheumatoid Arthritis (since)', type: 'monthYear' },
    { key: 'chronicStroke', label: 'Cerebrovascular Accident / Stroke (since)', type: 'monthYear' },
    { key: 'chronicLiver', label: 'Liver Disease (since)', type: 'monthYear' },
    { key: 'chronicKidney', label: 'Kidney Disease (since)', type: 'monthYear' },
  ],
  placements: [
    // ── Page 1: insurer / hospital ──
    L('payerPhone', 0, 225, 200, 380),
    L('hospitalName', 0, 275, 200, 380),
    L('hospitalAddress', 0, 295, 200, 380),
    L('rohiniId', 0, 313, 200, 380),
    L('hospitalEmail', 0, 332, 200, 380, { upper: false }),
    // ── Page 1: insured / patient ──
    L('patientName', 0, 375, 200, 380),
    { k: 'gender', p: 0, box: box(230.0, 385, 29.1, 15.3), eq: 'male' },
    { k: 'gender', p: 0, box: box(326.0, 385, 29.1, 15.3), eq: 'female' },
    { k: 'gender', p: 0, box: box(426.5, 385, 29.1, 15.3), eq: 'third' },
    L('ageYears', 0, 423, 263, 93, { fmt: 'age' }),
    L('dob', 0, 446, 263, 93, { fmt: 'dmy' }),
    L('patientMobile', 0, 470, 301, 277),
    L('relativeContact', 0, 496, 301, 277),
    L('insuredCardId', 0, 522, 301, 277),
    L('proposerPan', 0, 563, 90, 133),
    L('proposerCkyc', 0, 563, 301, 179),
    L('policyAndCorporate', 0, 588, 301, 277),
    L('employeeId', 0, 613, 301, 277),
    { k: 'hasOtherInsurance', p: 0, box: box(403.4, 628, 29.1, 15.3), eq: 'yes' },
    { k: 'hasOtherInsurance', p: 0, box: box(466.5, 628, 29.1, 15.3), eq: 'no' },
    L('otherInsurer', 0, 659, 301, 277),
    L('otherInsuranceDetails', 0, 681, 301, 277),
    { k: 'hasFamilyPhysician', p: 0, box: box(403.4, 693, 29.1, 15.3), eq: 'yes' },
    { k: 'hasFamilyPhysician', p: 0, box: box(466.5, 693, 29.1, 15.3), eq: 'no' },
    L('familyPhysicianName', 0, 727, 301, 277),
    L('familyPhysicianContact', 0, 750, 301, 277),
    L('patientAddress', 0, 773, 301, 277),
    L('occupation', 0, 797, 301, 277),

    // ── Page 2: treating doctor / medical ──
    L('doctorName', 1, 145, 362, 212),
    L('doctorContact', 1, 174, 362, 212),
    L('complaints', 1, 202, 362, 212),
    L('clinicalFindings', 1, 231, 362, 212),
    L('ailmentDays', 1, 254, 362, 101),
    L('firstConsultDate', 1, 280, 362, 101, { fmt: 'dmy' }),
    L('pastHistory', 1, 312, 362, 212),
    { k: 'diagnosis', p: 1, x: 200, y: 340, w: 372 },
    L('icd10', 1, 355, 362, 212),
    paren('medical', 389.3), paren('surgical', 403.2), paren('intensive', 417.0),
    paren('investigation', 430.9), paren('nonAllopathic', 444.7),
    { k: 'investigationDetails', p: 1, x: 345, y: 488, w: 227 },
    L('drugRoute', 1, 519, 414, 161, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    { k: 'surgeryName', p: 1, x: 232, y: 541, w: 340 },
    L('icd10Pcs', 1, 559, 414, 161),
    L('otherTreatment', 1, 587, 362, 212),
    L('injuryCause', 1, 615, 362, 212),
    ...yesNo('isRta', 1, 659),
    { k: 'injuryDate', p: 1, x: 459, y: 684, w: 97, fmt: 'dmy' },
    ...yesNo('reportedToPolice', 1, 688),
    { k: 'firNo', p: 1, x: 459, y: 712.5, w: 97 },
    ...yesNo('substanceAbuse', 1, 730),
    ...yesNo('substanceTest', 1, 750.5),
    L('expectedDelivery', 1, 803, 291, 115, { fmt: 'dmy' }),

    // ── Page 3: admission, chronic illness, cost estimate ──
    L('admitDate', 2, 174, 411, 161, { fmt: 'dmy' }),
    L('admitTime', 2, 204, 411, 161),
    { k: 'admissionType', p: 2, box: box(407.0, 217, 27.8, 14), eq: 'emergency' },
    { k: 'admissionType', p: 2, box: box(501.0, 217, 29, 14), eq: 'planned' },
    ...CHRONIC.map(([k, y]) => L(k, 2, y, 351, 221, { fmt: 'my' })),
    L('chronicOther', 2, 436, 350, 221),
    L('expectedStayDays', 2, 482, 286, 122),
    L('surgeryGrade', 2, 508, 286, 122),
    L('icuDays', 2, 533, 286, 122),
    L('roomType', 2, 561, 286, 286),
    ...COSTS.map(([k, y, x]) => L(k, 2, y, x, 572 - x, { fmt: 'money' })),

    // ── Page 4: doctor declaration ──
    L('doctorName', 3, 208, 301, 229),
    L('doctorQualification', 3, 232, 301, 229),
    L('doctorRegNo', 3, 260, 301, 229),

    // ── Page 5: authorisation + patient declaration (image page) ──
    { k: 'hospitalName', p: 4, x: 199, y: 452, w: 176 },
    { k: 'admitDate', p: 4, x: 402, y: 452, w: 48, fmt: 'dmy', size: 8 },
    { k: 'patientName', p: 4, x: 243, y: 560, w: 202 },
    { k: 'patientMobile', p: 4, x: 243, y: 581, w: 202 },
    { k: 'email', p: 4, x: 243, y: 609, w: 202, upper: false },
  ],
};
