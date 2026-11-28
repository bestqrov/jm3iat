const prisma = require('../config/database');

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Called when the super admin records a subscription payment for an organization.
 * If that organization signed up with a partner's promo code, the partner earns
 * firstRate % of the first payment and renewalRate % of every later one.
 * Returns the commission created, or null.
 */
async function recordCommissionForPayment(payment) {
  const usage = await prisma.promoCodeUsage.findFirst({
    where: { organizationId: payment.organizationId, sellerId: { not: null } },
    orderBy: { usedAt: 'asc' },
    include: { seller: true },
  });
  const seller = usage?.seller;
  if (!seller || !seller.isActive || !(payment.amount > 0)) return null;

  const previous = await prisma.partnerCommission.count({
    where: { sellerId: seller.id, organizationId: payment.organizationId },
  });
  const type = previous === 0 ? 'FIRST' : 'RENEWAL';
  const rate = type === 'FIRST' ? seller.firstRate : seller.renewalRate;
  if (!(rate > 0)) return null;

  return prisma.partnerCommission.create({
    data: {
      sellerId: seller.id,
      organizationId: payment.organizationId,
      orgName: usage.orgName,
      paymentId: payment.id,
      paymentAmount: payment.amount,
      type,
      rate,
      amount: round2((payment.amount * rate) / 100),
    },
  });
}

// A deleted payment cancels its commission, unless the partner was already paid for it.
async function removeCommissionForPayment(paymentId) {
  await prisma.partnerCommission.deleteMany({ where: { paymentId, status: 'EARNED' } });
}

module.exports = { recordCommissionForPayment, removeCommissionForPayment };
