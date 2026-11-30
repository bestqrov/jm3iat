/**
 * Accounts (users) that are not attached to any existing organization.
 * Super admins are never included.
 *
 *   node scripts/orphan-accounts.js            → dry run: lists them
 *   node scripts/orphan-accounts.js --apply    → deletes them
 *   node scripts/orphan-accounts.js --apply --only=a@x.ma,b@x.ma  → deletes only those orphans
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? new Set(onlyArg.slice(7).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)) : null;

(async () => {
  const [users, orgs] = await Promise.all([
    prisma.user.findMany({ where: { role: { not: 'SUPER_ADMIN' } }, select: { id: true, email: true, name: true, role: true, organizationId: true, createdAt: true } }),
    prisma.organization.findMany({ select: { id: true } }),
  ]);
  const orgIds = new Set(orgs.map((o) => o.id));
  const orphans = users.filter((u) => (!u.organizationId || !orgIds.has(u.organizationId)) && (!ONLY || ONLY.has(u.email.toLowerCase())));

  console.log(`\n${users.length} accounts, ${orgs.length} organizations, ${orphans.length} orphan account(s):\n`);
  for (const u of orphans) {
    console.log(`  ${u.id}  ${u.createdAt.toISOString().slice(0, 10)}  ${u.role.padEnd(12)} ${u.email}  (${u.organizationId ? 'org deleted' : 'no org'})`);
  }
  if (APPLY && orphans.length) {
    const r = await prisma.user.deleteMany({ where: { id: { in: orphans.map((u) => u.id) } } });
    console.log(`\nDeleted ${r.count} orphan account(s).`);
  } else if (!APPLY) {
    console.log('\nDry run — nothing deleted. Re-run with --apply to delete.');
  }
  await prisma.$disconnect();
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
