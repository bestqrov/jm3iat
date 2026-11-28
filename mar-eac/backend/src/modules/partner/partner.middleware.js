const { verifyToken } = require('../../config/jwt');
const prisma = require('../../config/database');

// Partner tokens are separate from user tokens: { partnerId, kind: 'partner' }
const partnerAuth = async (req, res, next) => {
  try {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) return res.status(401).json({ message: 'No token provided' });
    const decoded = verifyToken(h.slice(7));
    if (decoded.kind !== 'partner' || !decoded.partnerId) return res.status(401).json({ message: 'Invalid token' });
    const partner = await prisma.promoSeller.findUnique({ where: { id: decoded.partnerId } });
    if (!partner || !partner.isActive) return res.status(401).json({ message: 'Account inactive', messageAr: 'الحساب غير مفعّل' });
    req.partner = partner;
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid token' });
  }
};

module.exports = { partnerAuth };
