// Park Mediclaim TPA — ships the same PDF as Akna (byte-identical): the
// scanned IRDAI Part-C shared with Ericson plus a Part-D claim form, so it
// reuses Ericson's placements with its own PDF. No form-specific fields.
const ericson = require('./ericson');

module.exports = {
  ...ericson,
  id: 'park',
  label: 'Park Mediclaim TPA',
  kind: 'tpa',
  match: /\bpark\b/i,
  file: 'library/park.pdf', // same file the TPA master links to
};
