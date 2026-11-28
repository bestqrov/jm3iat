const prisma = require('../../config/database');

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

// Compute current stock level for each product
async function computeStock(organizationId) {
  const movements = await prisma.coopStockMovement.findMany({ where: { organizationId } });
  const stock = {};
  for (const m of movements) {
    if (!stock[m.productId]) stock[m.productId] = 0;
    if (m.type === 'IN') stock[m.productId] += m.quantity;
    else if (m.type === 'OUT') stock[m.productId] -= m.quantity;
    else stock[m.productId] = m.quantity; // ADJUST
  }
  return stock;
}

// Auto-increment invoice number per org + type
async function nextInvoiceNumber(organizationId, type) {
  const last = await prisma.coopInvoice.findFirst({
    where: { organizationId, type },
    orderBy: { createdAt: 'desc' },
  });
  const prefix = type === 'DEVIS' ? 'DV' : type === 'BL' ? 'BL' : 'FA';
  const year = new Date().getFullYear();
  if (!last) return `${prefix}-${year}-001`;
  const parts = last.number.split('-');
  const seq = (parseInt(parts[parts.length - 1]) || 0) + 1;
  return `${prefix}-${year}-${String(seq).padStart(3, '0')}`;
}

// ── Stats ─────────────────────────────────────────────────────────────────────

