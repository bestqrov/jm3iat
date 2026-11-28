const prisma = require('../../config/database');

const orgId = (req) => req.organization.id;

// ── helpers ───────────────────────────────────────────────────────────────────

const { nextNumber } = require('../../utils/sequence');
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const bad = (res, message) => res.status(400).json({ message });
const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'RETURNED', 'CANCELLED'];
const PAYMENT_STATUSES = ['UNPAID', 'COD_COLLECTED', 'PAID'];
// Orders in these states have given their stock back and are closed
const CLOSED = ['RETURNED', 'CANCELLED'];

// Stock replayed in chronological order (ADJUST sets the level).
async function computeStock(organizationId) {
  const movements = await prisma.commerceStockMovement.findMany({
    where: { organizationId }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });
  const stock = {};
  for (const m of movements) {
    const cur = stock[m.productId] || 0;
    if (m.type === 'IN' || m.type === 'RETURN') stock[m.productId] = cur + m.quantity;
    else if (m.type === 'OUT') stock[m.productId] = cur - m.quantity;
    else stock[m.productId] = m.quantity; // ADJUST
  }
  return stock;
}

const returnOrderStock = async (organizationId, order) => {
  for (const item of order.items) {
    await prisma.commerceStockMovement.create({
      data: {
        organizationId, productId: item.productId, type: 'RETURN', quantity: item.quantity,
        reference: order.orderNumber, notes: `إرجاع ${order.orderNumber}`,
      },
    });
  }
};

// ── Stats ─────────────────────────────────────────────────────────────────────

