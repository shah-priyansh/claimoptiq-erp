const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/tpaController');
const { protect, checkPermission, checkAnyPermission } = require('../middleware/auth');
const preAuthFormUpload = require('../middleware/preAuthFormUpload');

router.use(protect);

// GET is used as a lookup (id → name) by the hospital + claim forms, so any
// user who can view/edit those modules must be able to read the list even
// without a dedicated tpa:view permission — otherwise the UI shows raw
// UUIDs in place of TPA names.
router.route('/')
  .get(
    checkAnyPermission([
      ['tpa', 'view'],
      ['hospitals', 'view'],
      ['hospitals', 'edit'],
      ['claims', 'view'],
      ['claims', 'edit'],
    ]),
    ctrl.getAll,
  )
  .post(checkPermission('tpa', 'create'), ctrl.create);

router.post('/import', checkPermission('tpa', 'create'), ctrl.bulkImport);

// Bulk-apply status automation to many TPAs — must be declared before '/:id'
// so it isn't swallowed by the param route.
router.put('/bulk-status-automation', checkPermission('tpa', 'edit'), ctrl.bulkStatusAutomation);

// Merge a duplicate TPA into another (reassigns claims, then deletes the
// source). Declared before '/:id'. Deletes a master, so gated on tpa:delete.
router.post('/merge', checkPermission('tpa', 'delete'), ctrl.merge);

// Cashless pre-auth form: pinnable pre-fill templates (before '/:id'), the
// blank PDF itself, upload/replace/remove, and the pinned template.
const uploadForm = (req, res, next) => preAuthFormUpload.single('file')(req, res, (err) => (
  err ? res.status(400).json({ message: err.message }) : next()
));
router.get('/preauth-templates', checkPermission('tpa', 'view'), ctrl.preAuthForm.listTemplates);
router.route('/:id/preauth-form')
  .get(checkPermission('tpa', 'view'), ctrl.preAuthForm.download)
  .post(checkPermission('tpa', 'edit'), uploadForm, ctrl.preAuthForm.upload)
  .delete(checkPermission('tpa', 'edit'), ctrl.preAuthForm.removeUpload);
router.put('/:id/preauth-template', checkPermission('tpa', 'edit'), ctrl.preAuthForm.setTemplate);

router.route('/:id')
  .put(checkPermission('tpa', 'edit'), ctrl.update)
  .delete(checkPermission('tpa', 'delete'), ctrl.remove);

module.exports = router;
