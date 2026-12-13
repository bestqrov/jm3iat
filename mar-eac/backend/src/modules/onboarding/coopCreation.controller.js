const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
const { BOARD_ROLES } = require('../../utils/boardRoles');
// Founding a cooperative from scratch (law 112.12, art. 7, 8, 11) with the ODCO model statuts.
// State lives in organization.coopCreation: { active, manual: {stepKey: ISO date}, statuts: {...} }.
const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const { generateStatuts } = require('../../utils/coopStatutsPdf');
const { boardWomenStatus } = require('../../utils/womenQuota');
const { focusLink, addMemberLink, editMemberLink, boardLink } = require('../../utils/setupLinks');

const MANUAL = ['name', 'bank', 'authority', 'registers']; // steps the cooperative confirms itself
const STATUTS_KEYS = ['foundingCity', 'foundingDate', 'nameFr', 'seat', 'purposes', 'capital', 'partValue', 'paidAmount',
  'minParts', 'maxCapital', 'admission', 'services', 'liability', 'commitments', 'sanctions', 'boardSize', 'proxyCases'];
const LIST_KEYS = ['purposes', 'admission', 'services', 'commitments', 'sanctions', 'proxyCases'];

const loadState = (org) => ({ active: false, manual: {}, statuts: {}, ...(org.coopCreation || {}) });