exports.getStats = async (req, res) => {
  try {
    const id = orgId(req);
    const [products, orders, profits, payouts] = await Promise.all([
      prisma.commerceProduct.findMany({ where: { organizationId: id, isActive: true } }),
      prisma.commerceOrder.findMany({ where: { organizationId: id } }),
      prisma.commerceOrderProfit.findMany({ where: { organizationId: id } }),
      prisma.commercePayout.findMany({ where: { organizationId: id } }),
    ]);

    const stock = await computeStock(id);
    const delivered = orders.filter(o => o.status === 'DELIVERED');
    const pending   = orders.filter(o => ['PENDING', 'CONFIRMED'].includes(o.status));
    const shipped   = orders.filter(o => o.status === 'SHIPPED');
    const returned  = orders.filter(o => o.status === 'RETURNED');

    const totalRevenue  = delivered.reduce((s, o) => s + o.totalAmount, 0);
    const totalProfit   = profits.reduce((s, p) => s + p.netProfit, 0);
    const unpaidProfit  = profits.filter(p => !p.isPaidOut).reduce((s, p) => s + p.netProfit, 0);
    const codPending    = orders.filter(o => o.paymentStatus === 'UNPAID' && o.status === 'DELIVERED').reduce((s, o) => s + o.codAmount, 0);

    res.json({
      totalProducts: products.length,
      lowStockProducts: products.filter(p => (stock[p.id] || 0) <= 0).length,
      totalOrders: orders.length,
      pendingOrders: pending.length,
      shippedOrders: shipped.length,
      deliveredOrders: delivered.length,
      returnedOrders: returned.length,
      totalRevenue,
      totalProfit,
      unpaidProfit,
      codPending,
      totalPayouts: payouts.filter(p => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Products ──────────────────────────────────────────────────────────────────

exports.getProducts = async (req, res) => {
  try {
    const id = orgId(req);
    const products = await prisma.commerceProduct.findMany({
      where: { organizationId: id },
      orderBy: { createdAt: 'desc' },
    });
    const stock = await computeStock(id);
    const result = products.map(p => ({ ...p, stock: stock[p.id] || 0 }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const { name, nameAr, description, category, sku, costPrice, sellingPrice, commission, unit, imageUrl } = req.body;
    const product = await prisma.commerceProduct.create({
      data: {
        organizationId: orgId(req),
        name, nameAr, description, category, sku,
        costPrice: parseFloat(costPrice) || 0,
        sellingPrice: parseFloat(sellingPrice) || 0,
        commission: parseFloat(commission) || 0,
        unit: unit || 'pièce',
        imageUrl,
      },
    });
    res.status(201).json(product);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const { name, nameAr, description, category, sku, costPrice, sellingPrice, commission, unit, isActive, imageUrl } = req.body;
    const product = await prisma.commerceProduct.updateMany({
      where: { id: req.params.id, organizationId: orgId(req) },
      data: {
        name, nameAr, description, category, sku,
        costPrice: parseFloat(costPrice) || 0,
        sellingPrice: parseFloat(sellingPrice) || 0,
        commission: parseFloat(commission) || 0,
        unit, isActive, imageUrl,
      },
    });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    await prisma.commerceProduct.updateMany({
      where: { id: req.params.id, organizationId: orgId(req) },
      data: { isActive: false },
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Warehouse / Stock ─────────────────────────────────────────────────────────

exports.getStockMovements = async (req, res) => {
  try {
    const id = orgId(req);
    const movements = await prisma.commerceStockMovement.findMany({
      where: { organizationId: id },
      include: { product: { select: { name: true, unit: true } } },
      orderBy: { date: 'desc' },
    });
    res.json(movements);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.addStockMovement = async (req, res) => {
  try {
    const { productId, type, quantity, unitCost, reference, notes, date } = req.body;
    if (!productId) return bad(res, 'المنتج مطلوب');
    if (!['IN', 'OUT', 'ADJUST', 'RETURN'].includes(type)) return bad(res, 'نوع الحركة غير صالح');
    const q = num(quantity);
    if (type === 'ADJUST' ? !(q >= 0) : !(q > 0)) return bad(res, 'الكمية غير صالحة');
    if (unitCost !== undefined && unitCost !== '' && unitCost !== null && !(num(unitCost) >= 0)) return bad(res, 'التكلفة غير صالحة');
    if (date && isNaN(new Date(date))) return bad(res, 'التاريخ غير صالح');
    const product = await prisma.commerceProduct.findFirst({ where: { id: productId, organizationId: orgId(req) }, select: { id: true } });
    if (!product) return bad(res, 'المنتج غير موجود');
    if (type === 'OUT') {
      const stock = await computeStock(orgId(req));
      if (q > (stock[productId] || 0)) return bad(res, `المخزون غير كافٍ (المتوفر ${stock[productId] || 0})`);
    }
    const movement = await prisma.commerceStockMovement.create({
      data: {
        organizationId: orgId(req),
        productId,
        type,
        quantity: parseFloat(quantity),
        unitCost: unitCost ? parseFloat(unitCost) : null,
        reference,
        notes,
        date: date ? new Date(date) : new Date(),
      },
    });
    res.status(201).json(movement);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Orders ────────────────────────────────────────────────────────────────────

exports.getOrders = async (req, res) => {
  try {
    const id = orgId(req);
    const { status } = req.query;
    const where = { organizationId: id };
    if (status) where.status = status;
    const orders = await prisma.commerceOrder.findMany({
      where,
      include: {
        items: { include: { product: { select: { name: true, unit: true } } } },
        profit: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createOrder = async (req, res) => {
  try {
    const id = orgId(req);
    const { clientName, clientPhone, clientAddress, clientCity, shippingCost, notes, carrier, items } = req.body;

    if (!items || !items.length) return res.status(400).json({ message: 'يجب إضافة منتج واحد على الأقل' });
    if (!clientName || !String(clientName).trim()) return bad(res, 'اسم الزبون مطلوب');
    if (shippingCost !== undefined && shippingCost !== '' && !(num(shippingCost) >= 0)) return bad(res, 'تكلفة الشحن غير صالحة');

    let totalAmount = 0;
    let totalCogs = 0;
    let platformFee = 0;
    const need = {};

    const itemsData = [];
    for (const item of items) {
      const product = await prisma.commerceProduct.findFirst({
        where: { id: item.productId, organizationId: id },
      });
      if (!product) return bad(res, 'منتج غير موجود في الطلب');
      const qty = num(item.quantity);
      if (!(qty > 0)) return bad(res, `كمية غير صالحة لـ ${product.name}`);
      need[product.id] = (need[product.id] || 0) + qty;
      const subtotal = qty * product.sellingPrice;
      totalAmount += subtotal;
      totalCogs += qty * product.costPrice;
      platformFee += qty * (product.commission || 0);
      itemsData.push({
        productId: item.productId,
        quantity: qty,
        unitPrice: product.sellingPrice,
        costPrice: product.costPrice,
        subtotal,
      });
    }

    const stock = await computeStock(id);
    for (const [pid, qty] of Object.entries(need)) {
      if (qty > (stock[pid] || 0)) {
        const p = await prisma.commerceProduct.findUnique({ where: { id: pid }, select: { name: true } });
        return bad(res, `المخزون غير كافٍ لـ ${p?.name}: المتوفر ${stock[pid] || 0}، المطلوب ${qty}`);
      }
    }

    const orderNumber = await nextNumber(id, 'CMD', { model: 'commerceOrder', field: 'orderNumber' });
    const shipping = num(shippingCost) || 0;
    const codAmount = totalAmount + shipping;
    // commission is a fixed amount (MAD) per unit sold
    const netProfit = totalAmount - totalCogs - shipping - platformFee;

    const order = await prisma.commerceOrder.create({
      data: {
        organizationId: id,
        orderNumber,
        clientName, clientPhone, clientAddress, clientCity,
        totalAmount,
        codAmount,
        shippingCost: shipping,
        carrier,
        notes,
        items: { create: itemsData },
      },
      include: { items: true },
    });

    // Create profit record
    await prisma.commerceOrderProfit.create({
      data: {
        organizationId: id,
        orderId: order.id,
        revenue: totalAmount,
        cogs: totalCogs,
        shippingCost: shipping,
        platformFee,
        netProfit,
      },
    });

    // Deduct stock
    for (const item of itemsData) {
      await prisma.commerceStockMovement.create({
        data: {
          organizationId: id,
          productId: item.productId,
          type: 'OUT',
          quantity: item.quantity,
          reference: orderNumber,
          notes: `طلب ${orderNumber}`,
        },
      });
    }

    res.status(201).json(order);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { status, paymentStatus, trackingNumber, carrier } = req.body;
    if (status && !ORDER_STATUSES.includes(status)) return bad(res, 'حالة غير صالحة');
    if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) return bad(res, 'حالة الدفع غير صالحة');

    const order = await prisma.commerceOrder.findFirst({
      where: { id: req.params.id, organizationId: orgId(req) },
      include: { items: true },
    });
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });

    const data = {};
    if (status && status !== order.status) {
      if (CLOSED.includes(order.status)) return bad(res, 'الطلب مغلق (مرجع أو ملغى) ولا يمكن تغيير حالته');
      data.status = status;
      if (status === 'SHIPPED') data.shippedAt = new Date();
      if (status === 'DELIVERED') data.deliveredAt = new Date();
      if (CLOSED.includes(status)) {
        // Stock comes back exactly once, and the order no longer earns anything
        await returnOrderStock(orgId(req), order);
        const lostShipping = status === 'RETURNED' ? order.shippingCost : 0;
        await prisma.commerceOrderProfit.updateMany({
          where: { orderId: order.id, organizationId: orgId(req) },
          data: { revenue: 0, cogs: 0, platformFee: 0, netProfit: -lostShipping },
        });
      }
    }
    if (paymentStatus) data.paymentStatus = paymentStatus;
    if (trackingNumber) data.trackingNumber = trackingNumber;
    if (carrier) data.carrier = carrier;

    await prisma.commerceOrder.update({ where: { id: order.id }, data });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteOrder = async (req, res) => {
  try {
    const id = orgId(req);
    const order = await prisma.commerceOrder.findFirst({
      where: { id: req.params.id, organizationId: id },
    });
    if (!order) return res.status(404).json({ message: 'الطلب غير موجود' });
    if (!['PENDING', 'CANCELLED'].includes(order.status)) {
      return res.status(400).json({ message: 'لا يمكن حذف طلب في حالة متقدمة' });
    }
    // A pending order still holds its stock: give it back (a cancelled one already did)
    if (order.status === 'PENDING') {
      await prisma.commerceStockMovement.deleteMany({ where: { organizationId: id, reference: order.orderNumber, type: 'OUT' } });
    }
    await prisma.commerceOrderProfit.deleteMany({ where: { orderId: req.params.id } });
    await prisma.commerceOrderItem.deleteMany({ where: { orderId: req.params.id } });
    await prisma.commerceOrder.deleteMany({ where: { id: req.params.id, organizationId: id } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Profits / COD ─────────────────────────────────────────────────────────────

exports.getProfits = async (req, res) => {
  try {
    const id = orgId(req);
    const profits = await prisma.commerceOrderProfit.findMany({
      where: { organizationId: id },
      include: {
        order: { select: { orderNumber: true, clientName: true, status: true, paymentStatus: true, orderDate: true, codAmount: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(profits);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Payouts ───────────────────────────────────────────────────────────────────

exports.getPayouts = async (req, res) => {
  try {
    const payouts = await prisma.commercePayout.findMany({
      where: { organizationId: orgId(req) },
      orderBy: { createdAt: 'desc' },
    });
    res.json(payouts);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createPayout = async (req, res) => {
  try {
    const id = orgId(req);
    const { amount, method, reference, notes, periodStart, periodEnd } = req.body;
    let { orderIds } = req.body;
    if (!(num(amount) > 0)) return bad(res, 'المبلغ يجب أن يكون أكبر من 0');

    // Without an explicit list, settle every unpaid profit of delivered orders
    if (!Array.isArray(orderIds) || !orderIds.length) {
      const unpaid = await prisma.commerceOrderProfit.findMany({
        where: { organizationId: id, isPaidOut: false, order: { status: 'DELIVERED' } },
        select: { orderId: true },
      });
      orderIds = unpaid.map((p) => p.orderId);
    }

    const payout = await prisma.commercePayout.create({
      data: {
        organizationId: id,
        amount: num(amount),
        ordersCount: orderIds.length,
        method: method || 'BANK_TRANSFER',
        reference,
        notes,
        periodStart: periodStart ? new Date(periodStart) : null,
        periodEnd: periodEnd ? new Date(periodEnd) : null,
        status: 'PAID',
        paidAt: new Date(),
      },
    });

    if (orderIds?.length) {
      await prisma.commerceOrderProfit.updateMany({
        where: { orderId: { in: orderIds }, organizationId: id },
        data: { isPaidOut: true, payoutId: payout.id },
      });
    }

    res.status(201).json(payout);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
