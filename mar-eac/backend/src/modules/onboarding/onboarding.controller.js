const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const { focusLink, addMemberLink, addBoardLink } = require('../../utils/setupLinks');

// The assistant is for organizations registered once it was released
const ONBOARDING_SINCE = new Date('2026-11-30T00:00:00Z');

const isCoopOrg = (org) => org.conversionStatus === 'CONVERTED' || org.signupAs === 'COOPERATIVE';

/**
 * Setup steps an organization needs for the app to work well.
 * Each step is checked against the real data, so it ticks itself when done.
 */
async function computeSteps(org) {
  const coop = isCoopOrg(org);
  const roles = await prisma.member.findMany({
    where: { organizationId: org.id, isActive: true, role: { in: ['PRESIDENT', 'TREASURER', 'SECRETARY'] } },
    select: { role: true },
  });
  const has = (r) => roles.some((m) => m.role === r);
  const memberCount = await prisma.member.count({ where: { organizationId: org.id } });

  // The Arabic settings form fills cityAr / addressAr
  const missingProfile = { phone: !org.phone, city: !(org.city || org.cityAr), address: !(org.address || org.addressAr) };
  const missingRole = ['PRESIDENT', 'TREASURER', 'SECRETARY'].find((r) => !has(r));

  const steps = [
    {
      key: 'profile', link: focusLink('/settings', missingProfile),
      done: !Object.values(missingProfile).some(Boolean),
      ar: { title: coop ? 'معلومات التعاونية' : 'معلومات الجمعية', hint: 'الهاتف، المدينة والعنوان (والشعار إن وُجد) — تظهر في التقارير والوثائق.' },
      fr: { title: coop ? 'Informations de la coopérative' : "Informations de l'association", hint: 'Téléphone, ville et adresse (et logo) — affichés dans les rapports et documents.' },
    },
    {
      key: 'bureau', link: addBoardLink(missingRole),
      done: !missingRole,
      ar: { title: coop ? 'مجلس الإدارة' : 'المكتب المسيّر', hint: 'أضف الرئيس وأمين المال والكاتب من «المنخرطون / الأعضاء» واختر دور كل واحد.' },
      fr: { title: coop ? "Conseil d'administration" : 'Bureau', hint: 'Ajoutez le président, le trésorier et le secrétaire depuis « Membres » en choisissant leur fonction.' },
    },
    {
      key: 'members', link: addMemberLink(),
      done: memberCount >= 5,
      ar: { title: coop ? 'منخرطون آخرون' : 'المنخرطون', hint: 'سجّل 5 أعضاء على الأقل لتبدأ الاجتماعات والتقارير بشكل صحيح.' },
      fr: { title: coop ? 'Autres adhérents' : 'Adhérents', hint: 'Enregistrez au moins 5 adhérents pour des réunions et rapports corrects.' },
    },
  ];

  if (coop) {
    steps.push({
      key: 'capital', link: '/settings?focus=partsValeur',
      done: !!(org.partsValeur && org.partsValeur > 0),
      ar: { title: 'قيمة الحصة الاجتماعية', hint: 'حدّد قيمة الحصة (ورأس المال) في الإعدادات ليُحتسب رأس المال تلقائياً.' },
      fr: { title: 'Valeur de la part sociale', hint: 'Indiquez la valeur de la part (et le capital) dans Paramètres pour calculer le capital.' },
    });
  } else {
    steps.push({
      key: 'fee', link: '/settings?focus=membershipFee',
      done: !!(org.membershipFee && org.membershipFee > 0),
      ar: { title: 'واجب الانخراط السنوي', hint: 'حدّد مبلغ الاشتراك السنوي ليُسجَّل تلقائياً في المالية عند كل قبول أو تجديد.' },
      fr: { title: 'Cotisation annuelle', hint: 'Fixez le montant de la cotisation : il sera enregistré dans les finances à chaque adhésion ou renouvellement.' },
    });
  }

  if ((org.modules || []).includes('WATER')) {
    const tariff = await prisma.waterTariff.findUnique({ where: { organizationId: org.id } });
    steps.push({
      key: 'water', link: '/water?tab=tariff&focus=waterFixedFee',
      done: !!tariff,
      ar: { title: 'تسعيرة الماء', hint: 'حدّد التسعيرة في «تدبير الماء ← التسعيرة» لتُحسب الفواتير بشكل صحيح.' },
      fr: { title: "Tarif de l'eau", hint: "Définissez le tarif dans « Gestion de l'eau → Tarification » pour des factures correctes." },
    });
  }
  return steps;
}

