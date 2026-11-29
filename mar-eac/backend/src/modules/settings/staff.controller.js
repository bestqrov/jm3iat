const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const bcrypt = require('bcryptjs');
const { generateToken } = require('../../config/jwt');

const ALLOWED_STAFF_ROLES = ['PRESIDENT', 'TREASURER', 'SECRETARY'];

// ── List all staff accounts for this org (excludes ADMIN self) ────────────────
const getStaff = async (req, res) => {
  try {
    const staff = await prisma.user.findMany({
      where: {
        organizationId: req.organization.id,
        role: { in: ALLOWED_STAFF_ROLES },
      },
      select: { id: true, name: true, email: true, whatsapp: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json(staff);
  } catch (err) {
    serverError(res, err);
  }
};

// ── Create a staff account ────────────────────────────────────────────────────
const createStaff = async (req, res) => {
  try {
    const { name, email, password, role, whatsapp } = req.body;
    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: 'name, email, password, role required' });
    }
    if (!ALLOWED_STAFF_ROLES.includes(role)) {
      return res.status(400).json({ message: `role must be one of: ${ALLOWED_STAFF_ROLES.join(', ')}` });
    }

    // Only one account per role per org
    const existing = await prisma.user.findFirst({
      where: { organizationId: req.organization.id, role },
    });
    if (existing) {
      return res.status(409).json({ message: `Un compte ${role} existe déjà pour cette organisation` });
    }

    const emailExists = await prisma.user.findFirst({ where: { email: { equals: String(email).trim(), mode: 'insensitive' } }, select: { id: true } });
    if (emailExists) return res.status(409).json({ code: 'DUPLICATE', field: 'email', message: 'Email déjà utilisé', messageAr: 'هذا البريد الإلكتروني مستعمل في حساب آخر.' });

    const hashed = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        organizationId: req.organization.id,
        name, email,
        password: hashed,
        role,
        isActive: true,
        ...(whatsapp ? { whatsapp } : {}),
      },
      select: { id: true, name: true, email: true, whatsapp: true, role: true, isActive: true, createdAt: true },
    });

    res.status(201).json(user);
  } catch (err) {
    console.error('[staff/create]', err);
    serverError(res, err);
  }
};

// ── Update staff (name, email, password, isActive) ───────────────────────────
const updateStaff = async (req, res) => {
  try {
    const { name, email, password, isActive, whatsapp } = req.body;
    const data = {};
    if (name)     data.name = name;
    if (email)    data.email = email;
    if (password) data.password = await bcrypt.hash(password, 10);
    if (isActive !== undefined) data.isActive = isActive;
    if (whatsapp !== undefined) data.whatsapp = whatsapp;

    const result = await prisma.user.updateMany({
      where: { id: req.params.id, organizationId: req.organization.id, role: { in: ALLOWED_STAFF_ROLES } },
      data,
    });
    if (!result.count) return res.status(404).json({ message: 'Staff not found' });

    const updated = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, email: true, whatsapp: true, role: true, isActive: true, createdAt: true },
    });
    res.json(updated);
  } catch (err) {
    serverError(res, err);
  }
};

// ── Delete staff account ──────────────────────────────────────────────────────
const deleteStaff = async (req, res) => {
  try {
    const result = await prisma.user.deleteMany({
      where: { id: req.params.id, organizationId: req.organization.id, role: { in: ALLOWED_STAFF_ROLES } },
    });
    if (!result.count) return res.status(404).json({ message: 'Staff not found' });
    res.json({ success: true });
  } catch (err) {
    serverError(res, err);
  }
};

module.exports = { getStaff, createStaff, updateStaff, deleteStaff };
