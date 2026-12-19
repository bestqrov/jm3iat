const bcrypt = require('bcryptjs');
const { regionPair, hasArabic } = require('../../utils/regions');
const { serverError } = require('../../utils/httpError');
const path = require('path');
const fs = require('fs');
const prisma = require('../../config/database');
const { generateToken } = require('../../config/jwt');

const register = async (req, res) => {
  try {
    const {
      orgName, orgEmail, orgPhone, orgCity, orgRegion, bureauCreationDate,
      adminName, adminEmail, password, modules, assocType, promoCode, signupAs,
    } = req.body;

    if (!orgName || !orgEmail || !adminName || !adminEmail || !password) {
      return res.status(400).json({ message: 'Required fields missing' });
    }
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!EMAIL_RE.test(orgEmail) || !EMAIL_RE.test(adminEmail)) {
      return res.status(400).json({ message: 'Adresse email invalide', messageAr: 'البريد الإلكتروني غير صالح' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Le mot de passe doit contenir au moins 8 caractères', messageAr: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' });
    }

    // Refuse registering the same organization twice (same email in any case,
    // same name written slightly differently, or same phone)
    const { nameKey, phoneKey, conflict } = require('../../utils/duplicates');
    const sameEmailOrg = await prisma.organization.findFirst({ where: { email: { equals: String(orgEmail).trim(), mode: 'insensitive' } }, select: { id: true } });
    if (sameEmailOrg) return conflict(res, 'An organization is already registered with this email', 'هذا البريد مسجل مسبقاً لجمعية أخرى. إن كانت جمعيتك، ادخل بحسابها أو استرجع كلمة المرور.', 'orgEmail');
    const sameEmailUser = await prisma.user.findFirst({ where: { email: { equals: String(adminEmail).trim(), mode: 'insensitive' } }, select: { id: true } });
    if (sameEmailUser) return conflict(res, 'An account already exists with this email', 'يوجد حساب بهذا البريد الإلكتروني. استعمل «تسجيل الدخول» أو «نسيت كلمة المرور».', 'adminEmail');
    const others = await prisma.organization.findMany({ select: { name: true, nameAr: true, phone: true } });
    const nk = nameKey(orgName);
    if (nk && others.some((o) => nameKey(o.name) === nk || (o.nameAr && nameKey(o.nameAr) === nk))) {
      return conflict(res, 'An organization with this name is already registered', 'توجد جمعية أو تعاونية مسجلة بنفس الاسم. إن كانت لك، ادخل بحسابها أو استرجع كلمة المرور، أو تواصل معنا.', 'orgName');
    }
    const pk = phoneKey(orgPhone);
    if (pk && others.some((o) => phoneKey(o.phone) === pk)) {
      return conflict(res, 'This phone number is already used by another organization', 'رقم الهاتف هذا مستعمل من طرف جمعية أخرى مسجلة.', 'orgPhone');
    }

    // Validate promo code if provided
    let validPromo = null;
    if (promoCode) {
      const now = new Date();
      validPromo = await prisma.promoCode.findFirst({
        where: {
          code: promoCode.toUpperCase(),
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        include: { seller: true },
      });
      // Re-check maxUses manually since Prisma nested field comparison is not supported
      if (validPromo && validPromo.maxUses !== null && validPromo.usedCount >= validPromo.maxUses) {
        validPromo = null;
      }
      if (validPromo && validPromo.applicableTo.length > 0) {
        const type = assocType || 'REGULAR';
        if (!validPromo.applicableTo.includes(type)) validPromo = null;
      }
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const trialDays = 15;
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: orgName,
          email: orgEmail,
          phone: orgPhone,
          city: orgCity,
          region: regionPair(orgRegion).fr || orgRegion,
          // Fill the Arabic profile too, so settings are not empty after registration
          nameAr: hasArabic(orgName) ? orgName : null,
          cityAr: hasArabic(orgCity) ? orgCity : null,
          regionAr: regionPair(orgRegion).ar,
          assocType: assocType || 'REGULAR',
          trialEndsAt,
          // A cooperative sign-up gets its cooperative space straight away (same as the super admin's activation)
          ...(signupAs === 'COOPERATIVE'
            ? { modules: [...new Set([...(Array.isArray(modules) ? modules.filter((m) => SIGNUP_MODULES.includes(m)) : []), 'COOP'])],
                conversionStatus: 'CONVERTED', conversionApprovedAt: new Date() }
            : { modules: Array.isArray(modules) ? modules.filter((m) => SIGNUP_MODULES.includes(m)) : [] }),
          signupAs: signupAs === 'COOPERATIVE' ? 'COOPERATIVE' : null,
          bureauCreationDate: bureauCreationDate ? new Date(bureauCreationDate) : undefined,
        },
      });

      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          name: adminName,
          email: adminEmail,
          password: hashedPassword,
          role: 'ADMIN',
        },
      });

      // The person who registers is the president: they appear in the bureau right away
      await tx.member.create({
        data: {
          organizationId: org.id,
          name: adminName,
          email: adminEmail,
          phone: orgPhone || null,
          role: 'PRESIDENT',
          isActive: true,
          joinDate: new Date(),
        },
      });

      const subscription = await tx.subscription.create({
        data: {
          organizationId: org.id,
          plan: 'PREMIUM',
          status: 'TRIAL',
          expiresAt: trialEndsAt,
        },
      });

      if (validPromo) {
        // Signing up earns nothing yet: partners are paid a % of each subscription
        // payment (see utils/partnerCommission), so a trial that never pays costs nothing.
        const commissionAmount = 0;

        await tx.promoCodeUsage.create({
          data: {
            promoCodeId: validPromo.id,
            sellerId: validPromo.sellerId || null,
            organizationId: org.id,
            orgName: orgName,
            discountAmount: validPromo.discountValue,
            commissionAmount,
          },
        });

        await tx.promoCode.update({
          where: { id: validPromo.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      return { org, user, subscription, appliedPromo: validPromo };
    });

    const token = generateToken({ id: result.user.id, role: result.user.role });

    res.status(201).json({
      message: 'Organization registered successfully',
      token,
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        role: result.user.role,
      },
      organization: {
        ...result.org,
        subscription: result.subscription,
      },
      appliedPromo: result.appliedPromo
        ? {
            code: result.appliedPromo.code,
            discountType: result.appliedPromo.discountType,
            discountValue: result.appliedPromo.discountValue,
          }
        : null,
    });
  } catch (err) {
    console.error('Register error:', err);
    serverError(res, err);
  }
};

