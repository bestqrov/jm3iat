const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');

// ── helpers ───────────────────────────────────────────────────────────────────

const orgId = (req) => req.organization.id;

// Tenant guard: ensures a record belongs to the caller's organization.
// Sends 404 and returns false when it does not.
async function owned(model, req, res, id = req.params.id) {
  const found = await prisma[model].findFirst({ where: { id, organizationId: orgId(req) }, select: { id: true } });
  if (!found) { res.status(404).json({ message: 'Not found' }); return false; }
  return true;
}

// Validates that every referenced id (productId / clientId from the body) belongs to the org.
async function refsOwned(model, ids, req) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return true;
  const n = await prisma[model].count({ where: { id: { in: unique }, organizationId: orgId(req) } });
  return n === unique.length;
}
const badRef = (res) => res.status(400).json({ message: 'Invalid reference' });

const { withStorage } = require('../../utils/stockStorage');
const { nextNumber } = require('../../utils/sequence');
const { nameKey, phoneKey, conflict, findDuplicate, duplicateResponse } = require('../../utils/duplicates');
const { deleteMeetingCascade } = require('../../utils/meetingCleanup');
const { boardWomenStatus, QUOTA_ERROR } = require('../../utils/womenQuota');

// Board (CA) meetings only — never general assemblies through the coop board screens.
async function ownedBoard(req, res) {
  const m = await prisma.meeting.findFirst({ where: { id: req.params.id, organizationId: orgId(req), meetingType: 'CA' }, select: { id: true } });
  if (!m) { res.status(404).json({ message: 'Not found' }); return false; }
  return true;
}
const MEETING_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'HELD', 'COMPLETED', 'CANCELLED'];

// Stock per product from movements replayed in chronological order.
// ADJUST sets the level (inventory count), so order matters.
function stockFromMovements(movements) {
  const sorted = [...movements].sort((x, y) =>
    (new Date(x.date) - new Date(y.date)) || (new Date(x.createdAt) - new Date(y.createdAt)));
  const stock = {};
  for (const m of sorted) {
    const cur = stock[m.productId] || 0;
    if (m.type === 'IN') stock[m.productId] = cur + m.quantity;
    else if (m.type === 'OUT') stock[m.productId] = cur - m.quantity;
    else stock[m.productId] = m.quantity; // ADJUST
  }
  return stock;
}

// excludeRef: ignore the movements already posted by that document (when it is re-posted)
async function computeStock(organizationId, excludeRef) {
  const movements = await prisma.coopStockMovement.findMany({ where: { organizationId } });
  return stockFromMovements(excludeRef ? movements.filter(m => m.reference !== excludeRef) : movements);
}

// Returns the first product whose requested quantity exceeds what is in stock, or null.
async function findShortage(organizationId, lines, excludeRef) {
  const need = {};
  for (const l of lines) if (l.productId) need[l.productId] = (need[l.productId] || 0) + (l.quantity || 0);
  if (!Object.keys(need).length) return null;
  const stock = await computeStock(organizationId, excludeRef);
  for (const [productId, qty] of Object.entries(need)) {
    const available = stock[productId] || 0;
    if (qty > available + 1e-9) {
      const p = await prisma.coopStockProduct.findUnique({ where: { id: productId }, select: { name: true } });
      return { productId, name: p?.name, available, requested: qty };
    }
  }
  return null;
}
const shortageResponse = (res, s) => res.status(400).json({
  code: 'INSUFFICIENT_STOCK',
  message: `Stock insuffisant pour ${s.name}: disponible ${s.available}, demandé ${s.requested}`,
  messageAr: `المخزون غير كافٍ لـ ${s.name}: المتوفر ${s.available}، المطلوب ${s.requested}`,
  ...s,
});

// Removing a document's postings (plus optional new IN quantities) must not leave any product below zero.
async function findNegativeAfterReversal(organizationId, ref, extraIn = {}) {
  const posted = await prisma.coopStockMovement.findMany({ where: { organizationId, reference: ref }, select: { productId: true } });
  const ids = [...new Set([...posted.map(m => m.productId), ...Object.keys(extraIn)])];
  if (!ids.length) return null;
  const stock = await computeStock(organizationId, ref);
  for (const pid of ids) {
    const level = (stock[pid] || 0) + (extraIn[pid] || 0);
    if (level < -1e-9) {
      const p = await prisma.coopStockProduct.findUnique({ where: { id: pid }, select: { name: true } });
      return { productId: pid, name: p?.name, level };
    }
  }
  return null;
}
const negativeResponse = (res, n) => res.status(400).json({
  code: 'STOCK_WOULD_GO_NEGATIVE',
  message: `Cannot undo: stock of ${n.name} would become ${n.level} (already used or sold)`,
  messageAr: `لا يمكن التراجع: مخزون ${n.name} سيصبح ${n.level} (تم استعماله أو بيعه)`,
  ...n,
});
const reverseRef = (req, ref, type) =>
  prisma.coopStockMovement.deleteMany({ where: { organizationId: orgId(req), reference: ref, ...(type && { type }) } });

const LOW_STOCK_THRESHOLD = 5;
const INVOICE_PREFIX = { FACTURE: 'FA', DEVIS: 'DV', BL: 'BL' };
const INVOICE_STATUSES = ['DRAFT', 'SENT', 'PAID', 'CANCELLED'];
const SALE_STATUSES = ['DRAFT', 'COMPLETED', 'CANCELLED', 'RETURNED'];
const PRODUCTION_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const bad = (res, message, messageAr) => res.status(400).json({ message, ...(messageAr && { messageAr }) });

// Validates invoice/sale lines: description, quantity > 0, unitPrice >= 0.
function invalidLines(items) {
  if (!Array.isArray(items) || items.length === 0) return 'At least one line is required';
  for (const i of items) {
    if (!(num(i.quantity) > 0)) return 'Each line needs a quantity greater than 0';
    if (!(num(i.unitPrice) >= 0)) return 'Each line needs a valid unit price';
  }
  return null;
}

// An invoice is its own revenue only when it is a FACTURE not issued for an existing sale
// (quotes and delivery notes are not revenue; a sale's invoice is already counted with the sale).
const ownRevenue = (i) => i.type === 'FACTURE' && !i.saleId;
const pendingOf = (sales, invoices) =>
  invoices.filter(i => ownRevenue(i) && ['DRAFT', 'SENT'].includes(i.status)).reduce((s, i) => s + i.totalAmount, 0)
  + sales.filter(x => x.status === 'DRAFT').reduce((a, x) => a + x.totalAmount, 0);
// A FACTURE that is not tied to a sale takes its goods out of stock once sent or paid.
const invoicePostsStock = (i) => i.type === 'FACTURE' && !i.saleId && ['SENT', 'PAID'].includes(i.status);

// Revenue = completed sales + paid invoices (both flows exist in the app).
function revenueOf(sales, invoices) {
  const fromSales = sales.filter(x => x.status === 'COMPLETED').reduce((a, x) => a + x.totalAmount, 0);
  const fromInvoices = invoices.filter(i => i.status === 'PAID' && ownRevenue(i)).reduce((a, i) => a + i.totalAmount, 0);
  return { fromSales, fromInvoices, total: fromSales + fromInvoices };
}

// ── Stats ─────────────────────────────────────────────────────────────────────

exports.getStats = async (req, res) => {
  try {
    const id = orgId(req);
    const [products, movements, shares, invoices, members, sales] = await Promise.all([
      prisma.coopStockProduct.findMany({ where: { organizationId: id, isActive: true } }),
      prisma.coopStockMovement.findMany({ where: { organizationId: id } }),
      prisma.coopMemberShare.findMany({ where: { organizationId: id } }),
      prisma.coopInvoice.findMany({ where: { organizationId: id } }),
      prisma.member.findMany({ where: { organizationId: id, isActive: true } }),
      prisma.coopSale.findMany({ where: { organizationId: id } }),
    ]);

    const stockMap = stockFromMovements(movements);
    const revenue = revenueOf(sales, invoices);

    const totalShares = shares.reduce((s, x) => s + x.sharesCount, 0);
    const paidShares  = shares.reduce((s, x) => s + x.sharesPaid, 0);
    const totalRevenue = revenue.total;
    const pendingRevenue = pendingOf(sales, invoices);
    const org = await prisma.organization.findUnique({ where: { id }, select: { partsValeur: true, capitalSocial: true } });

    res.json({
      activeProducts: products.length,
      membersWithShares: shares.length,
      totalMembers: members.length,
      totalShares,
      paidShares,
      shareValue: org?.partsValeur || 0,
      capitalSocial: org?.capitalSocial || 0,
      totalRevenue,
      revenueFromSales: revenue.fromSales,
      revenueFromInvoices: revenue.fromInvoices,
      pendingRevenue,
      subscribedCapital: totalShares * (org?.partsValeur || 0),
      paidCapital: paidShares * (org?.partsValeur || 0),
      invoiceCount: invoices.length,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      lowStockProducts: products.filter(p => (stockMap[p.id] || 0) <= LOW_STOCK_THRESHOLD).length,
      stockSummary: withStorage(products, movements).map(p => ({
        id: p.id, name: p.name, stock: stockMap[p.id] || 0, unit: p.unit,
        storageConditions: p.storageConditions, storageTreatment: p.storageTreatment,
        lastDepositAt: p.lastDepositAt, lastWithdrawalAt: p.lastWithdrawalAt,
        daysStored: p.daysStored, nextExpiryAt: p.nextExpiryAt, alerts: p.alerts,
      })),
    });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Stock Products ────────────────────────────────────────────────────────────

exports.getProducts = async (req, res) => {
  try {
    const products = await prisma.coopStockProduct.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { createdAt: 'desc' },
    });
    const movements = await prisma.coopStockMovement.findMany({ where: { organizationId: orgId(req) } });
    const stockMap = stockFromMovements(movements);
    res.json(withStorage(products, movements).map(p => ({ ...p, currentStock: stockMap[p.id] || 0 })));
  } catch (err) {
    serverError(res, err);
  }
};

