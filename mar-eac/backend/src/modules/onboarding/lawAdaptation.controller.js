const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
const { BOARD_ROLES } = require('../../utils/boardRoles');
// Adaptation of cooperatives to law 112.12: a checklist computed from real data,
// plus a request for assistance that alerts the platform team.
const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const { boardWomenStatus } = require('../../utils/womenQuota');
const { focusLink, addMemberLink, editMemberLink, boardLink } = require('../../utils/setupLinks');

const isCoopOrg = (org) => org.conversionStatus === 'CONVERTED' || org.signupAs === 'COOPERATIVE';
const MIN_MEMBERS = 5; // law 112.12: at least five founding members

// Each step cites the article of law 112.12 it comes from.
const MIN_CAPITAL = 1000;  // art. 26
const MIN_PART = 100;      // art. 26
const GA_TYPES = ['GA', 'GA_ANNUAL', 'GA_CONSTITUTIVE', 'GA_EXTRAORDINARY'];

async function computeLawSteps(org) {
  const yearAgo = new Date(Date.now() - 365 * 86400000);
  const [board, members, lastAg, caCount, women] = await Promise.all([
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true, role: { in: BOARD_ROLES } }, select: { id: true, role: true, cin: true, gender: true } }),
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true }, select: { id: true, role: true, cin: true, gender: true } }),
    prisma.meeting.findFirst({ where: { organizationId: org.id, meetingType: { in: GA_TYPES }, status: { not: 'CANCELLED' }, date: { lte: new Date() } }, orderBy: { date: 'desc' }, select: { date: true } }),
    prisma.meeting.count({ where: { organizationId: org.id, meetingType: 'CA', status: { not: 'CANCELLED' }, date: { gte: yearAgo, lte: new Date() } } }),
    boardWomenStatus(org.id),
  ]);
  const has = (r) => board.some((m) => m.role === r);
  const complete = members.filter((m) => m.cin && m.gender).length;
  const boardOk = board.length >= 3 && board.length <= 12 && board.length % 3 === 0;
  const needsBoard = members.length > 50; // art. 47: more than 50 members => board of directors mandatory
  const incomplete = members.find((m) => !m.cin || !m.gender);
  const membersLink = incomplete
    ? editMemberLink(incomplete, [!incomplete.cin && 'memberCin', !incomplete.gender && 'memberGender'].filter(Boolean))
    : addMemberLink();
  return [
    { key: 'members', article: '14 · 17', done: members.length >= MIN_MEMBERS && complete === members.length, link: membersLink,
      ar: `${MIN_MEMBERS} أعضاء على الأقل، مع رقم البطاقة الوطنية والجنس لكل عضو في سجل الأعضاء (${complete}/${members.length})`,
      fr: `Au moins ${MIN_MEMBERS} membres, CIN et genre renseignés au registre des membres (${complete}/${members.length})` },
    { key: 'board', article: '47 · 50 · 56', done: has('PRESIDENT') && (!needsBoard || boardOk) && board.every((m) => m.cin) && women.ok, link: boardLink(board, ['PRESIDENT'], women.ok),
      ar: `أجهزة التسيير: رئيس، وبطاقة وطنية لكل عضو، وامرأة على الأقل${needsBoard ? '، ومجلس إدارة من 3 إلى 12 عضواً (عدد قابل للقسمة على 3) لأن عدد الأعضاء يفوق 50' : ''} (الحالي: ${board.length})`,
      fr: `Organes de gestion : président, CIN de chaque membre, au moins une femme${needsBoard ? ', et un conseil de 3 à 12 membres (multiple de 3) car plus de 50 membres' : ''} (actuel : ${board.length})` },
    { key: 'capital', article: '26', done: (org.capitalSocial || 0) >= MIN_CAPITAL && (org.partsValeur || 0) >= MIN_PART,
      link: focusLink('/settings', { capitalSocial: (org.capitalSocial || 0) < MIN_CAPITAL, partsValeur: (org.partsValeur || 0) < MIN_PART }),
      ar: `رأس المال لا يقل عن ${MIN_CAPITAL} درهم، وقيمة الحصة لا تقل عن ${MIN_PART} درهم`,
      fr: `Capital d'au moins ${MIN_CAPITAL} MAD et part sociale d'au moins ${MIN_PART} MAD` },
    { key: 'ag', article: '41 · 108', done: !!(lastAg && lastAg.date >= yearAgo), link: '/meetings?add=1&type=GA_ANNUAL&focus=meetingTitle',
      ar: 'جمع عام خلال 12 شهراً الأخيرة (مرة في السنة على الأقل)، يصادق على النظام الأساسي الملائم',
      fr: 'AG tenue dans les 12 derniers mois (au moins une fois par an), adoptant les statuts mis en conformité' },
    { key: 'ca', article: '57', done: caCount >= 2, link: '/coop/board?add=1&focus=boardDate',
      ar: `اجتماعان على الأقل لمجلس الإدارة خلال السنة (${caCount}/2)`,
      fr: `Au moins deux réunions du conseil d'administration par an (${caCount}/2)` },
    { key: 'registration', article: '9 · 11 · 108', done: !!(org.tribunalRegNumber || org.registreCommerce), link: '/settings?focus=tribunalRegNumber',
      ar: 'التسجيل في السجل المحلي للتعاونيات لدى كتابة الضبط بالمحكمة الابتدائية، داخل 30 يوماً بعد الجمع العام',
      fr: "Immatriculation au registre local des coopératives (greffe du tribunal de première instance), dans les 30 jours suivant l'AG" },
    { key: 'identifiers', article: '—', done: !!(org.identifiantFiscal && org.ice), link: focusLink('/settings', { ice: !org.ice, identifiantFiscal: !org.identifiantFiscal }),
      ar: 'المعرف الجبائي (IF) والمعرف الموحد (ICE)', fr: 'Identifiant fiscal (IF) et ICE' },
    { key: 'adapted', article: '108', done: !!org.law11212Date, link: '/settings?focus=law11212Date',
      ar: 'إدخال تاريخ الملاءمة مع القانون 112.12 في بطاقة OPA', fr: "Saisir la date d'adaptation à la loi 112.12 (Fiche OPA)" },
  ];
}

const getLawAdaptation = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    if (!isCoopOrg(org) || org.coopCreation?.active) return res.json({ applies: false, founding: !!org.coopCreation?.active });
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
            <h3>طلب مواكبة للملاءمة مع القانون 112.12: ${esc(org.name)}</h3>
            <p>البريد: ${esc(admin?.email || org.email)}<br/>الهاتف: ${esc(org.phone || "—")}</p>
            <p>الخطوات الناقصة:</p><ul>${missing.map((m) => `<li>${m}</li>`).join('')}</ul>
          </div>`);
      }
    } catch (_) { /* email is best-effort */ }
    const { notifyPlatformWhatsApp, helpRequestText } = require('../../utils/platformWhatsApp');
    notifyPlatformWhatsApp(helpRequestText('طلب مواكبة للملاءمة مع القانون 112.12', org, admin, missing)).catch(() => {});
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

module.exports = { getLawAdaptation, requestAssistance, computeLawSteps };
