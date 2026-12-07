const router = require('express').Router();
const ctrl = require('./onboarding.controller');
const { auth } = require('../../middleware/auth');
const { tenant } = require('../../middleware/tenant');

router.use(auth, tenant);
router.get('/', ctrl.getOnboarding);
router.post('/complete', ctrl.completeOnboarding);
const law = require('./lawAdaptation.controller');
router.get('/law-112-12', law.getLawAdaptation);
router.post('/law-112-12/assistance', law.requestAssistance);

module.exports = router;
