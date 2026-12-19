// État des OPA: one Excel workbook with the ministry's OPA sheet and the
// cooperatives/GIE needs sheet, built from organization + member data.
const ExcelJS = require('exceljs');
const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');

const { BOARD_ROLES } = require('../../utils/boardRoles');
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '');
const yesNo = (b) => (b === true ? 'Oui' : b === false ? 'Non' : '');
const GENDER = { M: 'Homme', F: 'Femme' };
const LEGAL_FORM = {
  COOPERATIVE: 'Coopérative', ASSOCIATION: 'Association', GIE: 'GIE',
  UNION: 'Union de coopératives', FEDERATION: 'Fédération',
};

const OPA_COLUMNS = [
  ['nameFr', "Nom de l'OPA en Français"], ['nameAr', "Nom de l'OPA en arabe"],
  ['legalForm', "Forme juridique de l'OPA"], ['opaType', "Type de l'OPA"],
  ['activityType', "Type d'activité"], ['mainActivity', 'Activité principale'],
  ['email', "Adresse E-mail de l'OPA"], ['creationDate', 'Date de création'],
  ['law11212Date', "Date d'adaptation à la loi 112.12"], ['lastAgDate', 'Date de la dernière AG'],
  ['tribunalRegNumber', "N° d'enregistrement au tribunal"], ['identifiantFiscal', 'Identifiant fiscal'],
  ['regroupement', "Regroupement de l'OPA"],
  ['groupementType', "Forme juridique du groupement d'appartenance"], ['groupementName', "Nom du groupement d'appartenance"],
  ['province', 'Province'], ['cercle', 'Cercle'], ['communeRurale', 'Commune Rurale'], ['douar', 'Douar'],
  ['coordX', 'Coordonnée X'], ['coordY', 'Coordonnée Y'],
  ['presName', 'Nom du Président'], ['presGender', 'Genre du Président'],
  ['presBirthYear', 'Année de naissance du Président'], ['presCin', 'CIN du Président'],
  ['presProfession', 'Profession du Président'], ['presElectionYear', "Année d'élection"],
  ['presEmail', 'Adresse E-mail de Président'],
  ['nbMorale', 'Nombre de personne morale adhérentes'], ['nbPhysique', 'Nombre de personne physique adhérentes'],
  ['nbMen', "Nombre d'adhérents Homme"], ['nbWomen', "Nombre d'adhérents Femme"],
  ['nbYoung', "Nombre d'adhérents jeune (<40 ans)"], ['nbCnss', "Nombre d'adhérents affiliés à la CNSS"],
  ['nbBoard', "Nombre de membres du conseil d'administration"],
  ['nbBoardWomen', 'Nombre des femmes au niveau du CA'], ['nbBoardYoung', 'Nombre des jeunes au niveau du CA'],
];

const NEEDS_COLUMNS = [
  ['cercle', 'CR'], ['communeRurale', 'Commune Rurale'], ['address', 'Adresse'],
  ['nameFr', 'Nom de la Coopérative/GIE'], ['creationDate', 'Date de création'],
  ['mainActivity', "Domaine d'activité"], ['nbMembers', 'Nombre des Adhérents'],
  ['womenRate', 'Taux de femmes adhérentes'], ['onssa', 'Agrément ONSSA'],
  ['equipmentBenefited', "L'OP a déjà bénéficié du matériels/aménagement"],
  ['equipmentAidOrigin', "Origine de l'aide matériel/aménagement"],
  ['equipmentNeeds', 'Besoin en matériels et aménagement des locaux'],
  ['otherNeeds', 'Autre besoin'],
];