const getOnboarding = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const steps = await computeSteps(org);
    res.json({
      eligible: new Date(org.createdAt) >= ONBOARDING_SINCE,
      completed: !!org.onboardingCompletedAt,
      completedAt: org.onboardingCompletedAt,
      isCoop: isCoopOrg(org),
      steps,
      doneCount: steps.filter((s) => s.done).length,
    });
  } catch (err) { serverError(res, err); }
};

// Finishes the assistant (all steps must be done) and alerts the super admin once
const completeOnboarding = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id }, include: { subscription: true } });
    if (org.onboardingCompletedAt) return res.json({ completed: true });
    const steps = await computeSteps(org);
    const missing = steps.filter((s) => !s.done);
    if (missing.length) {
      return res.status(400).json({
        message: `Steps left: ${missing.map((s) => s.fr.title).join(', ')}`,
        messageAr: `بقيت خطوات: ${missing.map((s) => s.ar.title).join('، ')}`,
      });
    }
    await prisma.organization.update({ where: { id: org.id }, data: { onboardingCompletedAt: new Date() } });

    // Who brought them (partner) if they signed up with a partner's code
    const usage = await prisma.promoCodeUsage.findFirst({
      where: { organizationId: org.id },
      include: { promoCode: { select: { code: true } }, seller: { select: { name: true, email: true } } },
    });
    const admin = await prisma.user.findFirst({ where: { organizationId: org.id, role: 'ADMIN' }, select: { name: true, email: true } });
    const coop = isCoopOrg(org);
    const data = {
      orgName: org.name,
      kind: coop ? 'COOP' : 'ASSOC',
      email: org.email,
      phone: org.phone,
      adminName: admin?.name || null,
      adminEmail: admin?.email || null,
      city: org.city,
      trialEndsAt: org.trialEndsAt,
      subscriptionStatus: org.subscription?.status || null,
      partner: usage?.seller ? { name: usage.seller.name, email: usage.seller.email, code: usage.promoCode?.code } : null,
      promoCode: usage?.promoCode?.code || null,
    };
    await prisma.adminAlert.create({
      data: {
        type: 'ONBOARDING_COMPLETED',
        organizationId: org.id,
        title: `${coop ? 'New cooperative' : 'New association'} ready: ${org.name}`,
        titleAr: `${coop ? 'تعاونية جديدة' : 'جمعية جديدة'} أكملت الإعداد: ${org.name}`,
        data,
      },
    });

    // Best-effort email to the platform owner
    try {
      const to = process.env.SUPER_ADMIN_EMAIL;
      if (to) {
        const { sendEmail } = require('../../utils/mailer');
        const d = (x) => (x ? new Date(x).toLocaleDateString('fr-FR') : '—');
        await sendEmail(to, `🎉 ${coop ? 'Nouvelle coopérative' : 'Nouvelle association'} : ${org.name}`, `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h3>${coop ? 'تعاونية جديدة' : 'جمعية جديدة'} أكملت الإعداد: ${org.name}</h3>
            <p>البريد: ${org.email}<br/>الهاتف: ${org.phone || '—'}<br/>المدينة: ${org.city || '—'}<br/>
            المسؤول: ${admin?.name || '—'} (${admin?.email || '—'})<br/>
            نهاية التجربة: ${d(org.trialEndsAt)}<br/>
            ${usage?.seller ? `جاءت عن طريق الشريك: ${usage.seller.name} (الكود ${usage.promoCode?.code})` : 'بدون شريك'}</p>
          </div>`);
      }
    } catch (e) { console.error('[onboarding email]', e.message); }

    res.json({ completed: true });
  } catch (err) { serverError(res, err); }
};

module.exports = { getOnboarding, completeOnboarding, computeSteps };
