const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const { push } = require('../notifications/notifications.controller');
const { log } = require('../activity/activity.controller');

const orgId = (req) => req.organization.id;

const getAll = async (req, res) => {
  try {
    const items = await prisma.recurringPayment.findMany({
      where: { organizationId: orgId(req) }, orderBy: { nextDueDate: 'asc' },
    });
    res.json(items);
  } catch (err) { serverError(res, err); }
};

const positive = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) > 0;
const create = async (req, res) => {
  try {
    const { description, amount, category, type, frequency, startDate, autoCreate, notes } = req.body;
    if (!description || !String(description).trim()) return res.status(400).json({ message: 'description required', messageAr: 'الوصف مطلوب' });
    if (!positive(amount)) return res.status(400).json({ message: 'Amount must be greater than 0', messageAr: 'المبلغ يجب أن يكون أكبر من 0' });
    if (type && !['INCOME', 'EXPENSE'].includes(type)) return res.status(400).json({ message: 'Invalid type' });
    if (!startDate || isNaN(new Date(startDate))) return res.status(400).json({ message: 'Invalid date', messageAr: 'التاريخ غير صالح' });
    const item = await prisma.recurringPayment.create({
      data: {
        organizationId: orgId(req), description, amount: parseFloat(amount),
        category, type: type || 'INCOME', frequency: frequency || 'MONTHLY',
        startDate: new Date(startDate), nextDueDate: new Date(startDate),
        autoCreate: autoCreate !== false, notes: notes || null,
      },
    });
    log({ organizationId: orgId(req), userId: req.user?.id, userName: req.user?.name, userRole: req.user?.role, action: 'CREATE', entity: 'recurring', entityId: item.id, description: `Paiement récurrent créé: ${description}` });
    res.status(201).json(item);
  } catch (err) { serverError(res, err); }
};

const update = async (req, res) => {
  try {
    const b = req.body || {};
    const data = {};
    for (const k of ['description', 'category', 'frequency', 'notes']) if (b[k] !== undefined) data[k] = b[k];
    for (const k of ['isActive', 'autoCreate']) if (b[k] !== undefined) data[k] = !!b[k];
    if (b.type !== undefined) {
      if (!['INCOME', 'EXPENSE'].includes(b.type)) return res.status(400).json({ message: 'Invalid type' });
      data.type = b.type;
    }
    if (b.amount !== undefined) {
      if (!positive(b.amount)) return res.status(400).json({ message: 'Amount must be greater than 0', messageAr: 'المبلغ يجب أن يكون أكبر من 0' });
      data.amount = parseFloat(b.amount);
    }
    for (const k of ['startDate', 'nextDueDate']) if (b[k] !== undefined) {
      if (isNaN(new Date(b[k]))) return res.status(400).json({ message: 'Invalid date', messageAr: 'التاريخ غير صالح' });
      data[k] = new Date(b[k]);
    }
    const item = await prisma.recurringPayment.updateMany({
      where: { id: req.params.id, organizationId: orgId(req) }, data,
    });
    res.json(item);
  } catch (err) { serverError(res, err); }
};

const remove = async (req, res) => {
  try {
    await prisma.recurringPayment.deleteMany({ where: { id: req.params.id, organizationId: orgId(req) } });
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

// Called by cron daily — process all due recurring payments
const processDue = async () => {
  const now = new Date();
  const due = await prisma.recurringPayment.findMany({
    where: { isActive: true, autoCreate: true, nextDueDate: { lte: now } },
    include: { organization: true },
  });

  for (const rp of due) {
    try {
      await prisma.transaction.create({
        data: {
          organizationId: rp.organizationId,
          type: rp.type,
          amount: rp.amount,
          category: rp.category,
          description: `[Auto] ${rp.description}`,
          date: new Date(),
        },
      });

      // Advance nextDueDate
      const next = new Date(rp.nextDueDate);
      if (rp.frequency === 'MONTHLY') next.setMonth(next.getMonth() + 1);
      else if (rp.frequency === 'QUARTERLY') next.setMonth(next.getMonth() + 3);
      else if (rp.frequency === 'YEARLY') next.setFullYear(next.getFullYear() + 1);

      await prisma.recurringPayment.update({
        where: { id: rp.id },
        data: { lastRunDate: now, nextDueDate: next },
      });

      await push({
        organizationId: rp.organizationId,
        type: rp.type === 'INCOME' ? 'SUCCESS' : 'WARNING',
        title: `Paiement automatique: ${rp.description}`,
        titleAr: `دفعة تلقائية: ${rp.description}`,
        body: `Montant: ${rp.amount} MAD`,
        bodyAr: `المبلغ: ${rp.amount} درهم`,
        link: '/finance',
      });
    } catch (e) {
      console.error('[recurring cron] error for', rp.id, e.message);
    }
  }
  console.log(`[recurring cron] processed ${due.length} recurring payment(s)`);
};

module.exports = { getAll, create, update, remove, processDue };