const buildRow = (org, members, lastAg, adminEmail) => {
  const year = new Date().getFullYear();
  const active = members.filter((m) => m.isActive);
  const isYoung = (m) => m.birthYear && year - m.birthYear < 40;
  const board = active.filter((m) => BOARD_ROLES.includes(m.role) && !m.isLegalEntity);
  const pres = active.find((m) => m.role === 'PRESIDENT');
  const physical = active.filter((m) => !m.isLegalEntity);
  const women = physical.filter((m) => m.gender === 'F').length;
  return {
    nameFr: org.name, nameAr: org.nameAr || '',
    legalForm: LEGAL_FORM[org.legalForm] || org.legalForm || (org.conversionStatus === 'CONVERTED' || org.signupAs === 'COOPERATIVE' ? 'Coopérative' : 'Association'),
    opaType: org.opaType || (org.coopType === 'OTHER' && org.coopTypeOther) || org.coopType || '', activityType: org.activityType || '',
    mainActivity: [org.mainActivity || org.activities, org.secondaryActivity].filter(Boolean).join(' / '), email: org.email,
    creationDate: fmtDate(org.foundingDate), law11212Date: fmtDate(org.law11212Date),
    lastAgDate: fmtDate(lastAg), tribunalRegNumber: org.tribunalRegNumber || org.registreCommerce || '',
    identifiantFiscal: org.identifiantFiscal || '',
    regroupement: org.groupementName ? 'Oui' : '',
    groupementType: org.groupementType || '', groupementName: org.groupementName || '',
    province: org.province || org.region || '', cercle: org.cercle || '',
    communeRurale: org.communeRurale || org.city || '', douar: org.douar || '',
    coordX: org.coordX ?? '', coordY: org.coordY ?? '',
    presName: pres?.name || '', presGender: GENDER[pres?.gender] || '',
    presBirthYear: pres?.birthYear || '', presCin: pres?.cin || '',
    presProfession: pres?.profession || '', presElectionYear: pres?.electionYear || '',
    presEmail: pres?.email || adminEmail || '',
    nbMorale: active.filter((m) => m.isLegalEntity).length, nbPhysique: physical.length,
    nbMen: physical.filter((m) => m.gender === 'M').length, nbWomen: women,
    nbYoung: physical.filter(isYoung).length, nbCnss: active.filter((m) => m.cnssAffiliated).length,
    nbBoard: board.length, nbBoardWomen: board.filter((m) => m.gender === 'F').length,
    nbBoardYoung: board.filter(isYoung).length,
    address: org.address || '', nbMembers: active.length,
    womenRate: physical.length ? `${Math.round((women / physical.length) * 100)}%` : '',
    onssa: yesNo(org.onssaAgreement), equipmentBenefited: yesNo(org.equipmentBenefited),
    equipmentNeeds: org.equipmentNeeds || '',
    equipmentAidOrigin: org.equipmentAidOrigin || '', otherNeeds: org.otherNeeds || '',
  };
};

const addSheet = (wb, title, columns, rows) => {
  const ws = wb.addWorksheet(title);
  ws.columns = columns.map(([key, header]) => ({ key, header, width: Math.min(Math.max(header.length, 12), 30) }));
  const head = ws.getRow(1);
  head.height = 45;
  head.eachCell((c) => {
    c.font = { bold: true };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
    c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
  });
  rows.forEach((r) => ws.addRow(r));
  ws.eachRow((row) => row.eachCell({ includeEmpty: true }, (c) => {
    c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  }));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
};

// GET /superadmin/opa-state?kind=coop|assoc|all
const exportOpaState = async (req, res) => {
  try {
    const kind = req.query.kind || 'all';
    const isCoop = { OR: [{ conversionStatus: 'CONVERTED' }, { signupAs: 'COOPERATIVE' }] };
    const where = kind === 'coop' ? isCoop : kind === 'assoc' ? { NOT: isCoop } : {};
    const orgs = await prisma.organization.findMany({ where, orderBy: { name: 'asc' } });
    const ids = orgs.map((o) => o.id);
    const [members, meetings, admins] = await Promise.all([
      prisma.member.findMany({ where: { organizationId: { in: ids } } }),
      prisma.meeting.findMany({
        where: { organizationId: { in: ids }, meetingType: 'GA', date: { lte: new Date() } },
        select: { organizationId: true, date: true },
      }),
      prisma.user.findMany({ where: { organizationId: { in: ids }, role: 'ADMIN' }, select: { organizationId: true, email: true } }),
    ]);
    const byOrg = (list) => list.reduce((m, x) => ((m[x.organizationId] ||= []).push(x), m), {});
    const mem = byOrg(members);
    const lastAg = {};
    meetings.forEach((m) => { if (!lastAg[m.organizationId] || m.date > lastAg[m.organizationId]) lastAg[m.organizationId] = m.date; });
    const adminEmail = Object.fromEntries(admins.map((a) => [a.organizationId, a.email]));

    const rows = orgs.map((o) => buildRow(o, mem[o.id] || [], lastAg[o.id], adminEmail[o.id]));
    const wb = new ExcelJS.Workbook();
    addSheet(wb, 'Fiche OPA', OPA_COLUMNS, rows);
    addSheet(wb, 'Besoins Coop-GIE', NEEDS_COLUMNS, rows);

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="etat-opa-${kind}-${date}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    serverError(res, err);
  }
};

module.exports = { exportOpaState, buildRow };
