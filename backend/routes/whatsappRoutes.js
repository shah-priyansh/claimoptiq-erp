const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/whatsappController');
const { protect, checkPermission } = require('../middleware/auth');

// Public — called by Meta, authenticated by verify token / signature.
router.get('/webhook', ctrl.verifyWebhook);
router.post('/webhook', ctrl.receiveWebhook);

router.get('/reminder/:invoiceId/statement.pdf', protect, checkPermission('invoices', 'view'), ctrl.statementPdf);
router.get('/reminder/:invoiceId', protect, checkPermission('invoices', 'view'), ctrl.previewReminder);
router.post('/reminder/:invoiceId', protect, checkPermission('invoices', 'view'), ctrl.sendReminder);

module.exports = router;
