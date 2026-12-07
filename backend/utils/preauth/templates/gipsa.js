// GIPSA Network-Declaration Form (PSU insurers: New India, United India,
// National, Oriental). Not a pre-auth form of its own — it is appended after
// the TPA's pre-auth form whenever the claim's insurer is a GIPSA PSU (see
// templates/index.js). 1 page (612 x 792), dotted-line layout.
module.exports = {
  id: 'gipsa',
  label: 'GIPSA Network Declaration',
  file: 'gipsa-declaration.pdf',
  placements: [
    { k: 'hospitalName', p: 0, x: 168, y: 179, w: 290 },
    { k: 'admitDate', p: 0, x: 478, y: 179, w: 60, fmt: 'dmy' },
    { k: 'hospitalAddress', p: 0, x: 110, y: 199, w: 425 },
    { k: 'patientName', p: 0, x: 262, y: 218, w: 150 },
    { k: 'ageYears', p: 0, x: 458, y: 218, w: 80, fmt: 'ageSex' },
    { k: 'policyNo', p: 0, x: 113, y: 323, w: 230 },
    { k: 'tpaName', p: 0, x: 118, y: 336, w: 225 },
    { k: 'insuredCardId', p: 0, x: 130, y: 350, w: 215 },
    { k: 'patientMobile', p: 0, x: 120, y: 654, w: 105 },
    { k: 'email', p: 0, x: 106, y: 667, w: 120, upper: false },
  ],
};
