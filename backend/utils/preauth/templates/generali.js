// Generali Central (formerly Future Generali) — Pre-Authorization / Claim
// Form for Cashless Facility, 2 pages (A4). Vector underline rules and 8pt
// tick boxes; text sits 2pt above each rule. Chronic illness is a table with
// Yes / No tick cells and a duration column; costs are a ruled table on
// page 2. Form-specific: LMP date.
const L = (k, p, ruleY, x, w, extra = {}) => ({ k, p, x: x + 2, y: ruleY - 2, w: w - 4, ...extra });
const box = (x, top) => [x, top, 8, 8];
const yesNo = (k, p, top, yesX, noX, noTop = top) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, noTop), eq: 'no' },
];
// Cost table cell: amount written above the row's bottom rule.
const cost = (k, ruleY, x, w) => ({ k, p: 1, x: x + 3, y: ruleY - 3, w: w - 6, fmt: 'money' });

// [key, row top] — the "Yes" tick cell is at x 237.9, duration column from x 311.
const CHRONIC = [
  ['chronicHypertension', 592.3], ['chronicHyperlipidemia', 606.9], ['chronicCancer', 621.5],
  ['chronicOsteoarthritis', 636.1], ['chronicDiabetes', 650.6], ['chronicHeart', 665.1],
  ['chronicAsthma', 679.7], ['chronicOther', 708.8], ['chronicHiv', 738.0], ['chronicAlcohol', 752.5],
];

module.exports = {
  id: 'generali',
  label: 'Generali Central Insurance',
  kind: 'insurer',
  match: /generali/i,
  file: 'library/generali-central.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'lmpDate', label: 'LMP Date (maternity)', type: 'date' },
  ],
  placements: [
    // ── Page 1: insured / patient ──
    L('patientName', 0, 143, 128, 224),
    L('insuredCardId', 0, 143, 403, 127),
    { k: 'gender', p: 0, box: box(108.9, 149.3), eq: 'male' },
    { k: 'gender', p: 0, box: box(142.9, 149.8), eq: 'female' },
    L('ageYears', 0, 157, 196, 28),
    L('dob', 0, 157, 261, 42, { fmt: 'dmy', size: 7.5 }),
    L('policyNo', 0, 157, 338, 178),
    L('patientMobile', 0, 172, 179, 88),
    L('employeeId', 0, 172, 310, 65),
    L('corporateName', 0, 172, 431, 100),
    ...yesNo('hasOtherInsurance', 0, 177.6, 286.7, 321.7),
    L('otherInsurer', 0, 200, 141, 176),
    L('otherInsuranceDetails', 0, 200, 351, 164),
    ...yesNo('hasFamilyPhysician', 0, 221.1, 178.8, 205.4),
    L('familyPhysicianName', 0, 229, 316, 104),
    L('familyPhysicianContact', 0, 229, 461, 62),
    // ── Page 1: treating doctor / hospital ──
    L('hospitalName', 0, 257, 152, 220),
    L('hospitalCity', 0, 257, 391, 144),
    { k: 'admissionType', p: 0, box: box(159.1, 264.4), eq: 'emergency' },
    { k: 'admissionType', p: 0, box: box(208.5, 264.4), eq: 'planned' },
    L('admitDate', 0, 271, 341, 78, { fmt: 'dmy' }),
    L('admitTime', 0, 271, 483, 51),
    { k: 'expectedStayDays', p: 0, x: 165, y: 285, w: 12 },
    L('doctorName', 0, 286, 289, 116),
    L('doctorContact', 0, 286, 444, 89),
    { k: 'complaints', p: 0, x: 262, y: 298, w: 250, lines: 2, lh: 14 },
    L('clinicalFindings', 0, 328, 165, 359),
    // Duration has blanks for years / months / days; the claim keeps days.
    { k: 'ailmentDays', p: 0, x: 280, y: 341, w: 20 },
    L('firstConsultDate', 0, 342, 444, 84, { fmt: 'dmy' }),
    L('pastHistory', 0, 356, 203, 308),
    L('diagnosis', 0, 370, 152, 247),
    L('icd10', 0, 370, 434, 96),
    { k: 'lineOfTreatment', p: 0, box: box(248.4, 376.2), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(290.6, 376.2), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(331.4, 376.7), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(376.7, 377.2), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(435.5, 377.7), has: 'nonAllopathic' },
    { k: 'investigationDetails', p: 0, x: 279, y: 396, w: 234, lines: 2, lh: 15 },
    L('drugRoute', 0, 427, 177, 92, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 0, 427, 364, 154),
    L('icd10Pcs', 0, 441, 395, 131),
    L('otherTreatment', 0, 455, 193, 339),
    { k: 'isRta', p: 0, box: box(169.3, 461.4), eq: 'yes' },
    L('injuryDate', 0, 469, 388, 145, { fmt: 'dmy' }),
    { k: 'injuryCause', p: 0, x: 151, y: 482, w: 380, lines: 2, lh: 14 },
    // ── Page 1: accident / maternity ──
    ...yesNo('substanceAbuse', 0, 504.0, 324.2, 349.4, 505.0),
    ...yesNo('substanceTest', 0, 519.2, 188.1, 216.7, 519.7),
    ...yesNo('reportedToPolice', 0, 519.7, 319.3, 347.9),
    L('firNo', 0, 527, 435, 93),
    { k: 'matG', p: 0, x: 156, y: 541.5, w: 16 },
    { k: 'matP', p: 0, x: 182, y: 541.5, w: 16 },
    { k: 'matL', p: 0, x: 209, y: 541.5, w: 16 },
    { k: 'matA', p: 0, x: 236, y: 541.5, w: 16 },
    L('lmpDate', 0, 541, 294, 71, { fmt: 'dmy' }),
    L('expectedDelivery', 0, 541, 443, 88, { fmt: 'dmy' }),
    // ── Page 1: chronic illness (tick "Yes" + since month / year) ──
    ...CHRONIC.flatMap(([k, top]) => [
      { k, p: 0, box: [237.9, top, 22, 14], present: true },
      { k, p: 0, x: 315, y: top + 10.5, w: 222, fmt: k === 'chronicOther' ? undefined : 'my' },
    ]),

    // ── Page 2: cost estimate ──
    cost('costRoom', 122, 263, 74),
    cost('costIcu', 136, 263, 74),
    cost('costProfessional', 165, 263, 74),
    cost('costOt', 178, 263, 74),
    cost('costPackage', 191, 263, 74),
    cost('costInvestigation', 122, 475, 64),
    cost('costMedicines', 136, 475, 64),
    cost('costOther', 165, 475, 64),
    L('costTotal', 1, 208, 222, 129, { fmt: 'money' }),
    L('roomType', 1, 208, 444, 85),
    // ── Page 2: doctor declaration ──
    L('doctorName', 1, 262, 184, 189),
    L('doctorQualification', 1, 262, 420, 112),
    L('doctorRegNo', 1, 278, 214, 125),
    // ── Page 2: insured consent + patient declaration ──
    L('patientName', 1, 369, 142, 188),
    L('email', 1, 383, 139, 191, { upper: false }),
    L('patientMobile', 1, 383, 401, 131),
    L('patientName', 1, 549, 163, 95, { size: 7.5 }),
    L('patientMobile', 1, 549, 296, 71),
  ],
};
