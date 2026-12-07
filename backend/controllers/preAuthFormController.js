// Per-master cashless pre-auth form management, shared by the Insurance and
// TPA routes: upload / replace / remove the blank PDF, pin the pre-fill
// template, and view the blank form. `kind` is 'insurer' or 'tpa'.
const fs = require('fs');
const prisma = require('../config/prisma');
const {
  TEMPLATES, findTemplate, resolveMasterForm, describeMasterForm,
  uploadPath, builtInBytes, layoutMatches,
} = require('../utils/preauth/templates');

const MODELS = { insurer: 'insuranceCompany', tpa: 'tPA' };
const UPLOAD_PREFIX = 'preauth-forms/';

const removeFile = (rel) => {
  if (!rel || !rel.startsWith(UPLOAD_PREFIX)) return;
  fs.promises.unlink(uploadPath(rel)).catch(() => {});
};

const makePreAuthFormHandlers = (kind) => {
  const model = () => prisma[MODELS[kind]];
  const formResponse = (item) => ({ preAuthForm: describeMasterForm(item, kind) });

  // Pre-fill templates that can be pinned on this kind of master.
  const listTemplates = (req, res) => {
    res.json(TEMPLATES.filter((t) => t.kind === kind).map((t) => ({ id: t.id, label: t.label })));
  };

  const upload = async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: 'Choose a PDF file to upload' });
      const item = await model().findUnique({ where: { id: req.params.id } });
      if (!item) {
        removeFile(UPLOAD_PREFIX + req.file.filename);
        return res.status(404).json({ message: 'Not found' });
      }
      const updated = await model().update({
        where: { id: item.id },
        data: { preAuthFormFile: UPLOAD_PREFIX + req.file.filename, preAuthFormName: req.file.originalname },
      });
      if (item.preAuthFormFile !== updated.preAuthFormFile) removeFile(item.preAuthFormFile);

      // Pre-fill coordinates are tied to a layout — tell the operator when the
      // uploaded file won't be the one stamped.
      const { template } = resolveMasterForm(updated, kind);
      let warning = '';
      if (template && !(await layoutMatches(fs.readFileSync(req.file.path), template))) {
        warning = `This PDF's layout differs from the "${template.label}" pre-fill mapping, so pre-filled forms will keep using the built-in copy.`;
      } else if (!template) {
        warning = 'No pre-fill mapping for this form yet — claims will get the blank form.';
      }
      res.json({ ...formResponse(updated), warning });
    } catch (error) {
      res.status(500).json({ message: 'Server error', error: error.message });
    }
  };

  const removeUpload = async (req, res) => {
    try {
      const item = await model().findUnique({ where: { id: req.params.id } });
      if (!item) return res.status(404).json({ message: 'Not found' });
      const updated = await model().update({ where: { id: item.id }, data: { preAuthFormFile: '', preAuthFormName: '' } });
      removeFile(item.preAuthFormFile);
      res.json(formResponse(updated));
    } catch (error) {
      res.status(500).json({ message: 'Server error', error: error.message });
    }
  };

  // body.template: '' (auto by name) | 'none' | a template id of this kind.
  const setTemplate = async (req, res) => {
    try {
      const value = String(req.body.template ?? '');
      if (value && value !== 'none' && !findTemplate(value, kind)) {
        return res.status(400).json({ message: 'Unknown pre-fill template' });
      }
      const updated = await model().update({ where: { id: req.params.id }, data: { preAuthTemplate: value } });
      res.json(formResponse(updated));
    } catch (error) {
      if (error.code === 'P2025') return res.status(404).json({ message: 'Not found' });
      res.status(500).json({ message: 'Server error', error: error.message });
    }
  };

  // The blank form: the uploaded PDF, else the matched template's built-in copy.
  const download = async (req, res) => {
    try {
      const item = await model().findUnique({ where: { id: req.params.id } });
      if (!item) return res.status(404).json({ message: 'Not found' });
      const { template, upload: up } = resolveMasterForm(item, kind);
      let bytes;
      if (up && fs.existsSync(uploadPath(up.file))) bytes = fs.readFileSync(uploadPath(up.file));
      else if (template) bytes = builtInBytes(template);
      else return res.status(404).json({ message: 'No pre-auth form uploaded yet' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="preauth-blank-${item.name.replace(/[^\w.-]+/g, '_')}.pdf"`);
      res.send(bytes);
    } catch (error) {
      res.status(500).json({ message: 'Server error', error: error.message });
    }
  };

  // Adds the `preAuthForm` summary to master rows for the list pages.
  const annotate = (items) => items.map((it) => ({ ...it, ...formResponse(it) }));

  return { listTemplates, upload, removeUpload, setTemplate, download, annotate };
};

module.exports = { makePreAuthFormHandlers };