const validatePromoCode = async (req, res) => {
  try {
    const { code, assocType } = req.query;
    if (!code) return res.status(400).json({ message: 'code is required' });

    const now = new Date();
    const promo = await prisma.promoCode.findFirst({
      where: { code: code.toUpperCase(), isActive: true },
    });

    if (!promo) return res.status(404).json({ valid: false, message: 'Code invalide' });
    if (promo.expiresAt && promo.expiresAt < now) return res.status(400).json({ valid: false, message: 'Code expiré' });
    if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) return res.status(400).json({ valid: false, message: 'Code épuisé' });
    if (promo.applicableTo.length > 0 && assocType && !promo.applicableTo.includes(assocType)) {
      return res.status(400).json({ valid: false, message: 'Code non applicable à ce type' });
    }

    res.json({
      valid: true,
      code: promo.code,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
    });
  } catch (err) {
    serverError(res, err);
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password required' });
    }

    // Emails are matched case-insensitively ("Name@Gmail.com" == "name@gmail.com")
    const found = await prisma.user.findFirst({ where: { email: { equals: String(email).trim(), mode: 'insensitive' } }, select: { id: true } });
    const user = found && await prisma.user.findUnique({
      where: { id: found.id },
      include: {
        organization: {
          include: { subscription: true },
        },
      },
    });

    if (!user) return res.status(401).json({ message: 'Invalid credentials' });
    if (!user.isActive) return res.status(403).json({ message: 'Account disabled' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ message: 'Invalid credentials' });

    const token = generateToken({ id: user.id, role: user.role });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      },
      organization: user.organization,
      subscription: user.organization?.subscription,
    });
  } catch (err) {
    console.error('Login error:', err);
    serverError(res, err);
  }
};

const getMe = async (req, res) => {
  try {
    // Auto-expire trial if past due
    if (req.user.organizationId) {
      await prisma.subscription.updateMany({
        where: { organizationId: req.user.organizationId, status: 'TRIAL', expiresAt: { lt: new Date() } },
        data:  { status: 'EXPIRED' },
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        createdAt: true,
        organization: {
          include: { subscription: true },
        },
      },
    });
    res.json(user);
  } catch (err) {
    serverError(res, err);
  }
};

