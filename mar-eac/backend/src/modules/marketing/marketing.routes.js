const router = require('express').Router();
const ctrl   = require('./marketing.controller');
const { auth }        = require('../../middleware/auth');
const { requireRole } = require('../../middleware/roles');

// Platform-level marketing (campaigns target every organization).
// Campaigns are not tenant-scoped, so only SUPER_ADMIN may touch them —
// an organization ADMIN must never see, send or delete platform campaigns.
router.use(auth, requireRole('SUPER_ADMIN'));

router.post('/send',             ctrl.send);
router.get('/campaigns',         ctrl.getCampaigns);
router.delete('/campaigns/:id',  ctrl.deleteCampaign);
router.get('/templates',         ctrl.getTemplates);
router.post('/preview-segment',  ctrl.previewSegment);
router.get('/organizations',     ctrl.getOrganizations);

module.exports = router;