async function computeCreationSteps(org) {
  const st = loadState(org);
  const s = st.statuts;
  const [members, board, women] = await Promise.all([
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true }, select: { id: true, role: true, name: true, cin: true, address: true } }),
    prisma.member.findMany({ where: { organizationId: org.id, isActive: true, role: { in: BOARD_ROLES } }, select: { id: true, role: true, cin: true, gender: true } }),
    boardWomenStatus(org.id),
  ]);
  const founders = members.filter((m) => m.name && m.cin && m.address).length;
  const capital = Number(s.capital) || 0, part = Number(s.partValue) || 0, paid = Number(s.paidAmount) || 0;
  const roles = new Set(board.map((b) => b.role));
  const missingStatuts = { foundingCity: !s.foundingCity, seat: !s.seat, minParts: !s.minParts, boardSize: !s.boardSize,
    liability: !s.liability, purposes: !s.purposes?.length };
  const statutsReady = !Object.values(missingStatuts).some(Boolean);
  const incomplete = members.find((x) => !x.name || !x.cin || !x.address);
  const foundersLink = incomplete
    ? editMemberLink(incomplete, [!incomplete.name && 'memberName', !incomplete.cin && 'memberCin', !incomplete.address && 'memberAddress'].filter(Boolean))
    : addMemberLink();
  const m = (k) => !!st.manual[k];
  return [
    { key: 'founders', article: '14 · 5', auto: true, done: founders >= 5 && founders === members.length, link: foundersLink,
      ar: `المؤسسون: 5 أشخاص على الأقل، لكل واحد الاسم الكامل والعنوان ورقم البطاقة الوطنية (${founders}/${Math.max(5, members.length)})`,
      fr: `Fondateurs : au moins 5 personnes avec nom, adresse et CIN (${founders}/${Math.max(5, members.length)})`,
      docs: ['نسخ البطاقات الوطنية لجميع المؤسسين'], docsFr: ['Copies des CIN de tous les fondateurs'] },
    { key: 'name', article: '7', auto: false, done: m('name'),
      ar: 'المصادقة على تسمية التعاونية من طرف مكتب تنمية التعاون (ODCO) — داخل أجل يومين من تقديم الطلب',
      fr: "Certificat négatif : approbation du nom par l'ODCO (délai de 2 jours)",
      docs: ['طلب التسمية (3 اقتراحات)', 'شهادة المصادقة على التسمية'], docsFr: ['Demande de dénomination (3 propositions)', 'Certificat négatif (approbation du nom)'] },
    { key: 'board', article: '50 · 56', auto: true,
      done: roles.has('PRESIDENT') && roles.has('VICE_PRESIDENT') && roles.has('SECRETARY') && roles.has('TREASURER') && board.length >= 3 && board.length <= 12 && board.length % 3 === 0 && board.every((b) => b.cin) && women.ok,
      link: boardLink(board, ['PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER'], women.ok),
      ar: `مجلس الإدارة: 3 أو 6 أو 9 أو 12 عضواً، منهم رئيس ونائب الرئيس وكاتب وأمين المال، بالبطاقة الوطنية لكل واحد، وامرأة على الأقل (الحالي: ${board.length})`,
      fr: `Conseil : 3, 6, 9 ou 12 membres dont président, vice-président, secrétaire et trésorier, CIN de chacun, au moins une femme (actuel : ${board.length})` },
    { key: 'statuts', article: '5', auto: true, done: statutsReady, link: focusLink('/coop-creation', missingStatuts),
      ar: 'تعبئة النظام الأساسي (نموذج ODCO): المقر، الغرض، شروط الانخراط، الالتزامات… ثم تحميله وتوقيعه من طرف جميع المؤسسين',
      fr: 'Remplir les statuts (modèle ODCO) puis les faire signer par tous les fondateurs' },
    { key: 'capital', article: '26', auto: true, done: capital >= 1000 && part >= 100 && paid >= capital / 4,
      link: focusLink('/coop-creation', { capital: capital < 1000, partValue: part < 100, paidAmount: !paid || paid < capital / 4 }),
      ar: `رأس المال: 1000 درهم على الأقل، الحصة 100 درهم على الأقل، وتحرير الربع على الأقل عند الاكتتاب (${paid}/${Math.ceil(capital / 4) || 250} درهم)`,
      fr: `Capital ≥ 1000 MAD, part ≥ 100 MAD, au moins un quart libéré à la souscription (${paid}/${Math.ceil(capital / 4) || 250} MAD)` },
    { key: 'bank', article: '8', auto: false, done: m('bank'),
      ar: 'إيداع الأموال المحررة في حساب بنكي مجمد باسم "التعاونية في طور التأسيس" داخل 5 أيام، وأخذ شهادة التجميد',
      fr: 'Dépôt des fonds libérés sur un compte bloqué « coopérative en cours de constitution » sous 5 jours + attestation de blocage',
      docs: ['شهادة البنك التي تثبت تجميد الأموال'], docsFr: ['Attestation bancaire de blocage des fonds'] },
    { key: 'authority', article: '7', auto: false, done: m('authority'),
      ar: 'إيداع نسخة من الوثائق لدى السلطة الإدارية المحلية لمقر التعاونية وأخذ الوصل في الحال',
      fr: "Dépôt d'une copie du dossier auprès de l'autorité locale du siège et retrait du récépissé",
      docs: ['وصل السلطة المحلية'], docsFr: ['Récépissé de l\'autorité locale'] },
    { key: 'registration', article: '9 · 11', auto: true, done: !!(org.tribunalRegNumber || org.registreCommerce), link: '/settings?focus=tribunalRegNumber',
      ar: 'طلب التسجيل في السجل المحلي للتعاونيات لدى كتابة الضبط بالمحكمة الابتدائية (3 نسخ) — ثم إدخال رقم التسجيل في بطاقة OPA',
      fr: "Demande d'immatriculation au registre local des coopératives (greffe du TPI, 3 exemplaires), puis saisir le numéro dans la Fiche OPA",
      docs: ['استمارة طلب التسجيل', 'النظام الأساسي موقع ومصادق عليه', 'قائمة الأعضاء: عدد الحصص المكتتبة ورأس المال المكتتب والمبلغ المحرر لكل عضو',
        'نسخ البطاقات الوطنية للأعضاء ولأعضاء أجهزة الإدارة', 'شهادة البنك', 'وصل السلطة المحلية', 'شهادة المصادقة على التسمية'],
      docsFr: ["Formulaire de demande d'immatriculation", 'Statuts signés et légalisés',
        'Liste des membres : parts souscrites, capital souscrit et montant libéré par membre',
        'Copies des CIN des membres et des membres des organes de gestion', 'Attestation bancaire', "Récépissé de l'autorité locale", 'Certificat négatif'] },
    { key: 'identifiers', article: '—', auto: true, done: !!(org.identifiantFiscal && org.ice), link: focusLink('/settings', { ice: !org.ice, identifiantFiscal: !org.identifiantFiscal }),
      ar: 'بعد التسجيل: المعرف الجبائي (IF) والمعرف الموحد (ICE)', fr: 'Après immatriculation : identifiant fiscal (IF) et ICE' },
    { key: 'registers', article: '17 · 45 · 59', auto: false, done: m('registers'),
      ar: 'ترقيم وتوقيع سجل الأعضاء وسجل محاضر الجموع العامة وسجل محاضر مجلس الإدارة من طرف كتابة الضبط',
      fr: 'Cotation et paraphe par le greffe du registre des membres et des registres des PV (AG et conseil)' },
  ];
}

