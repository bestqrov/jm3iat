// Maps errors to HTTP responses without leaking internals.
// Data problems coming from Prisma become 4xx with a readable message instead of 500.
function serverError(res, err) {
  if (res.headersSent) return;
  const code = err && err.code;
  const name = err && err.constructor && err.constructor.name;
  if (code === 'P2002') return res.status(409).json({ message: 'Already exists', messageAr: 'هذا العنصر موجود مسبقاً' });
  if (code === 'P2025') return res.status(404).json({ message: 'Not found', messageAr: 'العنصر غير موجود' });
  if (code === 'P2023' || code === 'P2003' || code === 'P2014' || name === 'PrismaClientValidationError') {
    return res.status(400).json({ message: 'Invalid or missing data', messageAr: 'بيانات ناقصة أو غير صالحة' });
  }
  console.error('[server error]', err);
  return res.status(500).json({ message: 'Server error', messageAr: 'خطأ في الخادم، حاول مرة أخرى' });
}

module.exports = { serverError };
