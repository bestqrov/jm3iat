/**
 * Lists existing organizations whose name looks like a cooperative but which are
 * not activated and not marked, so they can be shown in the super admin's
 * "Cooperatives — pending activation" list. It never activates anything.
 *
 *   node scripts/mark-coop-signups.js                 → dry run: prints the candidates
 *   node scripts/mark-coop-signups.js --apply         → marks all candidates (signupAs = COOPERATIVE)
 *   node scripts/mark-coop-signups.js --apply --skip=<id>,<id>   → marks all except those ids
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const skipArg = process.argv.find((a) => a.startsWith('--skip='));
const SKIP = new Set(skipArg ? skipArg.slice(7).split(',').filter(Boolean) : []);
const LOOKS_COOP = /تعاوني|coop/i;

(async () => {
  const orgs = await prisma.organization.findMany({
    select: { id: true, name: true, nameAr: true, email: true, conversionStatus: true, signupAs: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const candidates = orgs.filter((o) =>
    o.conversionStatus !== 'CONVERTED' && o.signupAs !== 'COOPERATIVE' && LOOKS_COOP.test(`${o.name} ${o.nameAr || ''}`));

  console.log(`\n${candidates.length} candidate(s):\n`);
  for (const o of candidates) {
    console.log(`${SKIP.has(o.id) ? 'SKIP ' : '     '}${o.id}  ${o.createdAt.toISOString().slice(0, 10)}  ${o.name}  <${o.email}>`);
  }
  if (APPLY) {
    const ids = candidates.filter((o) => !SKIP.has(o.id)).map((o) => o.id);
    const r = await prisma.organization.updateMany({ where: { id: { in: ids } }, data: { signupAs: 'COOPERATIVE' } });
    console.log(`\nMarked ${r.count} organization(s) as registered cooperatives (not activated).`);
  } else {
    console.log('\nDry run — nothing written. Re-run with --apply (and --skip=ids to exclude some).');
  }
  await prisma.$disconnect();
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
