/**
 * Aligns the packs in the database with the public landing-page pricing
 * (src/config/defaultPacks.js): 50 / 100 / 100 / 100 / 100 / 250 MAD per month.
 *
 *   node scripts/sync-packs.js           → dry run: prints what would change
 *   node scripts/sync-packs.js --apply   → writes the changes
 *
 * For each pack type the first existing pack is updated in place (its id is
 * kept); any other pack of that type, or of a type that is not sold anymore
 * (e.g. PRODUCTIVE_WATER), is deactivated — never deleted.
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const DEFAULT_PACKS = require('../src/config/defaultPacks');

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

(async () => {
  const existing = await prisma.pack.findMany({ orderBy: [{ price: 'asc' }, { createdAt: 'asc' }] });
  const used = new Set();
  const ops = [];

  for (const target of DEFAULT_PACKS) {
    const free = (p) => p.assocType === target.assocType && !used.has(p.id);
    const match = existing.find((p) => free(p) && p.billingCycle === (target.billingCycle || 'MONTHLY')) || existing.find(free);
    if (match) {
      used.add(match.id);
      ops.push({ kind: 'UPDATE', id: match.id, from: `${match.name} — ${match.price} MAD`, to: `${target.name} — ${target.price} MAD`, data: target });
    } else {
      ops.push({ kind: 'CREATE', from: '—', to: `${target.name} — ${target.price} MAD`, data: target });
    }
  }
  for (const p of existing) {
    if (!used.has(p.id) && p.isActive) {
      ops.push({ kind: 'DEACTIVATE', id: p.id, from: `${p.name} — ${p.price} MAD`, to: 'inactive' });
    }
  }

  console.log(APPLY ? '\nApplying changes:\n' : '\nDry run (nothing written). Re-run with --apply to write:\n');
  for (const op of ops) console.log(`  ${op.kind.padEnd(10)} ${op.from}  →  ${op.to}`);

  if (APPLY) {
    for (const op of ops) {
      if (op.kind === 'UPDATE') await prisma.pack.update({ where: { id: op.id }, data: { ...op.data, isActive: true } });
      if (op.kind === 'CREATE') await prisma.pack.create({ data: op.data });
      if (op.kind === 'DEACTIVATE') await prisma.pack.update({ where: { id: op.id }, data: { isActive: false } });
    }
    console.log(`\nDone: ${ops.length} change(s).`);
  }
  await prisma.$disconnect();
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
