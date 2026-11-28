const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const prisma = require('../../config/database');
const { generateToken } = require('../../config/jwt');
const { serverError } = require('../../utils/httpError');

const RESET_TTL_MS = 48 * 60 * 60 * 1000; // invitation / reset links: 48h
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const baseUrl = () => (process.env.FRONTEND_URL || 'https://mareac.digima.cloud').split(',')[0].replace(/\/$/, '');

// Fields a partner may see about themselves (never the password hash or tokens)
const publicProfile = (p) => ({
  id: p.id, name: p.name, email: p.email, phone: p.phone,
  bankName: p.bankName, bankAccount: p.bankAccount, bankHolder: p.bankHolder,
  firstRate: p.firstRate, renewalRate: p.renewalRate, createdAt: p.createdAt,
});

/** Creates a one-time link to set/reset the password and emails it. Used for invitations too. */
async function sendPasswordLink(partner, { invitation }) {
  const token = crypto.randomBytes(32).toString('hex');
  await prisma.promoSeller.update({
    where: { id: partner.id },
    data: { resetTokenHash: hashToken(token), resetTokenExpires: new Date(Date.now() + RESET_TTL_MS) },
  });
  const link = `${baseUrl()}/partner/set-password?token=${token}`;
  const { sendEmail } = require('../../utils/mailer');
  const subject = invitation
    ? 'Votre espace partenaire Minassatona — فضاء الشريك'
    : 'Réinitialisation du mot de passe — إعادة تعيين كلمة المرور';
  await sendEmail(partner.email, subject, `
    <div dir="rtl" style="font-family:Arial,sans-serif">
      <p>مرحباً ${partner.name}،</p>
      <p>${invitation ? 'تمت إضافتك كشريك في منصتنا. من فضاء الشريك تتابع الجمعيات التي انضمت عن طريقك وعمولاتك ومدفوعاتك.' : 'لإعادة تعيين كلمة المرور:'}</p>
      <p>اضغط على الرابط لاختيار كلمة المرور (صالح لمدة 48 ساعة):</p>
      <p><a href="${link}">${link}</a></p>
    </div><hr/>
    <div style="font-family:Arial,sans-serif">
      <p>Bonjour ${partner.name},</p>
      <p>${invitation ? 'Vous êtes désormais partenaire Minassatona. Votre espace vous permet de suivre les associations parrainées, vos commissions et vos paiements.' : 'Pour réinitialiser votre mot de passe :'}</p>
      <p>Cliquez sur ce lien pour choisir votre mot de passe (valable 48 heures) :</p>
      <p><a href="${link}">${link}</a></p>
    </div>`);
  return link;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

const login = async (req, res) => {
  try {
    const email = String(req.body.email || '').trim();
    const password = String(req.body.password || '');
    const partner = email ? await prisma.promoSeller.findUnique({ where: { email } }) : null;
    const ok = partner && partner.isActive && partner.passwordHash && (await bcrypt.compare(password, partner.passwordHash));
    if (!ok) return res.status(401).json({ message: 'Email ou mot de passe incorrect', messageAr: 'البريد أو كلمة المرور غير صحيحة' });
    await prisma.promoSeller.update({ where: { id: partner.id }, data: { lastLoginAt: new Date() } });
    res.json({ token: generateToken({ partnerId: partner.id, kind: 'partner' }), partner: publicProfile(partner) });
  } catch (err) { serverError(res, err); }
};

const forgotPassword = async (req, res) => {
  const generic = { message: 'Si un compte existe, un lien a été envoyé.', messageAr: 'إذا كان الحساب موجوداً، فقد أُرسل الرابط إلى بريده.' };
  try {
    const email = String(req.body.email || '').trim();
    const partner = email ? await prisma.promoSeller.findUnique({ where: { email } }) : null;
    if (partner && partner.isActive) {
      try { await sendPasswordLink(partner, { invitation: false }); }
      catch (e) { console.error('[partner forgot] email not sent:', e.message); }
    }
    res.json(generic);
  } catch (err) { serverError(res, err); }
};

const setPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ message: 'Token et mot de passe requis' });
    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Au moins 8 caractères', messageAr: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' });
    }
    const partner = await prisma.promoSeller.findFirst({
      where: { resetTokenHash: hashToken(String(token)), resetTokenExpires: { gt: new Date() } },
    });
    if (!partner) return res.status(400).json({ message: 'Lien invalide ou expiré', messageAr: 'الرابط غير صالح أو منتهي الصلاحية' });
    await prisma.promoSeller.update({
      where: { id: partner.id },
      data: { passwordHash: await bcrypt.hash(String(password), 12), resetTokenHash: null, resetTokenExpires: null },
    });
    res.json({ message: 'OK', messageAr: 'تم حفظ كلمة المرور' });
  } catch (err) { serverError(res, err); }
};

