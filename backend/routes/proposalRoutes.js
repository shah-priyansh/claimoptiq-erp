const express = require('express');
const router = express.Router();
const {
  getDefaults,
  updateDefaults,
  getHospitalProposal,
  saveHospitalProposal,
  generateProposalPdf,
} = require('../controllers/proposalController');
const { protect, checkAnyPermission } = require('../middleware/auth');

router.use(protect);
router.use(checkAnyPermission([
  ['hospitals', 'create'],
  ['hospitals', 'edit'],
]));

router.route('/defaults')
  .get(getDefaults)
  .put(updateDefaults);

router.route('/hospital/:hospitalId')
  .get(getHospitalProposal)
  .put(saveHospitalProposal);

router.post('/pdf', generateProposalPdf);

module.exports = router;
