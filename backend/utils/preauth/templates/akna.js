// Akna Health TPA — its supplied PDF is the same scanned IRDAI Part-C as
// Ericson's (pages 1-6 match word for word, same page sizes) followed by
// the Part-D claim form (pages 7-9, not filled here), so it reuses
// Ericson's placements with its own PDF. No form-specific fields.
const ericson = require('./ericson');

module.exports = {
  ...ericson,
  id: 'akna',
  label: 'Akna Health TPA',
  kind: 'tpa',
  match: /akna/i,
  file: 'library/akna.pdf', // same file the TPA master links to
};