const updateProfile = async (req, res) => {
  try {
    const { name, currentPassword, newPassword } = req.body;
    const updateData = {};

    if (name) updateData.name = name;

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ message: 'كلمة المرور الحالية مطلوبة / Mot de passe actuel requis' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ message: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل / Le nouveau mot de passe doit contenir au moins 8 caractères' });
      }
      const user = await prisma.user.findUnique({ where: { id: req.user.id } });
      const valid = await bcrypt.compare(currentPassword, user.password);
      if (!valid) {
        return res.status(400).json({ message: 'كلمة المرور الحالية غير صحيحة / Mot de passe actuel incorrect' });
      }
      updateData.password = await bcrypt.hash(newPassword, 12);
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: updateData,
      select: { id: true, name: true, email: true, role: true },
    });

    res.json(updated);
  } catch (err) {
    serverError(res, err);
  }
};

const updateOrganization = async (req, res) => {
  try {
    const {
      name, email, phone, address, city, region, description, foundingDate, bureauCreationDate, activities, adminHistory,
      nameAr, cityAr, regionAr, addressAr, descriptionAr, activitiesAr, adminHistoryAr,
      bankName, bankAccount, bankRib, membershipFee, assocType, mandateDuration,
      whatsapp, facebook, instagram, tiktok, youtube,
      ice, registreCommerce, identifiantFiscal, capitalSocial, partsValeur, partsNombre, coopType,
      legalForm, opaType, activityType, mainActivity, law11212Date, tribunalRegNumber,
      groupementType, groupementName, province, cercle, communeRurale, douar,
      coordX, coordY, onssaAgreement, equipmentBenefited, equipmentNeeds,
      coopTypeOther, secondaryActivity, equipmentAidOrigin, otherNeeds,
    } = req.body;
    const num = (v) => (v === undefined ? undefined : (v === '' || v === null ? null : (Number.isFinite(parseFloat(v)) ? parseFloat(v) : null)));
    const bool = (v) => (v === undefined ? undefined : (v === '' || v === null ? null : v === true || v === 'true'));
    const orgId = req.user.organizationId;

    if (email) {
      const taken = await prisma.organization.findFirst({ where: { email: { equals: String(email).trim(), mode: 'insensitive' }, id: { not: orgId } }, select: { id: true } });
      if (taken) return res.status(409).json({ code: 'DUPLICATE', field: 'email', message: 'Email already used by another organization', messageAr: 'هذا البريد مستعمل من طرف جمعية أخرى.' });
    }

    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        name, phone, address, city, region, description, activities, adminHistory,
        nameAr, cityAr, regionAr, addressAr, descriptionAr, activitiesAr, adminHistoryAr,
        bankName, bankAccount, bankRib,
        membershipFee: membershipFee !== undefined ? parseFloat(membershipFee) || null : undefined,
        mandateDuration: mandateDuration !== undefined ? (parseInt(mandateDuration) || null) : undefined,
        ...(assocType ? { assocType } : {}),
        whatsapp, facebook, instagram, tiktok, youtube,
        ice, registreCommerce, identifiantFiscal,
        capitalSocial: (parseInt(partsNombre) && parseFloat(partsValeur))
          ? Math.round(parseInt(partsNombre) * parseFloat(partsValeur) * 100) / 100
          : (capitalSocial !== undefined ? (parseFloat(capitalSocial) || null) : undefined),
        partsValeur: partsValeur !== undefined ? (parseFloat(partsValeur) || null) : undefined,
        partsNombre: partsNombre !== undefined ? (parseInt(partsNombre) || null) : undefined,
        ...(coopType !== undefined ? { coopType } : {}),
        legalForm, opaType, activityType, mainActivity, tribunalRegNumber,
        groupementType, groupementName, province, cercle, communeRurale, douar, equipmentNeeds,
        coopTypeOther, secondaryActivity, equipmentAidOrigin, otherNeeds,
        coordX: num(coordX), coordY: num(coordY),
        onssaAgreement: bool(onssaAgreement), equipmentBenefited: bool(equipmentBenefited),
        law11212Date: law11212Date === undefined ? undefined : (law11212Date ? new Date(law11212Date) : null),
        ...(email ? { email } : {}),
        foundingDate: foundingDate ? new Date(foundingDate) : undefined,
        bureauCreationDate: bureauCreationDate ? new Date(bureauCreationDate) : undefined,
      },
    });

    res.json(updated);
  } catch (err) {
    serverError(res, err);
  }
};

