const router = require('express').Router();
const ctrl = require('./members.controller');
const { auth } = require('../../middleware/auth');
const { tenant } = require('../../middleware/tenant');
const { logActivity } = require('../activity/activity.controller');
const { requireOrgRole } = require('../../middleware/permission');

// Writes: ADMIN, PRESIDENT, SECRETARY. Renewal (fee collection) also TREASURER.
const canEdit  = requireOrgRole('SECRETARY');
const canRenew = requireOrgRole('SECRETARY', 'TREASURER');

router.use(auth, tenant);

router.get('/stats', ctrl.getStats);
router.get('/board', ctrl.getBoardMembers);
router.get('/women-quota', ctrl.getWomenQuota);
router.get('/', ctrl.getAll);
router.get('/:id', ctrl.getById);
router.post('/',         canEdit, logActivity('CREATE', 'MEMBER', (req, b) => `إضافة منخرط: ${b?.name || ''}`),  ctrl.create);
router.put('/:id',       canEdit, logActivity('UPDATE', 'MEMBER', (req, b) => `تعديل منخرط: ${b?.name || ''}`),  ctrl.update);
router.delete('/:id',    canEdit, logActivity('DELETE', 'MEMBER', ()       => `حذف منخرط`),                       ctrl.remove);
router.post('/:id/approve', canEdit, logActivity('UPDATE', 'MEMBER', () => `قبول طلب انضمام`),                    ctrl.approve);
router.post('/:id/renew',   canRenew, logActivity('UPDATE', 'MEMBER', () => `تجديد الانخراط`),                       ctrl.renewMember);
router.get('/:id/card',    ctrl.getCard);

module.exports = router;
