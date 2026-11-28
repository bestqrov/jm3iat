const router = require('express').Router();
const ctrl = require('./partner.controller');
const { partnerAuth } = require('./partner.middleware');

// Public
router.post('/login', ctrl.login);
router.post('/forgot-password', ctrl.forgotPassword);
router.post('/set-password', ctrl.setPassword);

// Partner area
router.use(partnerAuth);
router.get('/me', ctrl.getMe);
router.put('/me', ctrl.updateMe);
router.get('/summary', ctrl.getSummary);
router.get('/referrals', ctrl.getReferrals);
router.get('/commissions', ctrl.getCommissions);
router.get('/payouts', ctrl.getPayouts);

module.exports = router;