const uploadLogo = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const orgId = req.user.organizationId;

    // Use buffer directly from memory storage (no filesystem dependency)
    const fileBuffer = req.file.buffer;
    const mimeType = req.file.mimetype || 'image/jpeg';
    const logoDataUrl = `data:${mimeType};base64,${fileBuffer.toString('base64')}`;

    // Delete old disk logo if it was stored as a file path (legacy)
    const current = await prisma.organization.findUnique({ where: { id: orgId }, select: { logo: true } });
    if (current?.logo && current.logo.startsWith('/uploads/')) {
      const uploadDir = process.env.UPLOAD_DIR || path.resolve('./uploads');
      const oldPath = path.join(uploadDir, path.basename(current.logo));
      try { if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath); } catch (_) {}
    }

    const updated = await prisma.organization.update({ where: { id: orgId }, data: { logo: logoDataUrl } });
    res.json({ logo: updated.logo });
  } catch (err) {
    serverError(res, err);
  }
};

// Modules a new organization may pick itself (COOP and paid add-ons are granted by the platform)
const SIGNUP_MODULES = ['PROJECTS', 'TRANSPORT', 'PRODUCTIVE', 'WATER'];
const PLAN_TIED_MODULES = ['PROJECTS', 'TRANSPORT', 'PRODUCTIVE', 'WATER'];

const PLAN_LEVELS = { BASIC: 1, STANDARD: 2, PREMIUM: 3 };

const PLAN_ALLOWED_MODULES = {
  BASIC:    [],
  STANDARD: ['PROJECTS', 'TRANSPORT'],
  PREMIUM:  ['PROJECTS', 'TRANSPORT', 'PRODUCTIVE', 'WATER'],
};

// Apply a plan change: clear excess modules + update subscription
const applyPlanChange = async (orgId, plan) => {
  const allowed = PLAN_ALLOWED_MODULES[plan];
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { modules: true } });
  const newModules = (org?.modules ?? []).filter((m) => !PLAN_TIED_MODULES.includes(m) || allowed.includes(m));
  await prisma.organization.update({ where: { id: orgId }, data: { modules: newModules } });

  const expiresAt = new Date();
  expiresAt.setFullYear(expiresAt.getFullYear() + 1);

  return prisma.subscription.upsert({
    where: { organizationId: orgId },
    update: { plan, status: 'ACTIVE', expiresAt, pendingPlan: null },
    create: { organizationId: orgId, plan, status: 'ACTIVE', expiresAt },
  });
};

const upgradeSubscription = async (req, res) => {
  try {
    const { plan } = req.body;
    const VALID_PLANS = ['BASIC', 'STANDARD', 'PREMIUM'];
    if (!VALID_PLANS.includes(plan)) {
      return res.status(400).json({ message: 'Invalid plan' });
    }
    const orgId = req.user.organizationId;

    const current = await prisma.subscription.findUnique({ where: { organizationId: orgId } });
    const currentLevel = PLAN_LEVELS[current?.plan || 'BASIC'];
    const targetLevel  = PLAN_LEVELS[plan];

    // Downgrade: set pending — requires superadmin approval
    if (targetLevel < currentLevel) {
      const sub = await prisma.subscription.upsert({
        where:  { organizationId: orgId },
        update: { pendingPlan: plan },
        create: { organizationId: orgId, plan: current?.plan || 'BASIC', pendingPlan: plan },
      });
      return res.json({ pending: true, sub });
    }

    // Upgrade or same level: apply immediately
    const sub = await applyPlanChange(orgId, plan);
    res.json({ pending: false, sub });
  } catch (err) {
    serverError(res, err);
  }
};

const cancelDowngrade = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const sub = await prisma.subscription.update({
      where: { organizationId: orgId },
      data:  { pendingPlan: null },
    });
    res.json(sub);
  } catch (err) {
    serverError(res, err);
  }
};

module.exports.applyPlanChange = applyPlanChange;

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour
const hashToken = (t) => require('crypto').createHash('sha256').update(t).digest('hex');