const STORAGE_DAYS = ['shelfLifeDays', 'maxStorageDays'];
const invalidStorage = (body) => STORAGE_DAYS.some(k => body[k] !== undefined && body[k] !== null && body[k] !== ''
  && !(Number.isInteger(num(body[k])) && num(body[k]) >= 1 && num(body[k]) <= 36500));
const storageResponse = (res) => bad(res, 'Les durées doivent être un nombre de jours entier (1 ou plus)', 'المدد يجب أن تكون عدداً صحيحاً من الأيام (1 أو أكثر)');
// Fields missing from the body are left alone; empty ones are cleared
const storageFields = (body) => Object.fromEntries([
  ...STORAGE_DAYS.map(k => [k, Number(body[k]) || null]),
  ...['storageConditions', 'storageTreatment'].map(k => [k, String(body[k] ?? '').trim() || null]),
].filter(([k]) => body[k] !== undefined));

exports.createProduct = async (req, res) => {
  try {
    const { name, nameAr, unit, category, description } = req.body;
    if (!name || !String(name).trim()) return bad(res, 'name required', 'اسم المنتوج مطلوب');
    if (invalidStorage(req.body)) return storageResponse(res);
    const sameP = await prisma.coopStockProduct.findMany({ where: { organizationId: orgId(req) }, select: { name: true } });
    if (sameP.some((p) => nameKey(p.name) === nameKey(name))) return conflict(res, 'This product already exists', 'هذا المنتوج موجود مسبقاً في المخزون.', 'name');
    const product = await prisma.coopStockProduct.create({
      data: { organizationId: orgId(req), name, nameAr, unit: unit || 'unité', category, description, ...storageFields(req.body) },
    });
    res.status(201).json(product);
  } catch (err) {
    serverError(res, err);
  }
};

