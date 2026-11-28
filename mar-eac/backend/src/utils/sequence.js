const prisma = require('../config/database');

/**
 * Next document number such as "FA-2026-007", unique per organization.
 * The counter resets each calendar year and is incremented atomically ($inc),
 * so concurrent creates never get the same number and deleted numbers are
 * never reused.
 *
 * @param {string} organizationId
 * @param {string} prefix        e.g. 'FA', 'DV', 'BL', 'VTE', 'PROD'
 * @param {object} existing      { model, field } used once to seed the counter
 *                               from numbers already issued this year
 */
async function nextNumber(organizationId, prefix, existing) {
  const year = new Date().getFullYear();
  const key = `${prefix}-${year}`;
  const where = { organizationId_key: { organizationId, key } };

  if (!(await prisma.counter.findUnique({ where }))) {
    let seed = 0;
    if (existing) {
      const rows = await prisma[existing.model].findMany({
        where: { organizationId, [existing.field]: { startsWith: `${key}-` } },
        select: { [existing.field]: true },
      });
      for (const r of rows) {
        const n = parseInt(String(r[existing.field]).split('-').pop(), 10);
        if (n > seed) seed = n;
      }
    }
    try {
      await prisma.counter.create({ data: { organizationId, key, seq: seed } });
    } catch (e) {
      if (e.code !== 'P2002') throw e; // created concurrently — fine
    }
  }

  const { seq } = await prisma.counter.update({ where, data: { seq: { increment: 1 } } });
  return `${key}-${String(seq).padStart(3, '0')}`;
}

module.exports = { nextNumber };