// ── Dashboard ─────────────────────────────────────────────────────────────────

const getMe = async (req, res) => {
  try {
    const codes = await prisma.promoCode.findMany({
      where: { sellerId: req.partner.id, isActive: true },
      select: { code: true, discountType: true, discountValue: true, expiresAt: true },
    });
    res.json({
      ...publicProfile(req.partner),
      codes: codes.map((c) => ({ ...c, signupUrl: `${baseUrl()}/register?promo=${encodeURIComponent(c.code)}` })),
    });
  } catch (err) { serverError(res, err); }
};

const updateMe = async (req, res) => {
  try {
    const { phone, bankName, bankAccount, bankHolder } = req.body;
    const p = await prisma.promoSeller.update({
      where: { id: req.partner.id },
      data: {
        ...(phone !== undefined && { phone }),
        ...(bankName !== undefined && { bankName }),
        ...(bankAccount !== undefined && { bankAccount }),
        ...(bankHolder !== undefined && { bankHolder }),
      },
    });
    res.json(publicProfile(p));
  } catch (err) { serverError(res, err); }
};

const getSummary = async (req, res) => {
  try {
    const sellerId = req.partner.id;
    const [usages, earned, paid] = await Promise.all([
      prisma.promoCodeUsage.findMany({ where: { sellerId }, select: { organizationId: true } }),
      prisma.partnerCommission.aggregate({ where: { sellerId, status: 'EARNED' }, _sum: { amount: true } }),
      prisma.partnerCommission.aggregate({ where: { sellerId, status: 'PAID' }, _sum: { amount: true } }),
    ]);
    const orgIds = [...new Set(usages.map((u) => u.organizationId))];
    const subs = await prisma.subscription.findMany({ where: { organizationId: { in: orgIds } }, select: { status: true } });
    res.json({
      referrals: orgIds.length,
      activeClients: subs.filter((s) => s.status === 'ACTIVE').length,
      inTrial: subs.filter((s) => s.status === 'TRIAL').length,
      earned: earned._sum.amount || 0,   // owed to the partner, not yet paid
      paid: paid._sum.amount || 0,
    });
  } catch (err) { serverError(res, err); }
};

// Referred organizations: name, signup date and subscription state only
const getReferrals = async (req, res) => {
  try {
    const usages = await prisma.promoCodeUsage.findMany({
      where: { sellerId: req.partner.id },
      orderBy: { usedAt: 'desc' },
      include: { promoCode: { select: { code: true } } },
    });
    const orgIds = [...new Set(usages.map((u) => u.organizationId))];
    const [subs, totals] = await Promise.all([
      prisma.subscription.findMany({ where: { organizationId: { in: orgIds } }, select: { organizationId: true, status: true, plan: true, expiresAt: true } }),
      prisma.partnerCommission.groupBy({ by: ['organizationId'], where: { sellerId: req.partner.id }, _sum: { amount: true } }),
    ]);
    const subBy = Object.fromEntries(subs.map((s) => [s.organizationId, s]));
    const totBy = Object.fromEntries(totals.map((t) => [t.organizationId, t._sum.amount || 0]));
    res.json(usages.map((u) => ({
      organizationId: u.organizationId,
      orgName: u.orgName,
      code: u.promoCode?.code,
      signedUpAt: u.usedAt,
      status: subBy[u.organizationId]?.status || 'UNKNOWN',
      expiresAt: subBy[u.organizationId]?.expiresAt || null,
      commissionTotal: totBy[u.organizationId] || 0,
    })));
  } catch (err) { serverError(res, err); }
};

const getCommissions = async (req, res) => {
  try {
    const rows = await prisma.partnerCommission.findMany({
      where: { sellerId: req.partner.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orgName: true, paymentAmount: true, type: true, rate: true, amount: true, status: true, createdAt: true, payoutId: true },
    });
    res.json(rows);
  } catch (err) { serverError(res, err); }
};

const getPayouts = async (req, res) => {
  try {
    const rows = await prisma.partnerPayout.findMany({
      where: { sellerId: req.partner.id },
      orderBy: { paidAt: 'desc' },
      include: { _count: { select: { commissions: true } } },
    });
    res.json(rows.map(({ _count, sellerId, ...p }) => ({ ...p, commissionsCount: _count.commissions })));
  } catch (err) { serverError(res, err); }
};

module.exports = {
  login, forgotPassword, setPassword, getMe, updateMe, getSummary, getReferrals, getCommissions, getPayouts,
  sendPasswordLink,
};
