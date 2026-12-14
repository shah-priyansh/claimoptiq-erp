const express = require('express');
const router = express.Router();
const { createHospital, getHospitals, getHospital, updateHospital, setHospitalStatus, deleteHospital, deleteAllHospitals, bulkImportHospitals, addHospitalDoctor, uploadLetterhead, removeLetterhead, setLetterheadMargins, downloadLetterhead } = require('../controllers/hospitalController');
const letterheadUpload = require('../middleware/letterheadUpload');
const { protect, checkPermission, checkAnyPermission } = require('../middleware/auth');

router.use(protect);

router.route('/')
  .get(checkPermission('hospitals', 'view'), getHospitals)
  .post(checkPermission('hospitals', 'create'), createHospital)
  .delete(checkPermission('hospitals', 'delete'), deleteAllHospitals);

router.post('/import', checkPermission('hospitals', 'create'), bulkImportHospitals);

// Inline doctor add — reachable from the claim form, so claim creators/editors
// can register a panel doctor without needing full hospital edit access.
router.post(
  '/:id/doctors',
  checkAnyPermission([
    ['hospitals', 'edit'],
    ['claims', 'create'],
    ['claims', 'edit'],
  ]),
  addHospitalDoctor,
);

// Inline Active/Inactive toggle from the Hospitals list — status-only, non-destructive.
router.patch('/:id/status', checkPermission('hospitals', 'edit'), setHospitalStatus);

// Final-bill letterhead (PNG / JPG / PDF), one per hospital.
const uploadLetterheadFile = (req, res, next) => letterheadUpload.single('file')(req, res, (err) => (
  err ? res.status(400).json({ message: err.message }) : next()
));
router.route('/:id/letterhead')
  .get(checkPermission('hospitals', 'view'), downloadLetterhead)
  .post(checkPermission('hospitals', 'edit'), uploadLetterheadFile, uploadLetterhead)
  .patch(checkPermission('hospitals', 'edit'), setLetterheadMargins)
  .delete(checkPermission('hospitals', 'edit'), removeLetterhead);

router.route('/:id')
  .get(checkPermission('hospitals', 'view'), getHospital)
  .put(checkPermission('hospitals', 'edit'), updateHospital)
  .delete(checkPermission('hospitals', 'delete'), deleteHospital);

module.exports = router;
