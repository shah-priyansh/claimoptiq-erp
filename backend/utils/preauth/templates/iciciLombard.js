// ICICI Lombard General Insurance — Part-C (Revised), 3 pages (576 x 792).
// Scanned form with light-grey open "J" boxes (a short bottom stroke + right
// tick, small gaps between), 10.74pt pitch. Positions were measured from each
// box's bottom stroke at 250 dpi and checked on a coordinate grid; a box is
// placed as the 9pt square above its stroke. Insurer name, toll-free numbers
// and e-mail are pre-printed. Unique (per the comparison sheet): IL NT code,
// customer e-mail, COVID vaccination status / vaccine / dose, a government
// age / ID proof, other policy no., and health-coach follow-up consent.
const P = 10.74;
// `bottom` = y of the boxes' bottom stroke.
const row = (x, bottom, n, pitch = P) => ({ x, top: bottom - 9, h: 9, pitch, cw: 9, n });
const box = (x, bottom) => [x, bottom - 8.5, 9, 8.5];
const yesNo = (k, p, bottom, yesX, noX) => [
  { k, p, box: box(yesX, bottom), eq: 'yes' },
  { k, p, box: box(noX, bottom), eq: 'no' },
];
const line = (k, p, x, y, w, extra = {}) => ({ k, p, x, y, w, ...extra });

const COST_BOTTOMS = [131.8, 147.6, 164.7, 178.7, 194.7, 218.3, 242.6, 257.3, 280.9];
const CHRONIC_BOTTOMS = [78.8, 96.0, 115.5, 131.8, 152.2, 169.2, 188.1, 206.8, 223.5];

