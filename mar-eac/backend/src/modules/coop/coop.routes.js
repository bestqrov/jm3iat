const router = require('express').Router();
const { requireOrgRoleForWrites } = require('../../middleware/permission');
const ctrl = require('./coop.controller');
const ms = require('../projects/milestones.controller');
const tc = require('../projects/technicalCard.controller');
const funding = require('../funding/funding.controller');
const { auth }          = require('../../middleware/auth');
const { tenant }        = require('../../middleware/tenant');
const { requireModule } = require('../../middleware/module');

router.use(auth, tenant, requireModule('COOP'), requireOrgRoleForWrites('TREASURER'));

// Stats
router.get('/stats', ctrl.getStats);
router.get('/accounting-export', ctrl.accountingExport); // Excel file for the accountant

// Stock Products
router.get('/products',          ctrl.getProducts);
router.post('/products',         ctrl.createProduct);
router.put('/products/:id',      ctrl.updateProduct);
router.delete('/products/:id',   ctrl.deleteProduct);

// Stock Movements
router.get('/movements',         ctrl.getMovements);
router.post('/movements',        ctrl.createMovement);
router.delete('/movements/:id',  ctrl.deleteMovement);

// Member Shares (parts sociales)
router.get('/shares',            ctrl.getMemberShares);
router.post('/shares',           ctrl.upsertMemberShare);
router.delete('/shares/:id',     ctrl.deleteMemberShare);

// Invoices / Devis / BL
router.get('/invoices',          ctrl.getInvoices);
router.post('/invoices',         ctrl.createInvoice);
router.put('/invoices/:id',      ctrl.updateInvoice);
router.delete('/invoices/:id',   ctrl.deleteInvoice);

// Reports
router.get('/reports',           ctrl.getReports);

// Board meetings (مجلس الإدارة)
router.get('/board-meetings',                              ctrl.getBoardMeetings);
router.post('/board-meetings',                             ctrl.createBoardMeeting);
router.put('/board-meetings/:id',                          ctrl.updateBoardMeeting);
router.delete('/board-meetings/:id',                       ctrl.deleteBoardMeeting);
router.post('/board-meetings/:id/decisions',               ctrl.addBoardDecision);
router.put('/board-meetings/:id/decisions/:decisionId',    ctrl.updateBoardDecision);

// Projects & partnerships (المشاريع والشراكات)
router.get('/projects',          ctrl.getCoopProjects);
router.post('/projects',         ctrl.createCoopProject);
router.get('/projects/:id',      ctrl.getCoopProject);
router.put('/projects/:id',      ctrl.updateCoopProject);
router.delete('/projects/:id',   ctrl.deleteCoopProject);

// Follow-up of a cooperative project: same tools as association projects
const own = ctrl.requireCoopProject;
router.get('/projects/:id/milestones',                 own, ms.getMilestones);
router.post('/projects/:id/milestones',                own, ms.createMilestone);
router.post('/projects/:id/milestones/generate',       own, ms.generatePlan);
router.put('/projects/:id/milestones/:milestoneId',    own, ms.updateMilestone);
router.delete('/projects/:id/milestones/:milestoneId', own, ms.deleteMilestone);
router.get('/projects/:id/report',                     own, ms.exportReport);
router.get('/projects/:id/technical-card',             own, tc.getTechnicalCard);
router.put('/projects/:id/technical-card',             own, tc.saveTechnicalCard);
router.get('/projects/:id/technical-card/pdf',         own, tc.exportTechnicalCardPdf);
router.get('/projects/:id/funding',                    own, funding.getFunding);
router.post('/projects/:id/funding',                   own, funding.addEntry);
router.delete('/projects/:id/funding/:entryId',        own, funding.deleteEntry);

// Production (دورات الإنتاج)
router.get('/productions',        ctrl.getProductions);
router.post('/productions',       ctrl.createProduction);
router.put('/productions/:id',    ctrl.updateProduction);
router.delete('/productions/:id', ctrl.deleteProduction);

// Clients
router.get('/clients',        ctrl.getClients);
router.post('/clients',       ctrl.createClient);
router.put('/clients/:id',    ctrl.updateClient);
router.delete('/clients/:id', ctrl.deleteClient);

// Sales / Ventes
router.get('/sales',        ctrl.getSales);
router.get('/sales/stats',  ctrl.getSalesStats);
router.post('/sales',       ctrl.createSale);
router.put('/sales/:id',    ctrl.updateSale);
router.delete('/sales/:id', ctrl.deleteSale);

module.exports = router;
