const { verifyToken } = require('../config/jwt');
const prisma = require('../config/database');

const auth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);
    if (decoded.kind === 'partner') return res.status(401).json({ message: 'Invalid token' }); // partner tokens never open the org app

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      include: {
        organization: {
          include: { subscription: true },
        },
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Invalid or inactive user' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid token' });
  }
};

module.exports = { auth };