module.exports = {
  id: 'icici_lombard',
  label: 'ICICI Lombard General Insurance',
  kind: 'insurer',
  match: /icici\s*lombard/i,
  file: 'library/icici-lombard.pdf', // same file the insurer master links to
  extraFields: [
    { key: 'ilntCode', label: 'IL NT Code (hospital)', type: 'text' },
    { key: 'otherPolicyNo', label: 'Other Policy No. / Health ID Card', type: 'text' },
    { key: 'covidVaccinated', label: 'COVID Vaccinated?', type: 'yesno' },
    {
      key: 'covidVaccine', label: 'Vaccine', type: 'select', showIf: { covidVaccinated: 'yes' },
      options: [{ value: 'covishield', label: 'Covishield' }, { value: 'covaxin', label: 'Covaxin' }, { value: 'sputnik', label: 'Sputnik' }, { value: 'other', label: 'Others' }],
    },
    { key: 'covidDose', label: 'Dose', type: 'select', showIf: { covidVaccinated: 'yes' }, options: [{ value: '1', label: '1st Dose' }, { value: '2', label: '2nd Dose' }] },
    { key: 'idProofName', label: 'Govt Age / ID Proof (name)', type: 'text', hint: 'e.g. Aadhaar' },
    { key: 'idProofNumber', label: 'ID Proof Number', type: 'text' },
    { key: 'healthCoachConsent', label: 'Consent to health-coach follow-up', type: 'yesno' },
  ],
  placements: [
    // ── Page 1: hospital ──
    { k: 'hospitalName', p: 0, cells: row(104.3, 123.8, 41) },
    { k: 'hospitalAddress', p: 0, cells: [row(61.3, 135.6, 45), row(29.1, 147.6, 48)] },
    { k: 'rohiniId', p: 0, cells: row(72.0, 161.1, 20) },
    { k: 'hospitalEmail', p: 0, cells: row(114.9, 172.9, 40), upper: false },
    { k: 'ilntCode', p: 0, cells: row(72.0, 184.6, 17, 10.75) },
    // ── Page 1: insured / patient ──
    { k: 'patientName', p: 0, cells: row(104.3, 230.0, 41) },
    { k: 'gender', p: 0, box: box(82.7, 242.9), eq: 'male' },
    { k: 'gender', p: 0, box: box(168.5, 242.9), eq: 'female' },
    { k: 'gender', p: 0, box: box(254.6, 242.9), eq: 'third' },
    { k: 'ageYears', p: 0, cells: row(319.1, 242.9, 3, 10.66), align: 'right' },
    { k: 'dob', p: 0, cells: row(458.8, 242.9, 8), fmt: 'dmyDigits' },
    { k: 'patientMobile', p: 0, cells: row(93.3, 256.5, 12, 10.76) },
    { k: 'relativeContact', p: 0, cells: row(415.6, 256.5, 12, 10.76) },
    { k: 'insuredCardId', p: 0, cells: row(157.8, 268.8, 13, 10.75) },
    { k: 'email', p: 0, cells: row(114.9, 281.5, 40), upper: false },
    { k: 'policyAndCorporate', p: 0, cells: row(157.8, 292.5, 23, 10.75) },
    { k: 'employeeId', p: 0, cells: row(465.8, 292.5, 8) },
    { k: 'patientAddress', p: 0, cells: [row(158.1, 304.6, 36), row(29.1, 316.7, 48)] },
    { k: 'occupation', p: 0, cells: row(136.5, 328.9, 38, 10.75) },
    ...yesNo('hasFamilyPhysician', 0, 342.4, 180.0, 212.3),
    { k: 'familyPhysicianName', p: 0, cells: row(340.7, 342.4, 19) },
    { k: 'familyPhysicianContact', p: 0, cells: row(136.5, 358.0, 12, 10.76) },
    ...yesNo('hasOtherInsurance', 0, 368.5, 286.8, 329.8),
    { k: 'otherInsurer', p: 0, cells: row(93.6, 382.0, 42) },
    { k: 'otherPolicyNo', p: 0, cells: row(147.2, 394.1, 37) },
    ...yesNo('covidVaccinated', 0, 410.7, 147.5, 179.7),
    { k: 'covidVaccine', p: 0, box: box(342.1, 410.7), eq: 'covishield' },
    { k: 'covidVaccine', p: 0, box: box(394.0, 410.7), eq: 'covaxin' },
    { k: 'covidVaccine', p: 0, box: box(447.3, 410.7), eq: 'sputnik' },
    { k: 'covidVaccine', p: 0, box: box(490.5, 410.7), eq: 'other' },
    { k: 'covidDose', p: 0, box: box(168.8, 423.1), eq: '1' },
    { k: 'covidDose', p: 0, box: box(237.9, 423.1), eq: '2' },
    line('idProofName', 0, 65, 451, 170),
    line('idProofNumber', 0, 315, 451, 225),
    // ── Page 1: treating doctor ──
    { k: 'doctorName', p: 0, cells: row(136.2, 512.5, 38, 10.75) },
    { k: 'doctorContact', p: 0, cells: row(136.5, 525.2, 12, 10.73) },
    { k: 'complaints', p: 0, cells: row(233.3, 537.3, 29) },
    { k: 'clinicalFindings', p: 0, cells: row(136.5, 549.5, 38, 10.75) },
    { k: 'ailmentDays', p: 0, cells: row(157.8, 563.2, 3, 10.80), align: 'right' },
    { k: 'firstConsultDate', p: 0, cells: row(458.8, 563.2, 8), fmt: 'dmyDigits' },
    { k: 'pastHistory', p: 0, cells: row(168.5, 575.3, 35, 10.75) },
    { k: 'diagnosis', p: 0, cells: row(114.9, 588.2, 24) },
    { k: 'icd10', p: 0, cells: row(437.2, 588.2, 10, 10.75) },
    { k: 'lineOfTreatment', p: 0, box: box(114.9, 612.9), has: 'medical' },
    { k: 'lineOfTreatment', p: 0, box: box(222.3, 612.9), has: 'surgical' },
    { k: 'lineOfTreatment', p: 0, box: box(308.2, 612.9), has: 'intensive' },
    { k: 'lineOfTreatment', p: 0, box: box(404.9, 612.9), has: 'investigation' },
    { k: 'lineOfTreatment', p: 0, box: box(534.0, 612.9), has: 'nonAllopathic' },
    { k: 'investigationDetails', p: 0, cells: row(265.5, 625.7, 26) },
    { k: 'drugRoute', p: 0, cells: row(136.2, 637.8, 38, 10.75), fmt: 'label', labels: { iv: 'IV', oral: 'Oral', other: 'Other' } },
    { k: 'surgeryName', p: 0, cells: row(136.5, 649.9, 22) },
    { k: 'icd10Pcs', p: 0, cells: row(448.1, 649.9, 9, 10.73) },
    { k: 'otherTreatment', p: 0, cells: row(158.4, 662.7, 36, 10.73) },
    line('injuryCause', 0, 112, 674, 428),
    // ── Page 1: accident / maternity ──
    ...yesNo('isRta', 0, 703.7, 104.3, 136.5),
    ...yesNo('substanceAbuse', 0, 703.7, 501.7, 534.0),
    { k: 'injuryDate', p: 0, cells: row(104.3, 716.1, 8), fmt: 'dmyDigits' },
    ...yesNo('substanceTest', 0, 716.1, 502.0, 534.0),
    ...yesNo('reportedToPolice', 0, 728.2, 104.3, 136.2),
    { k: 'firNo', p: 0, cells: row(104.3, 740.4, 8) },
    { k: 'matG', p: 0, cells: row(136.5, 753.3, 1) },
    { k: 'matP', p: 0, cells: row(168.8, 753.3, 1) },
    { k: 'matL', p: 0, cells: row(201.0, 753.3, 1) },
    { k: 'matA', p: 0, cells: row(233.3, 753.3, 1) },
    { k: 'expectedDelivery', p: 0, cells: row(136.5, 765.6, 8), fmt: 'dmyDigits' },

    // ── Page 2: admission ──
    { k: 'admitDate', p: 1, cells: row(104.3, 47.8, 8), fmt: 'dmyDigits' },
    { k: 'admitTime', p: 1, cells: row(274.5, 47.8, 4, 10.75), fmt: 'hhmm' },
    { k: 'admissionType', p: 1, box: box(114.9, 63.5), eq: 'emergency' },
    { k: 'admissionType', p: 1, box: box(169.1, 63.5), eq: 'planned' },
    line('expectedStayDays', 1, 196, 77.5, 25),
    line('icuDays', 1, 84, 92.5, 24),
    line('roomType', 1, 84, 108.5, 230),
    ...['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage', 'costTotal']
      .map((k, i) => ({ k, p: 1, cells: row(252.3, COST_BOTTOMS[i], 6, 10.71), fmt: 'moneyDigits', align: 'right' })),
    // ── Page 2: chronic illness (tick + MM / YY) ──
    ...['chronicDiabetes', 'chronicHeart', 'chronicHypertension', 'chronicHyperlipidemia', 'chronicOsteoarthritis',
      'chronicAsthma', 'chronicCancer', 'chronicAlcohol', 'chronicHiv'].flatMap((k, i) => [
      { k, p: 1, box: box(325.7, CHRONIC_BOTTOMS[i]), present: true },
      { k, p: 1, cells: [row(499.7, CHRONIC_BOTTOMS[i], 2, 10.66), row(526.8, CHRONIC_BOTTOMS[i], 2, 10.66)], fmt: 'mmyy' },
    ]),
    { k: 'chronicOther', p: 1, box: box(325.7, 242.6), present: true },
    line('chronicOther', 1, 328, 260, 218),
    ...yesNo('healthCoachConsent', 1, 547.5, 201.3, 229.2),

    // ── Page 3: doctor declaration ──
    { k: 'doctorName', p: 2, cells: row(136.5, 106.0, 38, 10.75) },
    { k: 'doctorQualification', p: 2, cells: row(82.7, 119.2, 40) },
    { k: 'doctorRegNo', p: 2, cells: row(168.8, 132.5, 35) },
  ],
};
