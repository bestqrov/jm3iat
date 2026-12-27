// How long goods have been stored, derived from the stock movements.
// Withdrawals take the oldest deposit first (FIFO).

const DAY = 86400000;
const EPS = 1e-9;
const dayOf = (d) => Math.floor(new Date(d).getTime() / DAY);

// Warn during the last quarter of the period, and never earlier than `max` days ahead.
const warningDays = (period, max) => Math.min(max, Math.ceil(period / 4));

function remainingLots(movements) {
  const sorted = [...movements].sort((x, y) =>
    (new Date(x.date) - new Date(y.date)) || (new Date(x.createdAt) - new Date(y.createdAt)));
  let lots = [];
  let missing = 0; // taken out before it was recorded as deposited
  const take = (q) => {
    for (const lot of lots) {
      const used = Math.min(lot.quantity, q);
      lot.quantity -= used;
      q -= used;
    }
    lots = lots.filter((l) => l.quantity > EPS);
    return q > EPS ? q : 0;
  };
  for (const m of sorted) {
    if (m.type === 'IN') {
      const quantity = m.quantity - missing;
      missing = Math.max(0, -quantity);
      if (quantity > EPS) lots.push({ date: m.date, quantity, expiryDate: m.expiryDate || null });
    } else if (m.type === 'OUT') {
      missing += take(m.quantity);
    } else { // ADJUST: inventory count
      const diff = m.quantity - lots.reduce((s, l) => s + l.quantity, 0);
      missing = 0;
      if (diff < 0) take(-diff);
      else if (diff > EPS) lots.push({ date: m.date, quantity: diff, expiryDate: null });
    }
  }
  return lots;
}

function storageInfo(product, movements, now = new Date()) {
  const today = dayOf(now);
  const latest = (type) => movements.filter((m) => m.type === type)
    .reduce((max, m) => (!max || new Date(m.date) > new Date(max) ? m.date : max), null);

  const alerts = {};
  // `days` is the worst case: fewest days left (negative once passed)
  const alert = (type, days, quantity) => {
    const a = alerts[type] || (alerts[type] = { type, days, quantity: 0 });
    a.days = Math.min(a.days, days);
    a.quantity += quantity;
  };

  const lots = remainingLots(movements).map((lot) => {
    const deposited = dayOf(lot.date);
    const expiryDate = lot.expiryDate
      || (product.shelfLifeDays ? new Date(new Date(lot.date).getTime() + product.shelfLifeDays * DAY) : null);
    const daysStored = Math.max(0, today - deposited);
    if (expiryDate) {
      const left = dayOf(expiryDate) - today;
      if (left < 0) alert('EXPIRED', left, lot.quantity);
      else if (left <= warningDays(dayOf(expiryDate) - deposited, 30)) alert('EXPIRING', left, lot.quantity);
    }
    if (product.maxStorageDays) {
      const left = product.maxStorageDays - daysStored;
      if (left < 0) alert('STORAGE_EXCEEDED', left, lot.quantity);
      else if (left <= warningDays(product.maxStorageDays, 7)) alert('STORAGE_ENDING', left, lot.quantity);
    }
    return { date: lot.date, quantity: lot.quantity, expiryDate, daysStored };
  });

  return {
    lastDepositAt: latest('IN'),
    lastWithdrawalAt: latest('OUT'),
    daysStored: lots.length ? Math.max(...lots.map((l) => l.daysStored)) : null,
    nextExpiryAt: lots.reduce((min, l) => (l.expiryDate && (!min || new Date(l.expiryDate) < new Date(min)) ? l.expiryDate : min), null),
    lots,
    alerts: ['EXPIRED', 'STORAGE_EXCEEDED', 'EXPIRING', 'STORAGE_ENDING'].map((t) => alerts[t]).filter(Boolean),
  };
}

// Adds the storage information to each product.
function withStorage(products, movements, now) {
  const byProduct = {};
  for (const m of movements) (byProduct[m.productId] || (byProduct[m.productId] = [])).push(m);
  return products.map((p) => ({ ...p, ...storageInfo(p, byProduct[p.id] || [], now) }));
}

module.exports = { storageInfo, withStorage };
