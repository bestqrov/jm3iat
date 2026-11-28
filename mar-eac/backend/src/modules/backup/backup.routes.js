const router = require('express').Router();
const ctrl   = require('./backup.controller');
const { auth }   = require('../../middleware/auth');
const { tenant } = require('../../middleware/tenant');
const { requireAdmin } = require('../../middleware/permission');

router.use(auth, tenant);

router.post  ('/toggle',  requireAdmin, ctrl.toggleBackup);
router.get   ('/',        ctrl.listBackups);
router.post  ('/create',  requireAdmin, ctrl.createBackup);

module.exports = router;
