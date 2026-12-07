const router = require('express').Router();
const ctrl = require('./onboarding.controller');
const { auth } = require('../../middleware/auth');
const { tenant } = require('../../middleware/tenant');
const { requireOrgRole } = require('../../middleware/permission');
const manage = requireOrgRole('SECRETARY');

router.use(auth, tenant);
router.get('/', ctrl.getOnboarding);
router.post('/complete', ctrl.completeOnboarding);
const law = require('./lawAdaptation.controller');
router.get('/law-112-12', law.getLawAdaptation);
router.post('/law-112-12/assistance', manage, law.requestAssistance);
const creation = require('./coopCreation.controller');
router.get('/coop-creation', creation.getCreation);
router.put('/coop-creation', manage, creation.saveCreation);
router.get('/coop-creation/statuts', creation.downloadStatuts);
router.post('/coop-creation/assistance', manage, creation.requestCreationAssistance);

module.exports = router;