exports.getStats = async (req, res) => {
  try {
    const id = orgId(req);
    const [products, movements, shares, invoices, members] = await Promise.all([
      prisma.coopStockProduct.findMany({ where: { organizationId: id, isActive: true } }),
      prisma.coopStockMovement.findMany({ where: { organizationId: id } }),
      prisma.coopMemberShare.findMany({ where: { organizationId: id } }),
      prisma.coopInvoice.findMany({ where: { organizationId: id } }),
      prisma.member.findMany({ where: { organizationId: id, isActive: true } }),
    ]);

    const stockMap = {};
    for (const m of movements) {
      if (!stockMap[m.productId]) stockMap[m.productId] = 0;
      if (m.type === 'IN') stockMap[m.productId] += m.quantity;
      else if (m.type === 'OUT') stockMap[m.productId] -= m.quantity;
      else stockMap[m.productId] = m.quantity;
    }

    const totalShares = shares.reduce((s, x) => s + x.sharesCount, 0);
    const paidShares  = shares.reduce((s, x) => s + x.sharesPaid, 0);
    const totalRevenue = invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
    const pendingRevenue = invoices.filter(i => ['DRAFT','SENT'].includes(i.status)).reduce((s, i) => s + i.totalAmount, 0);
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
      pendingRevenue,
      invoiceCount: invoices.length,
      lowStockProducts: products.filter(p => (stockMap[p.id] || 0) <= 0).length,
      stockSummary: products.map(p => ({ id: p.id, name: p.name, stock: stockMap[p.id] || 0, unit: p.unit })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Stock Products ────────────────────────────────────────────────────────────

exports.getProducts = async (req, res) => {
  try {
    const products = await prisma.coopStockProduct.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { createdAt: 'desc' },
    });
    const stockMap = await computeStock(orgId(req));
    res.json(products.map(p => ({ ...p, currentStock: stockMap[p.id] || 0 })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const { name, nameAr, unit, category, description } = req.body;
    if (!name) return res.status(400).json({ message: 'name required' });
    const product = await prisma.coopStockProduct.create({
      data: { organizationId: orgId(req), name, nameAr, unit: unit || 'unité', category, description },
    });
    res.status(201).json(product);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    if (!(await owned('coopStockProduct', req, res))) return;
    const { name, nameAr, unit, category, description, isActive } = req.body;
    const product = await prisma.coopStockProduct.update({
      where: { id: req.params.id },
      data: { name, nameAr, unit, category, description, isActive },
    });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    if (!(await owned('coopStockProduct', req, res))) return;
    await prisma.coopStockProduct.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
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
    res.status(500).json({ message: err.message });
  }
};

exports.createMovement = async (req, res) => {
  try {
    const { productId, type, quantity, unitPrice, date, reference, notes } = req.body;
    if (!productId || !type || !quantity) return res.status(400).json({ message: 'productId, type, quantity required' });
    if (!['IN', 'OUT', 'ADJUST'].includes(type)) return res.status(400).json({ message: 'Invalid type' });
    if (!(parseFloat(quantity) > 0) && type !== 'ADJUST') return res.status(400).json({ message: 'quantity must be > 0' });
    if (!(await refsOwned('coopStockProduct', [productId], req))) return badRef(res);
    const movement = await prisma.coopStockMovement.create({
      data: {
        organizationId: orgId(req),
        productId,
        type,
        quantity: parseFloat(quantity),
        unitPrice: unitPrice ? parseFloat(unitPrice) : null,
        date: date ? new Date(date) : new Date(),
        reference,
        notes,
      },
    });
    res.status(201).json(movement);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteMovement = async (req, res) => {
  try {
    if (!(await owned('coopStockMovement', req, res))) return;
    await prisma.coopStockMovement.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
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
    res.status(500).json({ message: err.message });
  }
};

exports.upsertMemberShare = async (req, res) => {
  try {
    const { memberId, memberName, sharesCount, sharesPaid, paidAt, notes } = req.body;
    if (!memberId || !memberName) return res.status(400).json({ message: 'memberId and memberName required' });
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
    res.status(500).json({ message: err.message });
  }
};

exports.deleteMemberShare = async (req, res) => {
  try {
    if (!(await owned('coopMemberShare', req, res))) return;
    await prisma.coopMemberShare.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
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
    res.status(500).json({ message: err.message });
  }
};

exports.createInvoice = async (req, res) => {
  try {
    const { type = 'FACTURE', clientName, clientPhone, clientAddress, date, dueDate, notes, items = [] } = req.body;
    if (!clientName) return res.status(400).json({ message: 'clientName required' });
    if (!(await refsOwned('coopStockProduct', items.map(i => i.productId), req))) return badRef(res);
    const number = await nextInvoiceNumber(orgId(req), type);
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
    res.status(500).json({ message: err.message });
  }
};

exports.updateInvoice = async (req, res) => {
  try {
    if (!(await owned('coopInvoice', req, res))) return;
    if (Array.isArray(req.body.items) && !(await refsOwned('coopStockProduct', req.body.items.map(i => i.productId), req))) return badRef(res);
    const { clientName, clientPhone, clientAddress, status, date, dueDate, notes, items } = req.body;
    const data = { clientName, clientPhone, clientAddress, status, notes };
    if (date) data.date = new Date(date);
    if (dueDate) data.dueDate = new Date(dueDate);
    if (items !== undefined) {
      data.totalAmount = items.reduce((s, i) => s + (parseFloat(i.quantity) * parseFloat(i.unitPrice)), 0);
      await prisma.coopInvoiceItem.deleteMany({ where: { invoiceId: req.params.id } });
      data.items = {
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
    res.json(invoice);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteInvoice = async (req, res) => {
  try {
    if (!(await owned('coopInvoice', req, res))) return;
    await prisma.coopInvoice.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Reports ───────────────────────────────────────────────────────────────────

exports.getReports = async (req, res) => {
  try {
    const id = orgId(req);
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const [movements, invoices, shares] = await Promise.all([
      prisma.coopStockMovement.findMany({ where: { organizationId: id }, include: { product: true } }),
      prisma.coopInvoice.findMany({ where: { organizationId: id, createdAt: { gte: startOfYear } } }),
      prisma.coopMemberShare.findMany({ where: { organizationId: id } }),
    ]);

    // Monthly revenue from paid invoices this year
    const monthlyRevenue = Array(12).fill(0);
    invoices.filter(i => i.status === 'PAID').forEach(i => {
      monthlyRevenue[new Date(i.date).getMonth()] += i.totalAmount;
    });

    // Stock value: IN - OUT
    const stockMap = {};
    const valueMap = {};
    for (const m of movements) {
      if (!stockMap[m.productId]) { stockMap[m.productId] = 0; valueMap[m.productId] = 0; }
      if (m.type === 'IN')  { stockMap[m.productId] += m.quantity; valueMap[m.productId] += m.quantity * (m.unitPrice || 0); }
      if (m.type === 'OUT') { stockMap[m.productId] -= m.quantity; valueMap[m.productId] -= m.quantity * (m.unitPrice || 0); }
      if (m.type === 'ADJUST') stockMap[m.productId] = m.quantity;
    }

    const org = await prisma.organization.findUnique({ where: { id }, select: { partsValeur: true } });
    const partsValeur = org?.partsValeur || 0;
    const totalCapital = shares.reduce((s, x) => s + x.sharesCount * partsValeur, 0);
    const paidCapital  = shares.reduce((s, x) => s + x.sharesPaid  * partsValeur, 0);

    res.json({
      monthlyRevenue,
      totalRevenue: invoices.filter(i => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0),
      pendingRevenue: invoices.filter(i => ['DRAFT','SENT'].includes(i.status)).reduce((s, i) => s + i.totalAmount, 0),
      invoicesByStatus: {
        DRAFT:     invoices.filter(i => i.status === 'DRAFT').length,
        SENT:      invoices.filter(i => i.status === 'SENT').length,
        PAID:      invoices.filter(i => i.status === 'PAID').length,
        CANCELLED: invoices.filter(i => i.status === 'CANCELLED').length,
      },
      totalCapital,
      paidCapital,
      totalShares: shares.reduce((s, x) => s + x.sharesCount, 0),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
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
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.createBoardMeeting = async (req, res) => {
  try {
    const { title, date, location, agenda, pvContent, sessionType } = req.body;
    const meeting = await prisma.meeting.create({
      data: {
        organizationId: orgId(req),
        meetingType: 'CA',
        title: title || (sessionType === 'ORDINARY' ? 'اجتماع عادي لمجلس الإدارة' : 'اجتماع استثنائي لمجلس الإدارة'),
        date: new Date(date),
        location: location || null,
        agenda: agenda || null,
        pvContent: pvContent || null,
        status: 'SCHEDULED',
      },
    });
    res.json(meeting);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateBoardMeeting = async (req, res) => {
  try {
    if (!(await owned('meeting', req, res))) return;
    const { title, date, location, agenda, pvContent, status } = req.body;
    const meeting = await prisma.meeting.update({
      where: { id: req.params.id },
      data: {
        ...(title      && { title }),
        ...(date       && { date: new Date(date) }),
        ...(location   !== undefined && { location }),
        ...(agenda     !== undefined && { agenda }),
        ...(pvContent  !== undefined && { pvContent }),
        ...(status     && { status }),
      },
      include: { decisions: true },
    });
    res.json(meeting);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.deleteBoardMeeting = async (req, res) => {
  try {
    if (!(await owned('meeting', req, res))) return;
    await prisma.decision.deleteMany({ where: { meetingId: req.params.id } });
    await prisma.meeting.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.addBoardDecision = async (req, res) => {
  try {
    if (!(await owned('meeting', req, res))) return;
    const { description, assignedTo, dueDate } = req.body;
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
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateBoardDecision = async (req, res) => {
  try {
    const { status, description } = req.body;
    if (!(await owned('meeting', req, res))) return;
    const dec = await prisma.decision.findFirst({ where: { id: req.params.decisionId, meetingId: req.params.id } });
    if (!dec) return res.status(404).json({ message: 'Not found' });
    const d = await prisma.decision.update({
      where: { id: req.params.decisionId },
      data: { ...(status && { status }), ...(description && { description }) },
    });
    res.json(d);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── Cooperative projects & partnerships ───────────────────────────────────────

exports.getCoopProjects = async (req, res) => {
  try {
    const where = { organizationId: orgId(req), type: { in: ['INTERNE', 'PARTENARIAT', 'FINANCEMENT'] } };
    if (req.query.status) where.status = req.query.status;
    const projects = await prisma.project.findMany({ where, orderBy: { createdAt: 'desc' } });
    res.json(projects);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.getCoopProject = async (req, res) => {
  try {
    const project = await prisma.project.findFirst({
      where: { id: req.params.id, organizationId: orgId(req) },
    });
    if (!project) return res.status(404).json({ message: 'Not found' });
    res.json(project);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.createCoopProject = async (req, res) => {
  try {
    const { title, type, status, description, location, code, manager,
            generalGoal, specificGoals, beneficiaries, partnerName, budget, startDate, endDate } = req.body;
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
      },
    });
    res.json(project);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateCoopProject = async (req, res) => {
  try {
    if (!(await owned('project', req, res))) return;
    const { title, type, status, description, location, code, manager,
            generalGoal, specificGoals, beneficiaries, partnerName, budget, startDate, endDate } = req.body;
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
        ...(generalGoal  !== undefined && { generalGoal: generalGoal || (partnerName ? `Partenaire: ${partnerName}` : null) }),
        ...(specificGoals !== undefined && { specificGoals }),
        ...(beneficiaries !== undefined && { beneficiaries }),
        ...(budget       !== undefined && { budget: budget ? parseFloat(budget) : null }),
        ...(startDate    !== undefined && { startDate: startDate ? new Date(startDate) : null }),
        ...(endDate      !== undefined && { endDate: endDate ? new Date(endDate) : null }),
      },
    });
    res.json(project);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.deleteCoopProject = async (req, res) => {
  try {
    if (!(await owned('project', req, res))) return;
    await prisma.project.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ══════════════════════════════════════════════════════════════════════════════
// PRODUCTION
// ══════════════════════════════════════════════════════════════════════════════

async function nextBatchNumber(organizationId) {
  const last = await prisma.coopProduction.findFirst({
    where: { organizationId }, orderBy: { createdAt: 'desc' },
  });
  const year = new Date().getFullYear();
  if (!last) return `PROD-${year}-001`;
  const parts = last.batchNumber.split('-');
  const seq = (parseInt(parts[parts.length - 1]) || 0) + 1;
  return `PROD-${year}-${String(seq).padStart(3, '0')}`;
}

exports.getProductions = async (req, res) => {
  try {
    const prods = await prisma.coopProduction.findMany({
      where: { organizationId: orgId(req) },
      include: { product: true, inputs: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(prods);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.createProduction = async (req, res) => {
  try {
    const { productId, productName, plannedQty, productionCost, startDate, endDate, notes, inputs = [] } = req.body;
    if (!(await refsOwned('coopStockProduct', [productId, ...inputs.map(i => i.productId)], req))) return badRef(res);
    const batchNumber = await nextBatchNumber(orgId(req));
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
          })),
        },
      },
      include: { product: true, inputs: { include: { product: true } } },
    });
    res.json(prod);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateProduction = async (req, res) => {
  try {
    const { productId, productName, plannedQty, actualQty, productionCost, startDate, endDate, notes, status, inputs } = req.body;
    const existing = await prisma.coopProduction.findFirst({ where: { id: req.params.id, organizationId: orgId(req) } });
    if (!existing) return res.status(404).json({ message: 'Not found' });
    if (!(await refsOwned('coopStockProduct', [productId, ...(Array.isArray(inputs) ? inputs.map(i => i.productId) : [])], req))) return badRef(res);

    const wasCompleted = existing.status === 'COMPLETED';
    const nowCompleted = status === 'COMPLETED';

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
            })),
          },
        }),
      },
    });

    // Auto-create stock IN movement when batch is completed
    if (!wasCompleted && nowCompleted) {
      let linkedProductId = prod.productId;

      // If no catalog product is linked, find or create one by name
      if (!linkedProductId && prod.productName) {
        const existing = await prisma.coopStockProduct.findFirst({
          where: { organizationId: orgId(req), name: prod.productName },
        });
        if (existing) {
          linkedProductId = existing.id;
        } else {
          const created = await prisma.coopStockProduct.create({
            data: { organizationId: orgId(req), name: prod.productName, unit: 'unité' },
          });
          linkedProductId = created.id;
        }
        // Link the production to the resolved product
        await prisma.coopProduction.update({
          where: { id: prod.id },
          data: { productId: linkedProductId },
        });
      }

      if (linkedProductId) {
        const qty = (prod.actualQty ?? prod.plannedQty) || 0;
        await prisma.coopStockMovement.create({
          data: {
            organizationId: orgId(req),
            productId: linkedProductId,
            type: 'IN',
            quantity: qty,
            unitPrice: qty > 0 ? prod.productionCost / qty : 0,
            reference: prod.batchNumber,
            notes: `إنتاج مكتمل — ${prod.batchNumber}`,
            date: new Date(),
          },
        });
      }
    }

    res.json(prod);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.deleteProduction = async (req, res) => {
  try {
    if (!(await owned('coopProduction', req, res))) return;
    const prodToDelete = await prisma.coopProduction.findUnique({ where: { id: req.params.id } });
    if (prodToDelete.status === 'COMPLETED') {
      await prisma.coopStockMovement.deleteMany({
        where: { organizationId: orgId(req), reference: prodToDelete.batchNumber, type: 'IN' },
      });
    }
    await prisma.coopProduction.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ══════════════════════════════════════════════════════════════════════════════
// CLIENTS
// ══════════════════════════════════════════════════════════════════════════════

exports.getClients = async (req, res) => {
  try {
    const clients = await prisma.coopClient.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { name: 'asc' },
    });
    res.json(clients);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.createClient = async (req, res) => {
  try {
    const { name, phone, email, address, city, notes } = req.body;
    const client = await prisma.coopClient.create({
      data: { organizationId: orgId(req), name, phone: phone || null, email: email || null, address: address || null, city: city || null, notes: notes || null },
    });
    res.json(client);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateClient = async (req, res) => {
  try {
    if (!(await owned('coopClient', req, res))) return;
    const { name, phone, email, address, city, notes } = req.body;
    const client = await prisma.coopClient.update({
      where: { id: req.params.id },
      data: { name, phone: phone || null, email: email || null, address: address || null, city: city || null, notes: notes || null },
    });
    res.json(client);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.deleteClient = async (req, res) => {
  try {
    if (!(await owned('coopClient', req, res))) return;
    await prisma.coopClient.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ══════════════════════════════════════════════════════════════════════════════
// SALES (VENTES)
// ══════════════════════════════════════════════════════════════════════════════

async function nextSaleNumber(organizationId) {
  const last = await prisma.coopSale.findFirst({
    where: { organizationId }, orderBy: { createdAt: 'desc' },
  });
  const year = new Date().getFullYear();
  if (!last) return `VTE-${year}-001`;
  const parts = last.saleNumber.split('-');
  const seq = (parseInt(parts[parts.length - 1]) || 0) + 1;
  return `VTE-${year}-${String(seq).padStart(3, '0')}`;
}

exports.getSales = async (req, res) => {
  try {
    const sales = await prisma.coopSale.findMany({
      where: { organizationId: orgId(req) },
      include: { client: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(sales);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.getSalesStats = async (req, res) => {
  try {
    const oid = orgId(req);
    const sales = await prisma.coopSale.findMany({ where: { organizationId: oid } });
    const totalRevenue   = sales.filter(s => s.status === 'COMPLETED').reduce((a, s) => a + s.totalAmount, 0);
    const pendingRevenue = sales.filter(s => s.status === 'DRAFT').reduce((a, s) => a + s.totalAmount, 0);
    const totalClients   = await prisma.coopClient.count({ where: { organizationId: oid } });
    const totalSales     = sales.length;
    res.json({ totalRevenue, pendingRevenue, totalClients, totalSales });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.createSale = async (req, res) => {
  try {
    const { clientId, clientName, date, paymentMethod, discount, paidAmount, notes, items = [] } = req.body;
    if (!(await refsOwned('coopClient', [clientId], req))) return badRef(res);
    if (!(await refsOwned('coopStockProduct', items.map(i => i.productId), req))) return badRef(res);
    const saleNumber = await nextSaleNumber(orgId(req));
    // Subtotals are recomputed server-side; never trust client-sent totals
    const lineTotal = (i) => (parseFloat(i.quantity) || 0) * (parseFloat(i.unitPrice) || 0);
    const totalAmount = Math.max(0, items.reduce((a, i) => a + lineTotal(i), 0) - (parseFloat(discount) || 0));

    const sale = await prisma.coopSale.create({
      data: {
        organizationId: orgId(req),
        saleNumber,
        clientId:      clientId || null,
        clientName:    clientName || 'Client',
        date:          date ? new Date(date) : new Date(),
        paymentMethod: paymentMethod || null,
        discount:      parseFloat(discount) || 0,
        paidAmount:    parseFloat(paidAmount) || 0,
        totalAmount,
        notes:         notes || null,
        items: {
          create: items.map(i => ({
            productId:   i.productId || null,
            description: i.description,
            quantity:    parseFloat(i.quantity) || 0,
            unitPrice:   parseFloat(i.unitPrice) || 0,
            subtotal:    lineTotal(i),
          })),
        },
      },
      include: { client: true, items: { include: { product: true } } },
    });
    res.json(sale);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.updateSale = async (req, res) => {
  try {
    const { clientId, clientName, date, status, paymentMethod, discount, paidAmount, notes } = req.body;
    const existing = await prisma.coopSale.findFirst({ where: { id: req.params.id, organizationId: orgId(req) }, include: { items: true } });
    if (!existing) return res.status(404).json({ message: 'Not found' });
    if (!(await refsOwned('coopClient', [clientId], req))) return badRef(res);
    if (existing.status === 'COMPLETED' && status && status !== 'COMPLETED') {
      // Reverting a confirmed sale: give the stock back
      await prisma.coopStockMovement.deleteMany({
        where: { organizationId: orgId(req), reference: existing.saleNumber, type: 'OUT' },
      });
    }
    const itemsTotal = existing.items.reduce((a, i) => a + i.subtotal, 0);

    const wasCompleted = existing.status === 'COMPLETED';
    const nowCompleted = status === 'COMPLETED';

    const sale = await prisma.coopSale.update({
      where: { id: req.params.id },
      data: {
        ...(clientId      !== undefined && { clientId: clientId || null }),
        ...(clientName    !== undefined && { clientName }),
        ...(date          !== undefined && { date: date ? new Date(date) : null }),
        ...(status        !== undefined && { status }),
        ...(paymentMethod !== undefined && { paymentMethod }),
        ...(discount      !== undefined && {
          discount: parseFloat(discount) || 0,
          totalAmount: Math.max(0, itemsTotal - (parseFloat(discount) || 0)),
        }),
        ...(paidAmount    !== undefined && { paidAmount: parseFloat(paidAmount) }),
        ...(notes         !== undefined && { notes }),
      },
      include: { items: { include: { product: true } } },
    });

    // Auto-create stock OUT movements when sale is confirmed
    if (!wasCompleted && nowCompleted) {
      for (const item of sale.items) {
        if (item.productId) {
          await prisma.coopStockMovement.create({
            data: {
              organizationId: orgId(req),
              productId: item.productId,
              type: 'OUT',
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              reference: sale.saleNumber,
              notes: `Sortie automatique depuis vente ${sale.saleNumber}`,
              date: new Date(),
            },
          });
        }
      }
    }

    res.json(sale);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.deleteSale = async (req, res) => {
  try {
    if (!(await owned('coopSale', req, res))) return;
    const saleToDelete = await prisma.coopSale.findUnique({ where: { id: req.params.id } });
    if (saleToDelete.status === 'COMPLETED') {
      await prisma.coopStockMovement.deleteMany({
        where: { organizationId: orgId(req), reference: saleToDelete.saleNumber, type: 'OUT' },
      });
    }
    await prisma.coopSale.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
};