const getCreation = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const state = loadState(org);
    const steps = await computeCreationSteps(org);
    const pending = await prisma.adminAlert.findFirst({ where: { type: 'COOP_CREATION_HELP', organizationId: org.id, isRead: false }, select: { createdAt: true } });
    res.json({ ...state, steps, assistanceRequestedAt: pending?.createdAt || null,
      defaults: { nameAr: org.nameAr || '', nameFr: org.name, seat: org.addressAr || org.address || '' } });
  } catch (err) { serverError(res, err); }
};

const saveCreation = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const state = loadState(org);
    const { active, manual, statuts } = req.body || {};
    if (typeof active === 'boolean') state.active = active;
    if (manual && typeof manual === 'object') {
      // keep the original confirmation date; only a new confirmation gets today's date
      for (const k of MANUAL) if (k in manual) state.manual[k] = manual[k] ? (state.manual[k] || new Date().toISOString()) : null;
    }
    if (statuts && typeof statuts === 'object') {
      if (statuts.foundingDate && isNaN(new Date(statuts.foundingDate))) {
        return res.status(400).json({ message: 'Invalid founding date', messageAr: 'تاريخ التأسيس غير صالح' });
      }
      for (const k of STATUTS_KEYS) {
        if (!(k in statuts)) continue;
        const v = statuts[k];
        state.statuts[k] = LIST_KEYS.includes(k)
          ? (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
          : (v === null ? null : String(v).slice(0, 500));
      }
    }
    const steps = await computeCreationSteps({ ...org, coopCreation: state });
    const data = { coopCreation: state };
    // A cooperative founded under law 112.12 is compliant from the start
    if (steps.every((s) => s.done)) {
      state.active = false;
      state.completedAt = new Date().toISOString();
      if (!org.law11212Date) data.law11212Date = new Date();
      if (!org.foundingDate && state.statuts.foundingDate && !isNaN(new Date(state.statuts.foundingDate))) data.foundingDate = new Date(state.statuts.foundingDate);
    }
    await prisma.organization.update({ where: { id: org.id }, data });
    res.json({ ...state, steps });
  } catch (err) { serverError(res, err); }
};

const downloadStatuts = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const st = loadState(org).statuts;
    const members = await prisma.member.findMany({
      where: { organizationId: org.id, isActive: true }, orderBy: { joinDate: 'asc' },
      select: { name: true, cin: true, address: true, role: true },
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="statuts-cooperative.pdf"');
    generateStatuts(res, org, st, members, members.filter((m) => BOARD_ROLES.includes(m.role)));
  } catch (err) { serverError(res, err); }
};

const requestCreationAssistance = async (req, res) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.organization.id } });
    const already = await prisma.adminAlert.findFirst({ where: { type: 'COOP_CREATION_HELP', organizationId: org.id, isRead: false } });
    if (already) return res.json({ ok: true, already: true });
    const steps = await computeCreationSteps(org);
    const admin = await prisma.user.findFirst({ where: { organizationId: org.id, role: 'ADMIN' }, select: { name: true, email: true } });
    const missing = steps.filter((s) => !s.done).map((s) => s.ar);
    await prisma.adminAlert.create({
      data: {
        type: 'COOP_CREATION_HELP', organizationId: org.id,
        title: `Cooperative founding assistance requested: ${org.name}`,
        titleAr: `طلب مواكبة لتأسيس تعاونية: ${org.name}`,
        data: { orgName: org.name, kind: 'COOP', email: org.email, phone: org.phone, city: org.city,
          adminName: admin?.name || null, adminEmail: admin?.email || null, missing },
      },
    });
    try {
      const to = process.env.SUPER_ADMIN_EMAIL;
      if (to) {
        const { sendEmail } = require('../../utils/mailer');
        await sendEmail(to, `🌱 Assistance création coopérative : ${org.name}`, `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h3>طلب مواكبة لتأسيس تعاونية: ${esc(org.name)}</h3>
            <p>البريد: ${esc(admin?.email || org.email)}<br/>الهاتف: ${esc(org.phone || "—")}</p>
            <p>المراحل المتبقية:</p><ul>${missing.map((x) => `<li>${x}</li>`).join('')}</ul>
          </div>`);
      }
    } catch (_) { /* email is best-effort */ }
    const { notifyPlatformWhatsApp, helpRequestText } = require('../../utils/platformWhatsApp');
    notifyPlatformWhatsApp(helpRequestText('طلب مواكبة لتأسيس تعاونية', org, admin, missing)).catch(() => {});
    res.json({ ok: true });
  } catch (err) { serverError(res, err); }
};

module.exports = { getCreation, saveCreation, downloadStatuts, requestCreationAssistance, computeCreationSteps };
