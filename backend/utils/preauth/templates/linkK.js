// Link-K Insurance TPA — the same Part-C layout as Vidal's form (labels
// match within 0.1pt), so it reuses Vidal's placements with its own PDF,
// plus the TPA name, which Link-K leaves blank.
const vidal = require('./vidal');

module.exports = {
  ...vidal,
  id: 'link_k',
  label: 'Link-K TPA',
  kind: 'tpa',
  match: /link\s*-?\s*k\b/i,
  file: 'library/link-k.pdf', // same file the TPA master links to
  // Unlike Vidal's, Link-K's form doesn't pre-print the TPA name.
  placements: [{ k: 'payerName', p: 0, x: 263, y: 118, w: 285 }, ...vidal.placements],
};
