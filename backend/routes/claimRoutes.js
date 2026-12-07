const express = require('express');
const router = express.Router();
const {
  createClaim, getClaims, getClaim, updateClaim, getClaimProcessByValues,
  uploadDocuments, deleteDocument, streamDocument, getDashboardStats, bulkUpdateStatus, bulkBill, exportClaims, importClaims,
  deleteClaim, deleteAllClaims, fixBilledStatus,
  updateStatusHistory, deleteStatusHistory, downloadSettledBackup,
  getRoomTypeValues, getBillParticularsValues, getBillDescriptionValues, getBillRemarksValues, getHospitalFinalBill, upsertHospitalFinalBill, downloadHospitalFinalBillPdf, getNextHospitalBillNumber,
  listHospitalFinalBills, getPreAuthTemplate, downloadPreAuthPdf,
} = require('../controllers/claimController');
const { protect, checkPermission } = require('../middleware/auth');
const claimDocumentUpload = require('../middleware/claimDocumentUpload');

router.use(protect);

router.get('/dashboard', checkPermission('dashboard', 'view'), getDashboardStats);
// Distinct "Claim Process By" values for the self-learning form dropdown + list
// filter. Must be declared before the '/:id' route so it isn't captured as an id.
router.get('/process-by-values', checkPermission('claims', 'view'), getClaimProcessByValues);
// Distinct Room Type values for the Hospital Final Bill's self-learning
// dropdown. Same "declared before '/:id'" rule as process-by-values above.
// Which cashless pre-auth form applies to an insurer/TPA pair + its fields.
router.get('/preauth-template', checkPermission('claims', 'view'), getPreAuthTemplate);
router.get('/room-type-values', checkPermission('hospital_final_bills', 'view'), getRoomTypeValues);
// Same self-learning dropdown, for the line items' Particulars/Description
// columns. Same "declared before '/:id'" rule as process-by-values above.
router.get('/bill-particulars-values', checkPermission('hospital_final_bills', 'view'), getBillParticularsValues);
router.get('/bill-description-values', checkPermission('hospital_final_bills', 'view'), getBillDescriptionValues);
router.get('/bill-remarks-values', checkPermission('hospital_final_bills', 'view'), getBillRemarksValues);
// Hospital-wise list of every generated Hospital Final Bill. Same
// "declared before '/:id'" rule as process-by-values above.
router.get('/hospital-final-bills', checkPermission('hospital_final_bills', 'view'), listHospitalFinalBills);
router.get('/export', checkPermission('claims', 'export'), exportClaims);
// ZIP of all settled/billed claims' documents, arranged into the FCC filing tree.
// Hit via a browser download link, so `protect` accepts the JWT via ?token=.
// Gated on its own claims_backup permission, not claims:export.
router.get('/settled-backup', checkPermission('claims_backup', 'view'), downloadSettledBackup);
router.post('/import', checkPermission('claims', 'create'), importClaims);

router.route('/')
  .get(checkPermission('claims', 'view'), getClaims)
  .post(checkPermission('claims', 'create'), createClaim)
  .delete(checkPermission('claims', 'delete'), deleteAllClaims);

router.put('/bulk-status', checkPermission('claims', 'edit'), bulkUpdateStatus);
router.put('/bulk-bill', checkPermission('claims', 'edit'), bulkBill);
// One-shot admin repair: restores real claim status for claims that were
// incorrectly stamped `status: 'billed'` by the pre-fix invoice.issue flow.
router.post('/fix-billed-status', checkPermission('claims', 'edit'), fixBilledStatus);

router.route('/:id')
  .get(checkPermission('claims', 'view'), getClaim)
  .put(checkPermission('claims', 'edit'), updateClaim)
  .delete(checkPermission('claims', 'delete'), deleteClaim);
// Correct an accidental status change: edit or remove a Status Journey entry.
router.put('/:id/status-history/:historyId', checkPermission('claims', 'edit'), updateStatusHistory);
router.delete('/:id/status-history/:historyId', checkPermission('claims', 'edit'), deleteStatusHistory);
router.post('/:id/documents', checkPermission('claims', 'view'), claimDocumentUpload.array('files'), uploadDocuments);
router.get('/:id/documents/:docId/file', checkPermission('claims', 'view'), streamDocument);
router.delete('/:id/documents/:docId', checkPermission('claims', 'delete'), deleteDocument);

router.get('/:id/hospital-final-bill', checkPermission('hospital_final_bills', 'view'), getHospitalFinalBill);
router.put('/:id/hospital-final-bill', checkPermission('hospital_final_bills', 'edit'), upsertHospitalFinalBill);
router.get('/:id/preauth-form/pdf', checkPermission('claims', 'view'), downloadPreAuthPdf);
router.get('/:id/hospital-final-bill/pdf', checkPermission('hospital_final_bills', 'view'), downloadHospitalFinalBillPdf);
router.get('/:id/hospital-final-bill/next-number', checkPermission('hospital_final_bills', 'view'), getNextHospitalBillNumber);

module.exports = router;
