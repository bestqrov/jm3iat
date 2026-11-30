/**
 * Organizations without a PRESIDENT member get their registering admin as
 * president (name, email, organization phone) — same as new registrations.
 *
 *   node scripts/backfill-presidents.js           → dry run
 *   node scripts/backfill-presidents.js --apply   → creates the members
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

(async () => {
  const orgs = await prisma.organization.findMany({ select: { id: true, name: true, phone: true } });
  const todo = [];
  for (const o of orgs) {
    if (await prisma.member.count({ where: { organizationId: o.id, role: 'PRESIDENT' } })) continue;
    const admin = await prisma.user.findFirst({ where: { organizationId: o.id, role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { name: true, email: true } });
    if (admin) todo.push({ org: o, admin });
  }
  for (const t of todo) console.log(`  ${t.org.name}  →  president: ${t.admin.name} <${t.admin.email}>`);
  if (APPLY) {
    for (const t of todo) {
      await prisma.member.create({
        data: { organizationId: t.org.id, name: t.admin.name, email: t.admin.email, phone: t.org.phone || null, role: 'PRESIDENT', isActive: true, joinDate: new Date() },
      });
    }
    console.log(`\nCreated ${todo.length} president member(s).`);
  } else {
    console.log(`\n${todo.length} to create — dry run, re-run with --apply.`);
  }
  await prisma.$disconnect();
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
