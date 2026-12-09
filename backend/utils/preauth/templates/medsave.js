// MedSave Health Care TPA — the same Part-C layout as FHPL's form (every
// label in the same position), so it reuses FHPL's placements with its own PDF.
const fhpl = require('./fhpl');

module.exports = {
  ...fhpl,
  id: 'medsave',
  label: 'MedSave TPA',
  kind: 'tpa',
  match: /med\s*save/i,
  file: 'library/medsave.pdf', // same file the TPA master links to
};
