// Adaptation of cooperatives to law 112.12: a checklist computed from real data,
// plus a request for assistance that alerts the platform team.
const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const { boardWomenStatus } = require('../../utils/womenQuota');

const isCoopOrg = (org) => org.conversionStatus === 'CONVERTED' || org.signupAs === 'COOPERATIVE';
const MIN_MEMBERS = 5; // law 112.12: at least five founding members

async function computeLawSteps(org) {
  const [roles, members, lastAg, women] = await Promise.all([
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true, role: { in: ['PRESIDENT', 'TREASURER'] } }, select: { role: true } }),
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true }, select: { cin: true, gender: true } }),
    prisma.meeting.findFirst({ where: { organizationId: org.id, meetingType: 'GA', date: { lte: new Date() } }, orderBy: { date: 'desc' }, select: { date: true } }),
    boardWomenStatus(org.id),
  ]);
  const has = (r) => roles.some((m) => m.role === r);
  const yearAgo = new Date(Date.now() - 365 * 86400000);
  const complete = members.filter((m) => m.cin && m.gender).length;
  return [
    { key: 'members', done: members.length >= MIN_MEMBERS && complete === members.length, link: '/members',
      ar: `${MIN_MEMBERS} أعضاء على الأقل مع رقم البطاقة الوطنية والجنس لكل عضو (${complete}/${members.length})`,
      fr: `Au moins ${MIN_MEMBERS} adhérents avec CIN et genre renseignés (${complete}/${members.length})` },
    { key: 'board', done: has('PRESIDENT') && has('TREASURER') && women.ok, link: '/administratifs',
      ar: 'مجلس الإدارة: رئيس وأمين مال وامرأة واحدة على الأقل', fr: "Conseil d'administration : président, trésorier et au moins une femme" },
    { key: 'capital', done: !!(org.capitalSocial && org.partsValeur), link: '/settings',
      ar: 'رأس المال وقيمة الحصة الاجتماعية', fr: 'Capital social et valeur de la part' },
    { key: 'ag', done: !!(lastAg && lastAg.date >= yearAgo), link: '/meetings',
      ar: 'عقد جمع عام خلال 12 شهراً الأخيرة للمصادقة على القانون الأساسي الجديد', fr: 'AG tenue dans les 12 derniers mois pour adopter les nouveaux statuts' },
    { key: 'registration', done: !!(org.tribunalRegNumber || org.registreCommerce), link: '/settings',
      ar: 'التسجيل في السجل المحلي للتعاونيات (المحكمة)', fr: 'Immatriculation au registre local des coopératives (tribunal)' },
    { key: 'identifiers', done: !!(org.identifiantFiscal && org.ice), link: '/settings',
      ar: 'المعرف الجبائي (IF) والمعرف الموحد (ICE)', fr: 'Identifiant fiscal (IF) et ICE' },
    { key: 'adapted', done: !!org.law11212Date, link: '/settings',
      ar: 'إدخال تاريخ الملاءمة مع القانون 112.12 في بطاقة OPA', fr: "Saisir la date d'adaptation à la loi 112.12 (Fiche OPA)" },
  ];
}

const getLawAdaptation = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    if (!isCoopOrg(org)) return res.json({ applies: false });
    const steps = await computeLawSteps(org);
    const pending = await prisma.adminAlert.findFirst({
      where: { type: 'LAW_ADAPTATION_HELP', organizationId: org.id, isRead: false }, select: { createdAt: true },
    });
    res.json({ applies: true, adapted: !!org.law11212Date, steps, assistanceRequestedAt: pending?.createdAt || null });
  } catch (err) { serverError(res, err); }
};

const requestAssistance = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const already = await prisma.adminAlert.findFirst({ where: { type: 'LAW_ADAPTATION_HELP', organizationId: org.id, isRead: false } });
    if (already) return res.json({ ok: true, already: true });
    const steps = await computeLawSteps(org);
    const admin = await prisma.user.findFirst({ where: { organizationId: org.id, role: 'ADMIN' }, select: { name: true, email: true } });
    const missing = steps.filter((s) => !s.done).map((s) => s.ar);
    await prisma.adminAlert.create({
      data: {
        type: 'LAW_ADAPTATION_HELP', organizationId: org.id,
        title: `Law 112.12 assistance requested: ${org.name}`,
        titleAr: `طلب مواكبة للملاءمة مع القانون 112.12: ${org.name}`,
        data: { orgName: org.name, kind: 'COOP', email: org.email, phone: org.phone, city: org.city,
          adminName: admin?.name || null, adminEmail: admin?.email || null, note: req.body?.note || null, missing },
      },
    });
    try {
      const to = process.env.SUPER_ADMIN_EMAIL;
      if (to) {
        const { sendEmail } = require('../../utils/mailer');
        await sendEmail(to, `🤝 Assistance loi 112.12 : ${org.name}`, `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h3>طلب مواكبة للملاءمة مع القانون 112.12: ${org.name}</h3>
            <p>البريد: ${admin?.email || org.email}<br/>الهاتف: ${org.phone || '—'}</p>
            <p>الخطوات الناقصة:</p><ul>${missing.map((m) => `<li>${m}</li>`).join('')}</ul>
          </div>`);
      }
    } catch (_) { /* email is best-effort */ }
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

module.exports = { getLawAdaptation, requestAssistance, computeLawSteps };
