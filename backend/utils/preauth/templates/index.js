// Registry of cashless pre-auth form templates (pre-fill coordinate maps).
//
// Which form a claim uses:
//   - TPA selected      -> the TPA master's form
//   - no TPA selected   -> the insurance company master's form
//
// Each master (InsuranceCompany / TPA) can carry its own uploaded blank PDF
// (preAuthFormFile) and pin a pre-fill template (preAuthTemplate). An unpinned
// master ("") auto-detects a template by name; "none" turns pre-fill off.
const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

const TEMPLATES = [
  require('./fhpl'),
  require('./mediAssist'),
  require('./tataAig'),
  require('./care'),
  require('./hdfcErgo'),
  require('./sbiGeneral'),
  require('./bajaj'),
  require('./starHealth'),
  require('./adityaBirla'),
  require('./chola'),
  require('./nivaBupa'),
  require('./paramount'),
  require('./iciciLombard'),
  require('./heritage'),
  require('./ericson'),
  require('./iffcoTokio'),
  require('./universalSompo'),
  require('./indusind'),
  require('./healthIndia'),
  require('./vidal'),
  require('./linkK'),
  require('./mdIndia'),
  require('./goDigit'),
  require('./volo'),
  require('./medsave'),
  require('./liberty'),
  require('./generali'),
  require('./raksha'),
  require('./hitpa'),
  require('./acko'),
  require('./galaxy'),
  require('./goodHealth'),
  require('./healthAssist'),
  require('./magma'),
  require('./manipalCigna'),
  require('./narayana'),
  require('./navi'),
  require('./rahejaQbe'),
  require('./royalSundaram'),
  require('./shriram'),
  require('./zuno'),
  require('./zurichKotak'),
  require('./akna'),
  require('./park'),
  require('./genins'),
];

const GIPSA = require('./gipsa');

// Insurers that process cashless only through an external TPA — a claim on
// one of these needs a TPA selected to get a pre-auth form.
const TPA_ONLY_INSURERS = /new\s*india\s*assurance|national\s*insurance|oriental\s*insurance|united\s*india\s*insurance|raheja|\bqbe\b/i;
// GIPSA PSU insurers: their claims also need the GIPSA network declaration,
// appended after the TPA's pre-auth form.
const GIPSA_INSURERS = /new\s*india\s*assurance|national\s*insurance|oriental\s*insurance|united\s*india\s*insurance/i;
const insurerNeedsTpa = (name) => TPA_ONLY_INSURERS.test(name || '');
const gipsaApplies = (name) => GIPSA_INSURERS.test(name || '');

const FORMS_DIR = path.join(__dirname, '..', '..', '..', 'assets', 'preauth-forms');
const UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

const findTemplate = (id, kind) => TEMPLATES.find((t) => t.id === id && t.kind === kind) || null;

// Resolves a master record to { template, upload } (either may be null).
const resolveMasterForm = (master, kind) => {
  if (!master) return { template: null, upload: null, auto: true };
  const pinned = master.preAuthTemplate || '';
  const template = pinned === 'none' ? null
    : pinned ? findTemplate(pinned, kind)
      : TEMPLATES.find((t) => t.kind === kind && t.match.test(master.name || '')) || null;
  const upload = master.preAuthFormFile
    ? { file: master.preAuthFormFile, name: master.preAuthFormName || 'pre-auth-form.pdf' }
    : null;
  return { template, upload, auto: !pinned };
};

const pickPreAuthForm = ({ insurer, tpa }) => (tpa ? resolveMasterForm(tpa, 'tpa') : resolveMasterForm(insurer, 'insurer'));

// What the claim form / master list needs to know about a template (no coordinates).
const describeTemplate = (t) => (t ? { id: t.id, label: t.label, kind: t.kind, extraFields: t.extraFields } : null);

// Summary attached to each master row on the TPA / Insurance pages.
const describeMasterForm = (master, kind) => {
  const { template, upload, auto } = resolveMasterForm(master, kind);
  return {
    templateId: template?.id || '',
    templateLabel: template?.label || '',
    auto,
    disabled: master?.preAuthTemplate === 'none',
    uploadName: upload?.name || '',
    hasBuiltIn: !!template,
  };
};

// preAuthFormFile is relative to uploads/, except "library/<file>" which points
// at a form shipped with the app (see ../library.js). path.basename keeps a
// library entry from escaping its folder.
const uploadPath = (rel) => (String(rel).startsWith('library/')
  ? path.join(FORMS_DIR, 'library', path.basename(rel))
  : path.join(UPLOADS_DIR, ...String(rel).split('/')));
const builtInBytes = (template) => fs.readFileSync(path.join(FORMS_DIR, template.file));

// Page sizes of each template's built-in PDF, cached. An uploaded PDF is only
// used for pre-fill when its pages match — the coordinates are tied to layout.
const sizeCache = new Map();
const pageSizes = async (bytes) => {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPages().map((p) => [p.getWidth(), p.getHeight()]);
};
const layoutMatches = async (bytes, template) => {
  if (!sizeCache.has(template.id)) sizeCache.set(template.id, await pageSizes(builtInBytes(template)));
  const want = sizeCache.get(template.id);
  let got;
  try { got = await pageSizes(bytes); } catch { return false; }
  return got.length === want.length
    && got.every(([w, h], i) => Math.abs(w - want[i][0]) < 2 && Math.abs(h - want[i][1]) < 2);
};

module.exports = {
  GIPSA, insurerNeedsTpa, gipsaApplies,
  TEMPLATES, findTemplate, resolveMasterForm, pickPreAuthForm,
  describeTemplate, describeMasterForm, uploadPath, builtInBytes, layoutMatches,
};
