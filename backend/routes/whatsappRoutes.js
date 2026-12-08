const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/whatsappController');
const { protect, checkPermission } = require('../middleware/auth');

// Public — called by Meta, authenticated by verify token / signature.
router.get('/webhook', ctrl.verifyWebhook);
router.post('/webhook', ctrl.receiveWebhook);

// Scheduled payment reminders — must come before /:kind/:id.
router.get('/auto-reminders/preview', protect, checkPermission('settings', 'edit'), ctrl.autoReminderPreview);

// :kind = reminder | invoice (invoice id) · settlement (claim id) · report (hospital id, ?month=YYYY-MM)
router.get('/:kind/:id/document.pdf', protect, ctrl.guard, ctrl.documentPdf);
router.get('/:kind/:id', protect, ctrl.guard, ctrl.preview);
router.post('/:kind/:id', protect, ctrl.guard, ctrl.send);

module.exports = router;