// Always answers the same way, whether or not the email exists, so it can't be
// used to probe accounts. The reset link is only ever sent to the account's email.
const forgotPassword = async (req, res) => {
  const generic = {
    message: 'Si un compte existe pour cet email, un lien de réinitialisation a été envoyé.',
    messageAr: 'إذا كان هناك حساب بهذا البريد، فقد أُرسل إليه رابط إعادة التعيين.',
  };
  try {
    const email = String(req.body.email || '').trim();
    if (!email) return res.status(400).json({ message: 'Email requis' });

    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (!user || !user.isActive) return res.json(generic);

    const token = require('crypto').randomBytes(32).toString('hex');
    await prisma.user.update({
      where: { id: user.id },
      data: { resetTokenHash: hashToken(token), resetTokenExpires: new Date(Date.now() + RESET_TTL_MS) },
    });

    const base = (process.env.FRONTEND_URL || 'https://mareac.digima.cloud').split(',')[0].replace(/\/$/, '');
    const link = `${base}/reset-password?token=${token}`;
    try {
      const { sendEmail } = require('../../utils/mailer');
      await sendEmail(user.email, 'Réinitialisation du mot de passe — إعادة تعيين كلمة المرور', `
        <div dir="rtl" style="font-family:Arial,sans-serif">
          <p>مرحباً ${user.name}،</p>
          <p>لإعادة تعيين كلمة المرور، اضغط على الرابط التالي (صالح لمدة ساعة واحدة):</p>
          <p><a href="${link}">${link}</a></p>
          <p>إذا لم تطلب ذلك، تجاهل هذه الرسالة.</p>
        </div>
        <hr/>
        <div style="font-family:Arial,sans-serif">
          <p>Bonjour ${user.name},</p>
          <p>Pour réinitialiser votre mot de passe, cliquez sur ce lien (valable 1 heure) :</p>
          <p><a href="${link}">${link}</a></p>
        </div>`);
    } catch (mailErr) {
      console.error('[forgotPassword] email not sent:', mailErr.message);
    }
    res.json(generic);
  } catch (err) {
    console.error(err);
    serverError(res, err);
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ message: 'Token et mot de passe requis' });
    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Le mot de passe doit contenir au moins 8 caractères', messageAr: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' });
    }
    const user = await prisma.user.findFirst({
      where: { resetTokenHash: hashToken(String(token)), resetTokenExpires: { gt: new Date() } },
    });
    if (!user) {
      return res.status(400).json({ message: 'Lien invalide ou expiré', messageAr: 'الرابط غير صالح أو منتهي الصلاحية' });
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(String(password), 12), resetTokenHash: null, resetTokenExpires: null },
    });
    res.json({ message: 'Mot de passe modifié', messageAr: 'تم تغيير كلمة المرور' });
  } catch (err) {
    console.error(err);
    serverError(res, err);
  }
};

const TOGGLEABLE_ADDONS = ['BACKUP', 'WHATSAPP', 'SMART_METER'];

const toggleAddon = async (req, res) => {
  try {
    const { addon } = req.body;
    if (!TOGGLEABLE_ADDONS.includes(addon)) {
      return res.status(400).json({ message: 'Invalid addon key' });
    }

    const org = await prisma.organization.findUnique({
      where: { id: req.user.organizationId },
      select: { modules: true },
    });

    const modules = org.modules || [];
    const enabled = modules.includes(addon);
    const updated = enabled ? modules.filter(m => m !== addon) : [...modules, addon];

    await prisma.organization.update({
      where: { id: req.user.organizationId },
      data: { modules: updated },
    });

    res.json({ enabled: !enabled, modules: updated });
  } catch (err) {
    serverError(res, err);
  }
};

// ── Request conversion (association → cooperative) ────────────────────────────

const requestConversion = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) return res.status(404).json({ message: 'Organization not found' });
    if (org.conversionStatus === 'CONVERTED') return res.status(400).json({ message: 'Already converted' });
    if (org.conversionStatus === 'PENDING_CONVERSION') return res.status(400).json({ message: 'Conversion already pending' });

    await prisma.organization.update({
      where: { id: orgId },
      data: { conversionStatus: 'PENDING_CONVERSION', conversionRequestedAt: new Date() },
    });
    res.json({ ok: true });
  } catch (err) {
    serverError(res, err);
  }
};

module.exports = { register, login, getMe, updateProfile, updateOrganization, uploadLogo, upgradeSubscription, cancelDowngrade, applyPlanChange, forgotPassword, resetPassword, toggleAddon, requestConversion, validatePromoCode };
