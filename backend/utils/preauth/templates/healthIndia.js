// Health India Insurance TPA — same standard Part-C layout as Paramount's
// form (labels and rules within ~1pt on every field page; only the
// pre-printed TPA header differs), so it reuses Paramount's placements with
// its own PDF. No form-specific fields.
const paramount = require('./paramount');

module.exports = {
  ...paramount,
  id: 'health_india',
  label: 'Health India TPA',
  kind: 'tpa',
  match: /health\s*india/i,
  file: 'library/health-india.pdf', // same file the TPA master links to
};
