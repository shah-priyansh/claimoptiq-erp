// Go Digit General Insurance — Cashless Pre-Auth Request Form, 4 pages (A4).
// Vector underline rules, ~10pt checkboxes and 8-cell DDMMYYYY date rows
// (4-cell HHMM for time); text sits 2pt above each rule. The hospital block
// at the top has no rules, so it is placed after the labels. Insurer name
// isn't asked for. No form-specific fields.
const L = (k, p, ruleY, x, w, extra = {}) => ({ k, p, x: x + 2, y: ruleY - 2, w: w - 4, ...extra });
const box = (x, top) => [x, top, 10, 10];
const yesNo = (k, p, top, yesX, noX) => [
  { k, p, box: box(yesX, top), eq: 'yes' },
  { k, p, box: box(noX, top), eq: 'no' },
];
const date = (x, top) => ({ x, top, h: 9, pitch: 11.08, n: 8 });
const paren = (has, y) => ({ k: 'lineOfTreatment', p: 1, box: [228, y - 9, 14, 10], has });

const CHRONIC = ['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia',
  'chronicOsteoarthritis', 'chronicAsthma', 'chronicCancer', 'chronicAlcohol'];
const CHRONIC_RULES = [592, 610, 629, 647, 666, 685, 703, 721];

module.exports = {
  id: 'go_digit',
  label: 'Go Digit General Insurance',
  kind: 'insurer',
  match: /\bdigit\b/i,
  file: 'library/go-digit.pdf', // same file the insurer master links to
  extraFields: [],
  placements: [
    // ── Page 1: hospital (no rules) ──
    { k: 'hospitalName', p: 0, x: 138, y: 144, w: 420 },
    { k: 'hospitalAddress', p: 0, x: 88, y: 163, w: 470, lines: 2, lh: 11 },
    { k: 'rohiniId', p: 0, x: 98, y: 207, w: 150 },
    { k: 'hospitalEmail', p: 0, x: 304, y: 207, w: 255, upper: false },
    // ── Page 1: insured / patient ──
    L('patientName', 0, 249, 127, 433),
    { k: 'gender', p: 0, box: box(92.3, 259.5), eq: 'male' },
    { k: 'gender', p: 0, box: box(148.9, 259.5), eq: 'female' },
    { k: 'gender', p: 0, box: box(210.4, 259.5), eq: 'third' },
    L('ageYears', 0, 268, 307, 73, { fmt: 'age' }),
    { k: 'dob', p: 0, cells: date(457.9, 259.1), fmt: 'dmyDigits' },
    L('patientMobile', 0, 286, 114, 128),
    L('relativeContact', 0, 286, 415, 144),
    L('insuredCardId', 0, 305, 153, 406),
    L('policyAndCorporate', 0, 323, 187, 372),
    L('employeeId', 0, 342, 101, 458),
    ...yesNo('hasOtherInsurance', 0, 353.4, 324.3, 364.9),
    L('otherInsurer', 0, 398, 122, 437),
    L('otherInsuranceDetails', 0, 417, 109, 451),
    ...yesNo('hasFamilyPhysician', 0, 427.1, 197.9, 245.7),
    L('familyPhysicianName', 0, 454, 170, 390),
    L('familyPhysicianContact', 0, 472, 146, 413),
    // Address rule continues on a second full-width line.
    { k: 'patientAddress', p: 0, x: 195, y: 489, w: 362, lines: 2, lh: 18 },
    L('occupation', 0, 528, 168, 390),
    // ── Page 1: treating doctor ──
    L('doctorName', 0, 584, 157, 402),
    L('doctorContact', 0, 603, 117, 442),
    L('complaints', 0, 621, 253, 306),
    L('clinicalFindings', 0, 640, 146, 413),
    L('ailmentDays', 0, 658, 173, 90),
    { k: 'firstConsultDate', p: 0, cells: date(169.5, 668.1), fmt: 'dmyDigits' },
    L('pastHistory', 0, 695, 205, 355),

    // ── Page 2: diagnosis / treatment / accident / maternity ──
    L('diagnosis', 1, 60, 143, 415),
    L('icd10', 1, 79, 106, 454),
    paren('medical', 117), paren('surgical', 136), paren('intensive', 154), paren('investigation', 173), paren('nonAllopathic', 191),
    L('investigationDetails', 1, 209, 259, 300),
    L('drugRoute', 1, 227, 166, 393, { fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } }),
    L('surgeryName', 1, 246, 155, 404),
    L('icd10Pcs', 1, 264, 129, 431),
    L('otherTreatment', 1, 283, 184, 376),
    L('injuryCause', 1, 301, 149, 410),
    ...yesNo('isRta', 1, 328.9, 117.3, 165.0),
    { k: 'injuryDate', p: 1, cells: date(134.5, 346.8), fmt: 'dmyDigits' },
    ...yesNo('reportedToPolice', 1, 364.2, 151.4, 199.2),
    L('firNo', 1, 391, 97, 463),
    ...yesNo('substanceAbuse', 1, 399.6, 362.9, 410.6),
    ...yesNo('substanceTest', 1, 416.5, 303.3, 351.1),
    { k: 'matG', p: 1, cells: { x: 148.9, top: 436.2, h: 10, pitch: 10, n: 1 } },
    { k: 'matP', p: 1, cells: { x: 191.5, top: 436.2, h: 10, pitch: 10, n: 1 } },
    { k: 'matL', p: 1, cells: { x: 231.0, top: 436.2, h: 10, pitch: 10, n: 1 } },
    { k: 'matA', p: 1, cells: { x: 269.5, top: 436.2, h: 10, pitch: 10, n: 1 } },
    { k: 'expectedDelivery', p: 1, cells: date(178.8, 454.1), fmt: 'dmyDigits' },
    // ── Page 2: admission + chronic illness ──
    { k: 'admitDate', p: 1, cells: date(134.9, 509.0), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: { x: 135.1, top: 528.8, h: 9, pitch: 11.13, n: 4 }, fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(278.4, 546.5), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(358.2, 546.5), eq: 'planned' },
    ...CHRONIC.map((k, i) => L(k, 1, CHRONIC_RULES[i], 320, 240, { fmt: 'my' })),

    // ── Page 3: chronic (cont.), stay, cost estimate, doctor declaration ──
    L('chronicHiv', 2, 58, 187, 373, { fmt: 'my' }),
    L('chronicOther', 2, 77, 185, 374),
    L('expectedStayDays', 2, 96, 209, 93),
    L('icuDays', 2, 114, 94, 86),
    L('roomType', 2, 133, 98, 462),
    L('costRoom', 2, 151, 292, 268, { fmt: 'money' }),
    L('costInvestigation', 2, 170, 212, 347, { fmt: 'money' }),
    L('costIcu', 2, 188, 98, 461, { fmt: 'money' }),
    L('costOt', 2, 207, 95, 464, { fmt: 'money' }),
    L('costProfessional', 2, 225, 323, 236, { fmt: 'money' }),
    L('costMedicines', 2, 244, 335, 224, { fmt: 'money' }),
    L('costOther', 2, 263, 172, 388, { fmt: 'money' }),
    L('costPackage', 2, 281, 232, 328, { fmt: 'money' }),
    L('costTotal', 2, 300, 214, 346, { fmt: 'money' }),
    L('doctorName', 2, 373, 144, 415),
    L('doctorQualification', 2, 392, 85, 474),
    L('doctorRegNo', 2, 409, 179, 381),

    // ── Page 4: patient declaration ──
    L('patientName', 3, 143, 162, 397),
    L('patientMobile', 3, 162, 125, 136),
    L('email', 3, 162, 349, 211, { upper: false }),
  ],
};