exports.updateProduct = async (req, res) => {
  try {
    if (!(await owned('coopStockProduct', req, res))) return;
    const { name, nameAr, unit, category, description, isActive } = req.body;
    if (invalidStorage(req.body)) return storageResponse(res);
    const product = await prisma.coopStockProduct.update({
      where: { id: req.params.id },
      data: { name, nameAr, unit, category, description, isActive, ...storageFields(req.body) },
    });
    res.json(product);
  } catch (err) {
    serverError(res, err);
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    if (!(await owned('coopStockProduct', req, res))) return;
    const pid = req.params.id;
    const [mv, si, ii, pi] = await Promise.all([
      prisma.coopStockMovement.count({ where: { productId: pid } }),
      prisma.coopSaleItem.count({ where: { productId: pid } }),
      prisma.coopInvoiceItem.count({ where: { productId: pid } }),
      prisma.coopProduction.count({ where: { productId: pid } }),
    ]);
    if (mv + si + ii + pi > 0) {
      return bad(res, 'Product is used in movements, sales, invoices or production — deactivate it instead',
        'المنتوج مستعمل في الحركات أو المبيعات أو الفواتير أو الإنتاج — يمكنك تعطيله بدل حذفه');
    }
    await prisma.coopStockProduct.delete({ where: { id: pid } });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Stock Movements ───────────────────────────────────────────────────────────

exports.getMovements = async (req, res) => {
  try {
    const { productId } = req.query;
    const where = { organizationId: orgId(req) };
    if (productId) where.productId = productId;
    const movements = await prisma.coopStockMovement.findMany({
      where,
      include: { product: { select: { name: true, unit: true } } },
      orderBy: { date: 'desc' },
    });
    res.json(movements);
  } catch (err) {
    serverError(res, err);
  }
};

exports.createMovement = async (req, res) => {
  try {
    const { productId, type, quantity, unitPrice, date, expiryDate, reference, notes, supplierId } = req.body;
    if (!productId || !type) return bad(res, 'productId and type required', 'المنتوج والنوع مطلوبان');
    if (!['IN', 'OUT', 'ADJUST'].includes(type)) return bad(res, 'Invalid type');
    const q = num(quantity);
    if (type === 'ADJUST' ? !(q >= 0) : !(q > 0)) {
      return bad(res, type === 'ADJUST' ? 'quantity must be ≥ 0' : 'quantity must be > 0', 'الكمية غير صالحة');
    }
    if (date && isNaN(new Date(date))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    if (type === 'IN' && expiryDate && !(new Date(expiryDate) >= new Date(date || new Date().toISOString().slice(0, 10)))) {
      return bad(res, 'La date de péremption doit suivre la date de dépôt', 'تاريخ انتهاء الصلاحية يجب أن يكون بعد تاريخ الإيداع');
    }
    if (!(await refsOwned('coopStockProduct', [productId], req))) return badRef(res);
    if (supplierId && !(await refsOwned('coopClient', [supplierId], req))) return badRef(res);
    if (type === 'OUT') {
      const s = await findShortage(orgId(req), [{ productId, quantity: q }]);
      if (s) return shortageResponse(res, s);
    }
    const movement = await prisma.coopStockMovement.create({
      data: {
        organizationId: orgId(req),
        productId,
        type,
        quantity: parseFloat(quantity),
        unitPrice: unitPrice ? parseFloat(unitPrice) : null,
        date: date ? new Date(date) : new Date(),
        expiryDate: type === 'IN' && expiryDate ? new Date(expiryDate) : null,
        reference,
        notes,
        supplierId: type === 'IN' && supplierId ? supplierId : null,
      },
    });
    res.status(201).json(movement);
  } catch (err) {
    serverError(res, err);
  }
};

exports.deleteMovement = async (req, res) => {
  try {
    if (!(await owned('coopStockMovement', req, res))) return;
    const mv = await prisma.coopStockMovement.findUnique({ where: { id: req.params.id } });
    if (mv.reference) {
      const oid = orgId(req);
      const [s, p, i] = await Promise.all([
        prisma.coopSale.count({ where: { organizationId: oid, saleNumber: mv.reference } }),
        prisma.coopProduction.count({ where: { organizationId: oid, batchNumber: mv.reference } }),
        prisma.coopInvoice.count({ where: { organizationId: oid, number: mv.reference } }),
      ]);
      if (s + p + i > 0) return bad(res, 'This movement was posted by a sale, invoice or production batch — change that document instead',
        'هذه الحركة ناتجة عن بيع أو فاتورة أو دفعة إنتاج — عدّل الوثيقة نفسها بدل حذف الحركة');
    }
    if (mv.type !== 'OUT') {
      const stock = stockFromMovements((await prisma.coopStockMovement.findMany({ where: { organizationId: orgId(req), productId: mv.productId } })).filter(m => m.id !== mv.id));
      if ((stock[mv.productId] || 0) < -1e-9) return bad(res, 'Deleting this movement would make the stock negative', 'حذف هذه الحركة سيجعل المخزون سالباً');
    }
    await prisma.coopStockMovement.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Member Shares ─────────────────────────────────────────────────────────────

exports.getMemberShares = async (req, res) => {
  try {
    const shares = await prisma.coopMemberShare.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { memberName: 'asc' },
    });
    res.json(shares);
  } catch (err) {
    serverError(res, err);
  }
};

exports.upsertMemberShare = async (req, res) => {
  try {
    const { memberId, memberName, sharesCount, sharesPaid, paidAt, notes } = req.body;
    if (!memberId || !memberName) return bad(res, 'memberId and memberName required', 'العضو مطلوب');
    const sc = num(sharesCount || 0), sp = num(sharesPaid || 0);
    if (!(sc >= 0) || !(sp >= 0)) return bad(res, 'Shares must be numbers ≥ 0', 'عدد الحصص يجب أن يكون رقماً موجباً');
    if (sp > sc) return bad(res, 'Paid shares cannot exceed subscribed shares', 'الحصص المدفوعة لا يمكن أن تتجاوز الحصص المكتتبة');
    if (!(await refsOwned('member', [memberId], req))) return badRef(res);
    const share = await prisma.coopMemberShare.upsert({
      where: { organizationId_memberId: { organizationId: orgId(req), memberId } },
      update: {
        memberName,
        sharesCount: parseFloat(sharesCount) || 0,
        sharesPaid:  parseFloat(sharesPaid)  || 0,
        paidAt:  paidAt ? new Date(paidAt) : null,
        notes,
      },
      create: {
        organizationId: orgId(req),
        memberId,
        memberName,
        sharesCount: parseFloat(sharesCount) || 0,
        sharesPaid:  parseFloat(sharesPaid)  || 0,
        paidAt:  paidAt ? new Date(paidAt) : null,
        notes,
      },
    });
    res.json(share);
  } catch (err) {
    serverError(res, err);
  }
};

exports.deleteMemberShare = async (req, res) => {
  try {
    if (!(await owned('coopMemberShare', req, res))) return;
    await prisma.coopMemberShare.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Invoices / Devis / BL ─────────────────────────────────────────────────────

exports.getInvoices = async (req, res) => {
  try {
    const { type, status } = req.query;
    const where = { organizationId: orgId(req) };
    if (type) where.type = type;
    if (status) where.status = status;
    const invoices = await prisma.coopInvoice.findMany({
      where,
      include: { items: { include: { product: { select: { name: true, unit: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(invoices);
  } catch (err) {
    serverError(res, err);
  }
};

exports.createInvoice = async (req, res) => {
  try {
    const { type = 'FACTURE', clientName, clientPhone, clientAddress, date, dueDate, notes, saleId, items = [] } = req.body;
    if (!clientName || !String(clientName).trim()) return bad(res, 'clientName required', 'اسم الزبون مطلوب');
    if (!INVOICE_PREFIX[type]) return bad(res, 'Invalid type');
    const lineErr = invalidLines(items);
    if (lineErr) return bad(res, lineErr, 'أضف سطراً واحداً على الأقل بكمية وثمن صالحين');
    if ((date && isNaN(new Date(date))) || (dueDate && isNaN(new Date(dueDate)))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    if (!(await refsOwned('coopStockProduct', items.map(i => i.productId), req))) return badRef(res);
    if (saleId && !(await refsOwned('coopSale', [saleId], req))) return badRef(res);
    const number = await nextNumber(orgId(req), INVOICE_PREFIX[type], { model: 'coopInvoice', field: 'number' });
    const totalAmount = items.reduce((s, item) => s + (parseFloat(item.quantity) * parseFloat(item.unitPrice)), 0);
    const invoice = await prisma.coopInvoice.create({
      data: {
        organizationId: orgId(req),
        type,
        number,
        clientName,
        clientPhone,
        clientAddress,
        totalAmount,
        date: date ? new Date(date) : new Date(),
        dueDate: dueDate ? new Date(dueDate) : null,
        notes,
        saleId: saleId || null,
        items: {
          create: items.map(item => ({
            productId:   item.productId || null,
            description: item.description,
            quantity:    parseFloat(item.quantity),
            unitPrice:   parseFloat(item.unitPrice),
            subtotal:    parseFloat(item.quantity) * parseFloat(item.unitPrice),
          })),
        },
      },
      include: { items: true },
    });
    res.status(201).json(invoice);
  } catch (err) {
    serverError(res, err);
  }
};

exports.updateInvoice = async (req, res) => {
  try {
    if (!(await owned('coopInvoice', req, res))) return;
    if (Array.isArray(req.body.items) && !(await refsOwned('coopStockProduct', req.body.items.map(i => i.productId), req))) return badRef(res);
    const { clientName, clientPhone, clientAddress, status, date, dueDate, notes, items } = req.body;
    if (status !== undefined && !INVOICE_STATUSES.includes(status)) return bad(res, 'Invalid status');
    const current = await prisma.coopInvoice.findUnique({ where: { id: req.params.id } });
    if (items !== undefined) {
      if (['PAID', 'CANCELLED'].includes(current.status)) {
        return bad(res, 'Lines of a paid or cancelled invoice cannot be changed', 'لا يمكن تعديل سطور فاتورة مدفوعة أو ملغاة');
      }
      const lineErr = invalidLines(items);
      if (lineErr) return bad(res, lineErr, 'أضف سطراً واحداً على الأقل بكمية وثمن صالحين');
    }
    if ((date && isNaN(new Date(date))) || (dueDate && isNaN(new Date(dueDate)))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    const wasPosted = invoicePostsStock(current);
    const nowPosted = invoicePostsStock({ ...current, status: status ?? current.status });
    if (nowPosted && (!wasPosted || items !== undefined)) {
      const lines = items !== undefined
        ? items.map(i => ({ productId: i.productId, quantity: num(i.quantity) || 0 }))
        : await prisma.coopInvoiceItem.findMany({ where: { invoiceId: current.id } });
      const short = await findShortage(orgId(req), lines, wasPosted ? current.number : undefined);
      if (short) return shortageResponse(res, short);
    }
    const data = { clientName, clientPhone, clientAddress, status, notes };
    if (date) data.date = new Date(date);
    if (dueDate !== undefined) data.dueDate = dueDate ? new Date(dueDate) : null;
    if (items !== undefined) {
      data.totalAmount = items.reduce((s, i) => s + (parseFloat(i.quantity) * parseFloat(i.unitPrice)), 0);
      data.items = {
        deleteMany: {},
        create: items.map(item => ({
          productId:   item.productId || null,
          description: item.description,
          quantity:    parseFloat(item.quantity),
          unitPrice:   parseFloat(item.unitPrice),
          subtotal:    parseFloat(item.quantity) * parseFloat(item.unitPrice),
        })),
      };
    }
    const invoice = await prisma.coopInvoice.update({
      where: { id: req.params.id },
      data,
      include: { items: true },
    });
    if (wasPosted && (!nowPosted || items !== undefined)) await reverseRef(req, current.number, 'OUT');
    if (nowPosted && (!wasPosted || items !== undefined)) {
      for (const it of invoice.items) {
        if (it.productId) await prisma.coopStockMovement.create({ data: {
          organizationId: orgId(req), productId: it.productId, type: 'OUT', quantity: it.quantity, unitPrice: it.unitPrice,
          reference: invoice.number, notes: `Sortie automatique depuis facture ${invoice.number}`, date: new Date(),
        } });
      }
    }
    res.json(invoice);
  } catch (err) {
    serverError(res, err);
  }
};

exports.deleteInvoice = async (req, res) => {
  try {
    if (!(await owned('coopInvoice', req, res))) return;
    const inv = await prisma.coopInvoice.findUnique({ where: { id: req.params.id } });
    if (inv.status !== 'DRAFT') {
      return bad(res, 'Only draft documents can be deleted — cancel it instead', 'لا يمكن حذف إلا المسودات — قم بإلغاء الوثيقة بدل حذفها');
    }
    await prisma.coopInvoice.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Reports ───────────────────────────────────────────────────────────────────

exports.getReports = async (req, res) => {
  try {
    const id = orgId(req);
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();
    const from = new Date(Date.UTC(year, 0, 1));
    const to = new Date(Date.UTC(year + 1, 0, 1));

    // Year and month are both taken from the document date (not its creation time)
    const [movements, invoices, sales, shares, products] = await Promise.all([
      prisma.coopStockMovement.findMany({ where: { organizationId: id } }),
      prisma.coopInvoice.findMany({ where: { organizationId: id, date: { gte: from, lt: to } } }),
      prisma.coopSale.findMany({ where: { organizationId: id, date: { gte: from, lt: to } } }),
      prisma.coopMemberShare.findMany({ where: { organizationId: id } }),
      prisma.coopStockProduct.findMany({ where: { organizationId: id } }),
    ]);

    const monthlyRevenue = Array(12).fill(0);
    invoices.filter(i => i.status === 'PAID' && ownRevenue(i))
      .forEach(i => { monthlyRevenue[new Date(i.date).getUTCMonth()] += i.totalAmount; });
    sales.filter(x => x.status === 'COMPLETED')
      .forEach(x => { monthlyRevenue[new Date(x.date).getUTCMonth()] += x.totalAmount; });
    const revenue = revenueOf(sales, invoices);

    // Stock value = current quantity × weighted average cost of IN movements
    const stockMap = stockFromMovements(movements);
    const cost = {};
    for (const m of movements) {
      if (m.type === 'IN' && m.unitPrice) {
        cost[m.productId] = cost[m.productId] || { q: 0, v: 0 };
        cost[m.productId].q += m.quantity; cost[m.productId].v += m.quantity * m.unitPrice;
      }
    }
    const stockValue = products.map(p => {
      const qty = stockMap[p.id] || 0;
      const avg = cost[p.id] && cost[p.id].q ? cost[p.id].v / cost[p.id].q : 0;
      return { id: p.id, name: p.name, unit: p.unit, quantity: qty, averageCost: avg, value: Math.max(0, qty) * avg };
    });

    const org = await prisma.organization.findUnique({ where: { id }, select: { partsValeur: true } });
    const partsValeur = org?.partsValeur || 0;
    const totalCapital = shares.reduce((s, x) => s + x.sharesCount * partsValeur, 0);
    const paidCapital  = shares.reduce((s, x) => s + x.sharesPaid  * partsValeur, 0);

    res.json({
      year,
      monthlyRevenue,
      totalRevenue: revenue.total,
      revenueFromSales: revenue.fromSales,
      revenueFromInvoices: revenue.fromInvoices,
      pendingRevenue: pendingOf(sales, invoices),
      invoicesByStatus: {
        DRAFT:     invoices.filter(i => i.status === 'DRAFT').length,
        SENT:      invoices.filter(i => i.status === 'SENT').length,
        PAID:      invoices.filter(i => i.status === 'PAID').length,
        CANCELLED: invoices.filter(i => i.status === 'CANCELLED').length,
      },
      stockValue,
      totalStockValue: stockValue.reduce((a, x) => a + x.value, 0),
      totalCapital,
      paidCapital,
      totalShares: shares.reduce((s, x) => s + x.sharesCount, 0),
    });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Board meetings (مجلس الإدارة) ─────────────────────────────────────────────

exports.getBoardMeetings = async (req, res) => {
  try {
    const meetings = await prisma.meeting.findMany({
      where: { organizationId: orgId(req), meetingType: 'CA' },
      include: { decisions: true },
      orderBy: { date: 'desc' },
    });
    res.json(meetings);
  } catch (err) { serverError(res, err); }
};

exports.createBoardMeeting = async (req, res) => {
  try {
    const { title, date, location, agenda, pvContent, sessionType } = req.body;
    if (!date || isNaN(new Date(date))) return bad(res, 'A valid date is required', 'التاريخ مطلوب');
    if (sessionType && !['ORDINARY', 'EXTRAORDINARY'].includes(sessionType)) return bad(res, 'Invalid sessionType');
    if (!(await boardWomenStatus(orgId(req))).ok) return res.status(403).json(QUOTA_ERROR);
    const meeting = await prisma.meeting.create({
      data: {
        organizationId: orgId(req),
        meetingType: 'CA',
        sessionType: sessionType || 'ORDINARY',
        title: title || (sessionType === 'EXTRAORDINARY' ? 'اجتماع استثنائي لمجلس الإدارة' : 'اجتماع عادي لمجلس الإدارة'),
        date: new Date(date),
        location: location || null,
        agenda: agenda || null,
        pvContent: pvContent || null,
        status: 'SCHEDULED',
      },
    });
    res.json(meeting);
  } catch (err) { serverError(res, err); }
};

exports.updateBoardMeeting = async (req, res) => {
  try {
    if (!(await ownedBoard(req, res))) return;
    const { title, date, location, agenda, pvContent, status, sessionType } = req.body;
    if (date && isNaN(new Date(date))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    if (status && !MEETING_STATUSES.includes(status)) return bad(res, 'Invalid status');
    if (sessionType && !['ORDINARY', 'EXTRAORDINARY'].includes(sessionType)) return bad(res, 'Invalid sessionType');
    const meeting = await prisma.meeting.update({
      where: { id: req.params.id },
      data: {
        ...(title      && { title }),
        ...(date       && { date: new Date(date) }),
        ...(location   !== undefined && { location }),
        ...(agenda     !== undefined && { agenda }),
        ...(pvContent  !== undefined && { pvContent }),
        ...(status     && { status }),
        ...(sessionType && { sessionType }),
      },
      include: { decisions: true },
    });
    res.json(meeting);
  } catch (err) { serverError(res, err); }
};

exports.deleteBoardMeeting = async (req, res) => {
  try {
    if (!(await ownedBoard(req, res))) return;
    await deleteMeetingCascade(req.params.id);
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

exports.addBoardDecision = async (req, res) => {
  try {
    if (!(await ownedBoard(req, res))) return;
    const { description, assignedTo, dueDate } = req.body;
    if (!description || !String(description).trim()) return bad(res, 'description required', 'نص القرار مطلوب');
    if (dueDate && isNaN(new Date(dueDate))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    const decision = await prisma.decision.create({
      data: {
        meetingId: req.params.id,
        description,
        assignedTo: assignedTo || null,
        dueDate: dueDate ? new Date(dueDate) : null,
        status: 'PENDING',
      },
    });
    res.json(decision);
  } catch (err) { serverError(res, err); }
};

exports.updateBoardDecision = async (req, res) => {
  try {
    const { status, description } = req.body;
    if (status && !['PENDING', 'IN_PROGRESS', 'DONE', 'COMPLETED', 'CANCELLED'].includes(status)) return bad(res, 'Invalid status');
    if (!(await ownedBoard(req, res))) return;
    const dec = await prisma.decision.findFirst({ where: { id: req.params.decisionId, meetingId: req.params.id } });
    if (!dec) return res.status(404).json({ message: 'Not found' });
    const d = await prisma.decision.update({
      where: { id: req.params.decisionId },
      data: { ...(status && { status }), ...(description && { description }) },
    });
    res.json(d);
  } catch (err) { serverError(res, err); }
};

// ── Cooperative projects & partnerships ───────────────────────────────────────

const COOP_PROJECT_TYPES = ['INTERNE', 'PARTENARIAT', 'FINANCEMENT'];
const coopProjectWhere = (req) => ({ id: req.params.id, organizationId: orgId(req), type: { in: COOP_PROJECT_TYPES } });
async function ownedCoopProject(req, res) {
  if (await prisma.project.findFirst({ where: coopProjectWhere(req), select: { id: true } })) return true;
  res.status(404).json({ message: 'Not found' }); return false;
}

// Guard for the follow-up routes (milestones, funding, technical card)
exports.requireCoopProject = async (req, res, next) => {
  try {
    if (!(await ownedCoopProject(req, res))) return;
    req.coopProject = true; // words the technical card for a cooperative
    req.params.projectId = req.params.id; // name used by the funding controller
    next();
  } catch (err) { serverError(res, err); }
};

exports.getCoopProjects = async (req, res) => {
  try {
    const where = { organizationId: orgId(req), type: { in: COOP_PROJECT_TYPES } };
    if (req.query.status) where.status = req.query.status;
    const projects = await prisma.project.findMany({
      where,
      include: { funding: { select: { fundedAmount: true, totalBudget: true } }, milestones: { select: { status: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(projects);
  } catch (err) { serverError(res, err); }
};

exports.getCoopProject = async (req, res) => {
  try {
    const project = await prisma.project.findFirst({
      where: coopProjectWhere(req),
    });
    if (!project) return res.status(404).json({ message: 'Not found' });
    res.json(project);
  } catch (err) { serverError(res, err); }
};

exports.createCoopProject = async (req, res) => {
  try {
    const { title, type, status, description, location, code, manager,
            generalGoal, specificGoals, beneficiaries, partnerName, budget, startDate, endDate } = req.body;
    if (!title || !String(title).trim()) return bad(res, 'title required', 'عنوان المشروع مطلوب');
    if (type && !COOP_PROJECT_TYPES.includes(type)) return bad(res, 'Invalid type');
    if (budget !== undefined && budget !== '' && budget !== null && !(num(budget) >= 0)) return bad(res, 'Invalid budget', 'الميزانية غير صالحة');
    const parsedBudget = budget ? parseFloat(budget) : null;
    // Auto-initialise the technical card (fiche technique) with project data
    const technicalCard = {
      totalCost: parsedBudget || '',
      components: '',
      partners: [{ name: '', amount: '', percentage: '' }],
    };
    const project = await prisma.project.create({
      data: {
        organizationId: orgId(req),
        title,
        type: type || 'INTERNE',
        status: status || 'PLANNED',
        description: description || null,
        location: location || null,
        code: code || null,
        manager: manager || null,
        generalGoal: generalGoal || (partnerName ? `Partenaire: ${partnerName}` : null),
        specificGoals: specificGoals || null,
        beneficiaries: beneficiaries || null,
        budget: parsedBudget,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        technicalCard,
        funding: { create: { totalBudget: parsedBudget || 0 } },
      },
    });
    res.json(project);
  } catch (err) { serverError(res, err); }
};

exports.updateCoopProject = async (req, res) => {
  try {
    if (!(await ownedCoopProject(req, res))) return;
    const { title, type, status, description, location, code, manager,
            generalGoal, specificGoals, beneficiaries, partnerName, budget, startDate, endDate } = req.body;
    if (type !== undefined && !COOP_PROJECT_TYPES.includes(type)) return bad(res, 'Invalid type');
    if (budget !== undefined && budget !== '' && budget !== null && !(num(budget) >= 0)) return bad(res, 'Invalid budget', 'الميزانية غير صالحة');
    const project = await prisma.project.update({
      where: { id: req.params.id },
      data: {
        ...(title        !== undefined && { title }),
        ...(type         !== undefined && { type }),
        ...(status       !== undefined && { status }),
        ...(description  !== undefined && { description }),
        ...(location     !== undefined && { location }),
        ...(code         !== undefined && { code }),
        ...(manager      !== undefined && { manager }),
        ...((generalGoal !== undefined || partnerName !== undefined) && { generalGoal: generalGoal || (partnerName ? `Partenaire: ${partnerName}` : null) }),
        ...(specificGoals !== undefined && { specificGoals }),
        ...(beneficiaries !== undefined && { beneficiaries }),
        ...(budget       !== undefined && { budget: budget ? parseFloat(budget) : null }),
        ...(startDate    !== undefined && { startDate: startDate ? new Date(startDate) : null }),
        ...(endDate      !== undefined && { endDate: endDate ? new Date(endDate) : null }),
      },
    });
    // The funding follow-up uses the project's budget
    if (budget !== undefined) {
      const totalBudget = project.budget || 0;
      await prisma.funding.upsert({ where: { projectId: project.id }, update: { totalBudget }, create: { projectId: project.id, totalBudget } });
    }
    res.json(project);
  } catch (err) { serverError(res, err); }
};

exports.deleteCoopProject = async (req, res) => {
  try {
    if (!(await ownedCoopProject(req, res))) return;
    const projectId = req.params.id;
    // Requests and documents are kept, without their link to the project
    await prisma.$transaction([
      prisma.fundingEntry.deleteMany({ where: { funding: { projectId } } }),
      prisma.funding.deleteMany({ where: { projectId } }),
      prisma.projectMilestone.deleteMany({ where: { projectId } }),
      prisma.request.updateMany({ where: { projectId }, data: { projectId: null } }),
      prisma.document.updateMany({ where: { projectId }, data: { projectId: null } }),
      prisma.project.delete({ where: { id: projectId } }),
    ]);
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCTION
// ══════════════════════════════════════════════════════════════════════════════

// Stock effect of a completed batch: finished product IN, raw-material inputs OUT.
// All movements carry the batch number as reference so they can be reversed.
async function postProductionStock(req, prod) {
  let linkedProductId = prod.productId;
  if (!linkedProductId && prod.productName) {
    const found = await prisma.coopStockProduct.findFirst({ where: { organizationId: orgId(req), name: prod.productName } });
    linkedProductId = found
      ? found.id
      : (await prisma.coopStockProduct.create({ data: { organizationId: orgId(req), name: prod.productName, unit: 'unité' } })).id;
    await prisma.coopProduction.update({ where: { id: prod.id }, data: { productId: linkedProductId } });
  }
  const qty = (prod.actualQty ?? prod.plannedQty) || 0;
  if (linkedProductId && qty > 0) {
    await prisma.coopStockMovement.create({
      data: {
        organizationId: orgId(req), productId: linkedProductId, type: 'IN', quantity: qty,
        unitPrice: prod.productionCost / qty, reference: prod.batchNumber,
        notes: `إنتاج مكتمل — ${prod.batchNumber}`, date: new Date(),
      },
    });
  }
  const inputs = await prisma.coopProductionInput.findMany({ where: { productionId: prod.id } });
  for (const inp of inputs) {
    if (inp.productId && inp.quantity > 0) {
      await prisma.coopStockMovement.create({
        data: {
          organizationId: orgId(req), productId: inp.productId, type: 'OUT', quantity: inp.quantity,
          unitPrice: inp.unitPrice || 0, reference: prod.batchNumber,
          notes: `استهلاك مواد أولية — ${prod.batchNumber}`, date: new Date(),
        },
      });
    }
  }
}

const reverseProductionStock = (req, batchNumber) => reverseRef(req, batchNumber);

function invalidProductionNumbers({ plannedQty, actualQty, inputs }) {
  if (plannedQty !== undefined && plannedQty !== '' && !(num(plannedQty) >= 0)) return 'plannedQty must be a number ≥ 0';
  if (actualQty !== undefined && actualQty !== null && actualQty !== '' && !(num(actualQty) >= 0)) return 'actualQty must be a number ≥ 0';
  if (Array.isArray(inputs)) {
    for (const i of inputs) {
      if (!(num(i.quantity) >= 0)) return 'Each input needs a quantity ≥ 0';
      if (i.unitPrice !== undefined && i.unitPrice !== '' && !(num(i.unitPrice) >= 0)) return 'Each input needs a valid unit price';
    }
  }
  return null;
}

const RISK_TYPES = ['CLIMATE', 'WATER', 'PESTS', 'QUALITY', 'MARKET', 'FINANCIAL', 'LABOR', 'OTHER'];
const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH'];
const RISK_SUPPORT = ['ACCOMPAGNEMENT', 'INFORMATION', 'ASSISTANCE', 'ORIENTATION'];
const text = (v) => (v === undefined || v === null ? '' : String(v).trim()) || null;

// Agricultural campaign fields: "2026/2027", and a year that belongs to it.
function invalidCampaign(campaign, year) {
  if (campaign) {
    const m = /^(\d{4})\/(\d{4})$/.exec(campaign);
    if (!m || Number(m[2]) !== Number(m[1]) + 1) return ['Campagne agricole invalide (ex: 2026/2027)', 'الموسم الفلاحي غير صالح (مثال: 2026/2027)'];
    if (year && !m.slice(1).map(Number).includes(Number(year))) return ["L'année ne correspond pas à la campagne agricole", 'السنة لا تنتمي إلى الموسم الفلاحي'];
  }
  if (year && !(Number.isInteger(Number(year)) && Number(year) >= 1900 && Number(year) <= 2200)) return ['Année invalide', 'السنة غير صالحة'];
  return null;
}

function invalidRisks(risks) {
  const ok = risks === undefined || (Array.isArray(risks) && risks.every(r => r
    && RISK_TYPES.includes(r.type)
    && (r.level === undefined || RISK_LEVELS.includes(r.level))
    && (r.support === undefined || (Array.isArray(r.support) && r.support.every(x => RISK_SUPPORT.includes(x))))));
  return ok ? null : ['Risque invalide', 'بيانات المخاطر غير صالحة'];
}

const productionDetailsError = (body, existing = {}) =>
  invalidCampaign(
    body.campaign !== undefined ? text(body.campaign) : existing.campaign,
    body.year !== undefined ? body.year : existing.year,
  ) || invalidRisks(body.risks);

// Only the fields present in the body, so partial updates (status change) leave the rest alone.
function productionDetails({ sector, campaign, year, quality, risks }) {
  return {
    ...(sector   !== undefined && { sector: text(sector) }),
    ...(campaign !== undefined && { campaign: text(campaign) }),
    ...(year     !== undefined && { year: year ? Number(year) : null }),
    ...(quality  !== undefined && { quality: text(quality) }),
    ...(risks    !== undefined && {
      risks: risks.map(r => ({
        type: r.type, level: r.level || 'MEDIUM', description: text(r.description),
        support: [...new Set(r.support || [])], action: text(r.action),
      })),
    }),
  };
}

exports.getProductions = async (req, res) => {
  try {
    const prods = await prisma.coopProduction.findMany({
      where: { organizationId: orgId(req) },
      include: { product: true, inputs: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(prods);
  } catch (err) { serverError(res, err); }
};

exports.createProduction = async (req, res) => {
  try {
    const { productId, productName, plannedQty, productionCost, startDate, endDate, notes, inputs = [] } = req.body;
    const numErr = invalidProductionNumbers({ plannedQty, inputs });
    if (numErr) return bad(res, numErr, 'الكميات أو الأثمنة غير صالحة');
    const details = productionDetailsError(req.body);
    if (details) return bad(res, ...details);
    if (!productId && !(productName && String(productName).trim())) return bad(res, 'Product required', 'المنتوج مطلوب');
    if (!(await refsOwned('coopStockProduct', [productId, ...inputs.map(i => i.productId)], req))) return badRef(res);
    const batchNumber = await nextNumber(orgId(req), 'PROD', { model: 'coopProduction', field: 'batchNumber' });
    // Auto-calculate cost from inputs when inputs have prices
    const inputsTotal = inputs.reduce((s, i) => s + (parseFloat(i.quantity) || 0) * (parseFloat(i.unitPrice) || 0), 0);
    const finalCost = inputsTotal > 0 ? inputsTotal : (parseFloat(productionCost) || 0);
    const prod = await prisma.coopProduction.create({
      data: {
        organizationId: orgId(req),
        batchNumber,
        productId:      productId || null,
        productName:    productName || 'منتج غير محدد',
        plannedQty:     parseFloat(plannedQty) || 0,
        productionCost: finalCost,
        ...productionDetails(req.body),
        startDate:      startDate ? new Date(startDate) : null,
        endDate:        endDate   ? new Date(endDate)   : null,
        notes:          notes || null,
        inputs: {
          create: inputs.map(inp => ({
            productId:   inp.productId || null,
            description: inp.description,
            quantity:    parseFloat(inp.quantity) || 0,
            unit:        inp.unit || 'unité',
            unitPrice:   parseFloat(inp.unitPrice) || 0,
            quality:     text(inp.quality),
          })),
        },
      },
      include: { product: true, inputs: { include: { product: true } } },
    });
    res.json(prod);
  } catch (err) { serverError(res, err); }
};

exports.updateProduction = async (req, res) => {
  try {
    const { productId, productName, plannedQty, actualQty, productionCost, startDate, endDate, notes, status, inputs } = req.body;
    const existing = await prisma.coopProduction.findFirst({ where: { id: req.params.id, organizationId: orgId(req) } });
    if (!existing) return res.status(404).json({ message: 'Not found' });
    if (!(await refsOwned('coopStockProduct', [productId, ...(Array.isArray(inputs) ? inputs.map(i => i.productId) : [])], req))) return badRef(res);
    if (status !== undefined && !PRODUCTION_STATUSES.includes(status)) return bad(res, 'Invalid status');
    const numErr = invalidProductionNumbers({ plannedQty, actualQty, inputs });
    if (numErr) return bad(res, numErr, 'الكميات أو الأثمنة غير صالحة');
    const details = productionDetailsError(req.body, existing);
    if (details) return bad(res, ...details);

    const wasCompleted = existing.status === 'COMPLETED';
    const nowCompleted = (status ?? existing.status) === 'COMPLETED';

    // Completing a batch consumes its raw materials: make sure they are in stock
    // (when it is re-posted, its own previous postings are left out of the count)
    if (nowCompleted) {
      const lines = Array.isArray(inputs)
        ? inputs.map(i => ({ productId: i.productId, quantity: num(i.quantity) || 0 }))
        : (await prisma.coopProductionInput.findMany({ where: { productionId: existing.id } }));
      const short = await findShortage(orgId(req), lines, wasCompleted ? existing.batchNumber : undefined);
      if (short) return shortageResponse(res, short);
    }
    // Undoing a completed batch must not take back finished goods that were already sold or used
    if (wasCompleted) {
      const extraIn = {};
      const finishedId = productId !== undefined ? productId : existing.productId;
      if (nowCompleted && finishedId) {
        const q = actualQty !== undefined ? num(actualQty) : (existing.actualQty ?? (plannedQty !== undefined ? num(plannedQty) : existing.plannedQty));
        extraIn[finishedId] = q || 0;
      }
      const neg = await findNegativeAfterReversal(orgId(req), existing.batchNumber, extraIn);
      if (neg) return negativeResponse(res, neg);
    }

    // Auto-calculate cost from inputs when provided with prices
    let finalCost = productionCost !== undefined ? (parseFloat(productionCost) || 0) : undefined;
    if (inputs && Array.isArray(inputs)) {
      const inputsTotal = inputs.reduce((s, i) => s + (parseFloat(i.quantity) || 0) * (parseFloat(i.unitPrice) || 0), 0);
      if (inputsTotal > 0) finalCost = inputsTotal;
    }

    const prod = await prisma.coopProduction.update({
      where: { id: req.params.id },
      data: {
        ...(productId      !== undefined && { productId: productId || null }),
        ...(productName    !== undefined && { productName }),
        ...(plannedQty     !== undefined && { plannedQty: parseFloat(plannedQty) }),
        ...(actualQty      !== undefined && { actualQty: parseFloat(actualQty) }),
        ...(finalCost      !== undefined && { productionCost: finalCost }),
        ...productionDetails(req.body),
        ...(startDate      !== undefined && { startDate: startDate ? new Date(startDate) : null }),
        ...(endDate        !== undefined && { endDate: endDate ? new Date(endDate) : null }),
        ...(notes          !== undefined && { notes }),
        ...(status         !== undefined && { status }),
        ...(inputs && Array.isArray(inputs) && {
          inputs: {
            deleteMany: {},
            create: inputs.map(inp => ({
              productId:   inp.productId || null,
              description: inp.description,
              quantity:    parseFloat(inp.quantity) || 0,
              unit:        inp.unit || 'unité',
              unitPrice:   parseFloat(inp.unitPrice) || 0,
              quality:     text(inp.quality),
            })),
          },
        }),
      },
    });

    // Keep stock in line with the batch: undo previous postings, re-post while completed
    if (wasCompleted) await reverseProductionStock(req, existing.batchNumber);
    if (nowCompleted) await postProductionStock(req, prod);

    res.json(prod);
  } catch (err) { serverError(res, err); }
};

exports.deleteProduction = async (req, res) => {
  try {
    if (!(await owned('coopProduction', req, res))) return;
    const prodToDelete = await prisma.coopProduction.findUnique({ where: { id: req.params.id } });
    if (prodToDelete.status === 'COMPLETED') {
      const neg = await findNegativeAfterReversal(orgId(req), prodToDelete.batchNumber);
      if (neg) return negativeResponse(res, neg);
      await reverseProductionStock(req, prodToDelete.batchNumber);
    }
    await prisma.coopProduction.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

// ══════════════════════════════════════════════════════════════════════════════
// CLIENTS
// ══════════════════════════════════════════════════════════════════════════════

// Contacts are clients, suppliers or both. Old records have no kind: they are clients.
const CONTACT_KINDS = ['CLIENT', 'SUPPLIER', 'BOTH'];
const kindOf = (c) => c.kind || 'CLIENT';

exports.getClients = async (req, res) => {
  try {
    const clients = await prisma.coopClient.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { name: 'asc' },
    });
    const { kind } = req.query; // CLIENT or SUPPLIER: also returns BOTH
    const list = clients.map((c) => ({ ...c, kind: kindOf(c) }));
    res.json(kind ? list.filter((c) => c.kind === kind || c.kind === 'BOTH') : list);
  } catch (err) { serverError(res, err); }
};

exports.createClient = async (req, res) => {
  try {
    const { name, phone, email, address, city, notes, ice, kind } = req.body;
    if (!name || !String(name).trim()) return bad(res, 'name required', 'الاسم مطلوب');
    if (kind !== undefined && !CONTACT_KINDS.includes(kind)) return bad(res, 'Invalid kind');
    const sameC = await prisma.coopClient.findMany({ where: { organizationId: orgId(req) }, select: { id: true, name: true, phone: true, email: true } });
    const dupC = findDuplicate(sameC, { name, phone, email });
    if (dupC) return duplicateResponse(res, dupC);
    const client = await prisma.coopClient.create({
      data: { organizationId: orgId(req), kind: kind || 'CLIENT', name, ice: ice || null, phone: phone || null, email: email || null, address: address || null, city: city || null, notes: notes || null },
    });
    res.json(client);
  } catch (err) { serverError(res, err); }
};

exports.updateClient = async (req, res) => {
  try {
    if (!(await owned('coopClient', req, res))) return;
    const { name, phone, email, address, city, notes, ice, kind } = req.body;
    if (name !== undefined && !String(name).trim()) return bad(res, 'name required', 'الاسم مطلوب');
    if (kind !== undefined && !CONTACT_KINDS.includes(kind)) return bad(res, 'Invalid kind');
    const sameC = await prisma.coopClient.findMany({ where: { organizationId: orgId(req) }, select: { id: true, name: true, phone: true, email: true } });
    const dupC = findDuplicate(sameC, { name, phone, email }, req.params.id);
    if (dupC) return duplicateResponse(res, dupC);
    const client = await prisma.coopClient.update({
      where: { id: req.params.id },
      data: { name, ...(kind && { kind }), ...(ice !== undefined && { ice: ice || null }), phone: phone || null, email: email || null, address: address || null, city: city || null, notes: notes || null },
    });
    res.json(client);
  } catch (err) { serverError(res, err); }
};

exports.deleteClient = async (req, res) => {
  try {
    if (!(await owned('coopClient', req, res))) return;
    if (await prisma.coopSale.count({ where: { clientId: req.params.id } })) {
      return bad(res, 'This client has sales and cannot be deleted', 'لهذا الزبون مبيعات ولا يمكن حذفه');
    }
    if (await prisma.coopStockMovement.count({ where: { supplierId: req.params.id } })) {
      return bad(res, 'This supplier has stock entries and cannot be deleted', 'لهذا المورد حركات مخزون ولا يمكن حذفه');
    }
    await prisma.coopClient.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

// ══════════════════════════════════════════════════════════════════════════════
// SALES (VENTES)
// ══════════════════════════════════════════════════════════════════════════════

exports.getSales = async (req, res) => {
  try {
    const sales = await prisma.coopSale.findMany({
      where: { organizationId: orgId(req) },
      include: { client: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(sales);
  } catch (err) { serverError(res, err); }
};

exports.getSalesStats = async (req, res) => {
  try {
    const oid = orgId(req);
    const sales = await prisma.coopSale.findMany({ where: { organizationId: oid } });
    const totalRevenue   = sales.filter(s => s.status === 'COMPLETED').reduce((a, s) => a + s.totalAmount, 0);
    const pendingRevenue = sales.filter(s => s.status === 'DRAFT').reduce((a, s) => a + s.totalAmount, 0);
    const totalClients   = await prisma.coopClient.count({ where: { organizationId: oid } });
    const totalSales     = sales.length;
    // Sales-only figures (the dashboard total also adds paid invoices)
    res.json({ totalRevenue, revenueFromSales: totalRevenue, pendingRevenue, totalClients, totalSales });
  } catch (err) { serverError(res, err); }
};

// Validates a sale payload; returns an error message or null.
function invalidSale({ items, discount, paidAmount, status }, total) {
  if (status !== undefined && !SALE_STATUSES.includes(status)) return 'Invalid status';
  if (items !== undefined) {
    const e = invalidLines(items);
    if (e) return e;
  }
  if (discount !== undefined && discount !== '' && !(num(discount) >= 0)) return 'discount must be ≥ 0';
  if (paidAmount !== undefined && paidAmount !== '' && !(num(paidAmount) >= 0)) return 'paidAmount must be ≥ 0';
  if (total !== undefined && num(discount) > total + 1e-9) return 'discount cannot exceed the subtotal';
  if (total !== undefined && num(paidAmount) > Math.max(0, total - (num(discount) || 0)) + 1e-9) return 'paidAmount cannot exceed the total';
  return null;
}
const lineTotal = (i) => (num(i.quantity) || 0) * (num(i.unitPrice) || 0);
const saleLines = (items) => items.map(i => ({
  productId: i.productId || null, description: i.description || '',
  quantity: num(i.quantity) || 0, unitPrice: num(i.unitPrice) || 0, subtotal: lineTotal(i),
}));

async function postSaleStock(req, sale) {
  for (const item of sale.items) {
    if (item.productId) {
      await prisma.coopStockMovement.create({
        data: {
          organizationId: orgId(req), productId: item.productId, type: 'OUT',
          quantity: item.quantity, unitPrice: item.unitPrice, reference: sale.saleNumber,
          notes: `Sortie automatique depuis vente ${sale.saleNumber}`, date: new Date(),
        },
      });
    }
  }
}
const reverseSaleStock = (req, saleNumber) => reverseRef(req, saleNumber, 'OUT');

exports.createSale = async (req, res) => {
  try {
    const { clientId, clientName, date, paymentMethod, discount, paidAmount, notes, items = [] } = req.body;
    const subtotal = (Array.isArray(items) ? items : []).reduce((a, i) => a + lineTotal(i), 0);
    const err = invalidSale({ items, discount, paidAmount }, subtotal);
    if (err) return bad(res, err, 'تحقق من السطور والخصم والمبلغ المدفوع');
    if (!clientId && !(clientName && String(clientName).trim())) return bad(res, 'Client required', 'الزبون مطلوب');
    if (date && isNaN(new Date(date))) return bad(res, 'Invalid date', 'التاريخ غير صالح');
    if (!(await refsOwned('coopClient', [clientId], req))) return badRef(res);
    if (!(await refsOwned('coopStockProduct', items.map(i => i.productId), req))) return badRef(res);
    const saleNumber = await nextNumber(orgId(req), 'VTE', { model: 'coopSale', field: 'saleNumber' });

    const sale = await prisma.coopSale.create({
      data: {
        organizationId: orgId(req),
        saleNumber,
        clientId:      clientId || null,
        clientName:    clientName || 'Client',
        date:          date ? new Date(date) : new Date(),
        paymentMethod: paymentMethod || null,
        discount:      num(discount) || 0,
        paidAmount:    num(paidAmount) || 0,
        totalAmount:   Math.max(0, subtotal - (num(discount) || 0)),
        notes:         notes || null,
        items: { create: saleLines(items) },
      },
      include: { client: true, items: { include: { product: true } } },
    });
    res.json(sale);
  } catch (err) { serverError(res, err); }
};

exports.updateSale = async (req, res) => {
  try {
    const { clientId, clientName, date, status, paymentMethod, discount, paidAmount, notes, items } = req.body;
    const existing = await prisma.coopSale.findFirst({ where: { id: req.params.id, organizationId: orgId(req) }, include: { items: true } });
    if (!existing) return res.status(404).json({ message: 'Not found' });
    if (!(await refsOwned('coopClient', [clientId], req))) return badRef(res);
    if (date && isNaN(new Date(date))) return bad(res, 'Invalid date', 'التاريخ غير صالح');

    // Lines can only change while the sale is a draft (stock is untouched then)
    const replaceItems = Array.isArray(items);
    if (replaceItems && existing.status !== 'DRAFT') {
      return bad(res, 'Lines can only be edited while the sale is a draft', 'لا يمكن تعديل سطور البيع إلا وهو مسودة');
    }
    if (replaceItems && !(await refsOwned('coopStockProduct', items.map(i => i.productId), req))) return badRef(res);

    const subtotal = replaceItems ? items.reduce((a, i) => a + lineTotal(i), 0) : existing.items.reduce((a, i) => a + i.subtotal, 0);
    const effDiscount = discount !== undefined ? discount : existing.discount;
    const effPaid = paidAmount !== undefined ? paidAmount : existing.paidAmount;
    const err = invalidSale({ items: replaceItems ? items : undefined, discount: effDiscount, paidAmount: effPaid, status }, subtotal);
    if (err) return bad(res, err, 'تحقق من السطور والخصم والمبلغ المدفوع');

    const wasCompleted = existing.status === 'COMPLETED';
    const nowCompleted = (status ?? existing.status) === 'COMPLETED';

    if (!wasCompleted && nowCompleted) {
      const lines = replaceItems ? saleLines(items) : existing.items;
      const short = await findShortage(orgId(req), lines);
      if (short) return shortageResponse(res, short);
    }
    if (wasCompleted && !nowCompleted) await reverseSaleStock(req, existing.saleNumber);

    if (replaceItems) await prisma.coopSaleItem.deleteMany({ where: { saleId: existing.id } });

    const sale = await prisma.coopSale.update({
      where: { id: existing.id },
      data: {
        ...(clientId      !== undefined && { clientId: clientId || null }),
        ...(clientName    !== undefined && { clientName }),
        ...(date          !== undefined && date && { date: new Date(date) }),
        ...(status        !== undefined && { status }),
        ...(paymentMethod !== undefined && { paymentMethod }),
        discount:    num(effDiscount) || 0,
        paidAmount:  num(effPaid) || 0,
        totalAmount: Math.max(0, subtotal - (num(effDiscount) || 0)),
        ...(notes         !== undefined && { notes }),
        ...(replaceItems && { items: { create: saleLines(items) } }),
      },
      include: { client: true, items: { include: { product: true } } },
    });

    if (!wasCompleted && nowCompleted) await postSaleStock(req, sale);

    res.json(sale);
  } catch (err) { serverError(res, err); }
};

exports.deleteSale = async (req, res) => {
  try {
    if (!(await owned('coopSale', req, res))) return;
    const saleToDelete = await prisma.coopSale.findUnique({ where: { id: req.params.id } });
    if (saleToDelete.status === 'COMPLETED') await reverseSaleStock(req, saleToDelete.saleNumber);
    await prisma.coopSale.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

// ══════════════════════════════════════════════════════════════════════════════
// ACCOUNTANT FILE — one Excel workbook per year with everything the accountant needs
// ══════════════════════════════════════════════════════════════════════════════
exports.accountingExport = async (req, res) => {
  try {
    const ExcelJS = require('exceljs');
    const id = orgId(req);
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();
    const from = new Date(Date.UTC(year, 0, 1));
    const to = new Date(Date.UTC(year + 1, 0, 1));
    const inYear = { gte: from, lt: to };

    const [org, invoices, sales, allMovements, products, transactions, shares] = await Promise.all([
      prisma.organization.findUnique({ where: { id }, select: { name: true, nameAr: true, city: true, partsValeur: true, capitalSocial: true } }),
      prisma.coopInvoice.findMany({ where: { organizationId: id, date: inYear }, include: { items: true }, orderBy: { date: 'asc' } }),
      prisma.coopSale.findMany({ where: { organizationId: id, date: inYear }, include: { items: true }, orderBy: { date: 'asc' } }),
      prisma.coopStockMovement.findMany({ where: { organizationId: id }, include: { product: { select: { name: true, unit: true } } }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] }),
      prisma.coopStockProduct.findMany({ where: { organizationId: id } }),
      prisma.transaction.findMany({ where: { organizationId: id, date: inYear }, orderBy: { date: 'asc' } }),
      prisma.coopMemberShare.findMany({ where: { organizationId: id }, orderBy: { memberName: 'asc' } }),
    ]);

    // Stock at year end, valued at weighted average purchase/production cost
    const movementsToEnd = allMovements.filter((m) => new Date(m.date) < to);
    const stock = stockFromMovements(movementsToEnd);
    const cost = {};
    for (const m of movementsToEnd) {
      if (m.type === 'IN' && m.unitPrice) {
        cost[m.productId] = cost[m.productId] || { q: 0, v: 0 };
        cost[m.productId].q += m.quantity; cost[m.productId].v += m.quantity * m.unitPrice;
      }
    }
    const stockRows = products.map((p) => {
      const qty = stock[p.id] || 0;
      const avg = cost[p.id]?.q ? cost[p.id].v / cost[p.id].q : 0;
      return { name: p.name, unit: p.unit, category: p.category || '', qty, avg, value: Math.max(0, qty) * avg };
    });

    const revenue = revenueOf(sales, invoices);
    const income = transactions.filter((t) => t.type === 'INCOME').reduce((a, t) => a + t.amount, 0);
    const expenses = transactions.filter((t) => t.type === 'EXPENSE').reduce((a, t) => a + t.amount, 0);
    const pv = org?.partsValeur || 0;

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Minassatona';
    const HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    const money = '#,##0.00 "MAD"';
    const sheet = (name, columns, rows) => {
      const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = columns.map(([header, key, width, fmt]) => ({ header, key, width: width || 16, style: fmt ? { numFmt: fmt } : {} }));
      ws.getRow(1).eachCell((c) => { c.fill = HEAD; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      ws.getRow(1).height = 32;
      rows.forEach((r) => ws.addRow(r));
      return ws;
    };
    const d = (x) => (x ? new Date(x) : null);

    // 1. Summary
    const sum = wb.addWorksheet('Synthèse - ملخص');
    sum.columns = [{ width: 46 }, { width: 22 }];
    [
      [`${org?.name || ''}${org?.nameAr ? ' — ' + org.nameAr : ''}`, ''],
      [`Exercice / السنة المالية`, year],
      ['', ''],
      ['Ventes confirmées / المبيعات المؤكدة', revenue.fromSales],
      ['Factures payées / الفواتير المدفوعة', revenue.fromInvoices],
      ["Chiffre d'affaires total / رقم المعاملات", revenue.total],
      ['Autres recettes (finances) / مداخيل أخرى', income],
      ['Dépenses (finances) / المصاريف', expenses],
      ['Valeur du stock au 31/12 / قيمة المخزون', stockRows.reduce((a, r) => a + r.value, 0)],
      ['Capital souscrit / رأس المال المكتتب', shares.reduce((a, s) => a + s.sharesCount * pv, 0)],
      ['Capital libéré / رأس المال المحرر', shares.reduce((a, s) => a + s.sharesPaid * pv, 0)],
      ['Factures en attente (brouillon/envoyée) / فواتير غير مؤداة', pendingOf([], invoices)],
    ].forEach((r, i) => {
      const row = sum.addRow(r);
      if (i === 0) row.font = { bold: true, size: 14 };
      if (i >= 3 && typeof r[1] === 'number') row.getCell(2).numFmt = money;
      if (i === 5) row.font = { bold: true };
    });

    // 2. Invoices and their lines
    sheet('Factures - الفواتير', [
      ['N° / الرقم', 'number', 16], ['Type / النوع', 'type', 12], ['Date / التاريخ', 'date', 12, 'dd/mm/yyyy'], ['Échéance / الاستحقاق', 'due', 12, 'dd/mm/yyyy'],
      ['Client / الزبون', 'client', 28], ['Statut / الحالة', 'status', 12], ['Total', 'total', 16, money],
    ], invoices.map((i) => ({ number: i.number, type: i.type, date: d(i.date), due: d(i.dueDate), client: i.clientName, status: i.status, total: i.totalAmount })));
    sheet('Lignes factures - سطور', [
      ['Facture / الفاتورة', 'number', 16], ['Désignation / البيان', 'desc', 34], ['Qté / الكمية', 'qty', 10], ['P.U. / الثمن', 'pu', 14, money], ['Montant / المبلغ', 'amount', 16, money],
    ], invoices.flatMap((i) => i.items.map((it) => ({ number: i.number, desc: it.description, qty: it.quantity, pu: it.unitPrice, amount: it.subtotal }))));

    // 3. Sales and their lines
    sheet('Ventes - المبيعات', [
      ['N° / الرقم', 'number', 16], ['Date / التاريخ', 'date', 12, 'dd/mm/yyyy'], ['Client / الزبون', 'client', 28], ['Statut / الحالة', 'status', 12],
      ['Paiement / الأداء', 'method', 14], ['Remise / الخصم', 'discount', 14, money], ['Total', 'total', 16, money], ['Payé / المؤدى', 'paid', 16, money], ['Reste / الباقي', 'rest', 16, money],
    ], sales.map((s) => ({ number: s.saleNumber, date: d(s.date), client: s.clientName, status: s.status, method: s.paymentMethod || '', discount: s.discount, total: s.totalAmount, paid: s.paidAmount, rest: Math.max(0, s.totalAmount - s.paidAmount) })));
    sheet('Lignes ventes - سطور', [
      ['Vente / البيع', 'number', 16], ['Désignation / البيان', 'desc', 34], ['Qté / الكمية', 'qty', 10], ['P.U. / الثمن', 'pu', 14, money], ['Montant / المبلغ', 'amount', 16, money],
    ], sales.flatMap((s) => s.items.map((it) => ({ number: s.saleNumber, desc: it.description, qty: it.quantity, pu: it.unitPrice, amount: it.subtotal }))));

    // 4. Stock
    sheet('Stock au 31-12 - المخزون', [
      ['Produit / المنتوج', 'name', 30], ['Catégorie / الفئة', 'category', 18], ['Unité / الوحدة', 'unit', 10], ['Quantité / الكمية', 'qty', 12],
      ['Coût moyen / التكلفة المتوسطة', 'avg', 16, money], ['Valeur / القيمة', 'value', 16, money],
    ], stockRows);
    sheet('Mouvements - حركات المخزون', [
      ['Date / التاريخ', 'date', 12, 'dd/mm/yyyy'], ['Produit / المنتوج', 'product', 28], ['Type / النوع', 'type', 10], ['Quantité / الكمية', 'qty', 12],
      ['P.U. / الثمن', 'pu', 14, money], ['Référence / المرجع', 'ref', 18], ['Notes', 'notes', 30],
    ], allMovements.filter((m) => new Date(m.date) >= from && new Date(m.date) < to).map((m) => ({
      date: d(m.date), product: m.product?.name || '', type: { IN: 'Entrée / دخول', OUT: 'Sortie / خروج', ADJUST: 'Ajustement / تسوية' }[m.type] || m.type,
      qty: m.quantity, pu: m.unitPrice || null, ref: m.reference || '', notes: m.notes || '',
    })));

    // 5. Other income and expenses
    sheet('Recettes et dépenses - المالية', [
      ['Date / التاريخ', 'date', 12, 'dd/mm/yyyy'], ['Type / النوع', 'type', 14], ['Catégorie / الفئة', 'category', 18], ['Description / البيان', 'desc', 34],
      ['Recette / مدخول', 'in', 16, money], ['Dépense / مصروف', 'out', 16, money], ['Référence / المرجع', 'ref', 18],
    ], transactions.map((t) => ({
      date: d(t.date), type: t.type === 'INCOME' ? 'Recette / مدخول' : 'Dépense / مصروف', category: t.category, desc: t.description || '',
      in: t.type === 'INCOME' ? t.amount : null, out: t.type === 'EXPENSE' ? t.amount : null, ref: t.reference || t.docRef || '',
    })));

    // 6. Share capital
    sheet('Parts sociales - الحصص', [
      ['Coopérateur / المتعاون', 'name', 28], ['Parts souscrites / المكتتبة', 'count', 14], ['Parts libérées / المحررة', 'paid', 14],
      ['Capital souscrit / رأس المال المكتتب', 'capital', 18, money], ['Capital libéré / المحرر', 'capitalPaid', 18, money],
    ], shares.map((s) => ({ name: s.memberName, count: s.sharesCount, paid: s.sharesPaid, capital: s.sharesCount * pv, capitalPaid: s.sharesPaid * pv })));

    const safeName = (org?.name || 'cooperative').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'cooperative';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="dossier-comptable-${safeName}-${year}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (err) { res.status(500).json({ message: 'Server error' }); console.error('[accounting export]', err); }
};
