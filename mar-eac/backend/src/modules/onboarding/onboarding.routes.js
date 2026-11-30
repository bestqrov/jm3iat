const router = require('express').Router();
const ctrl = require('./onboarding.controller');
const { auth } = require('../../middleware/auth');
const { tenant } = require('../../middleware/tenant');

router.use(auth, tenant);
router.get('/', ctrl.getOnboarding);
router.post('/complete', ctrl.completeOnboarding);

module.exports = router;
