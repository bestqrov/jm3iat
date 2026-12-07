const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');
const fs = require('fs');
const path = require('path');

const getAll = async (req, res) => {
  try {
    const { type, meetingId, projectId } = req.query;
    const where = { organizationId: req.organization.id };

    if (type) where.type = type;
    if (meetingId) where.meetingId = meetingId;
    if (projectId) where.projectId = projectId;

    const docs = await prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    res.json(docs);
  } catch (err) {
    serverError(res, err);
  }
};

const getById = async (req, res) => {
  try {
    const doc = await prisma.document.findFirst({
      where: { id: req.params.id, organizationId: req.organization.id },
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    res.json(doc);
  } catch (err) {
    serverError(res, err);
  }
};

const upload = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const { title, type, meetingId, projectId, documentDate } = req.body;
    const orgId = req.organization.id;
    if (meetingId && !(await prisma.meeting.findFirst({ where: { id: meetingId, organizationId: orgId } })))
      return res.status(400).json({ message: 'Invalid meeting', messageAr: 'الاجتماع غير موجود' });
    if (projectId && !(await prisma.project.findFirst({ where: { id: projectId, organizationId: orgId } })))
      return res.status(400).json({ message: 'Invalid project', messageAr: 'المشروع غير موجود' });

    const doc = await prisma.document.create({
      data: {
        organizationId: req.organization.id,
        title: title || req.file.originalname,
        type: type || 'OTHER',
        url: `/uploads/${req.file.filename}`,
        filename: req.file.originalname,
        size: req.file.size,
        documentDate: documentDate ? new Date(documentDate) : null,
        meetingId: meetingId || null,
        projectId: projectId || null,
      },
    });

    res.status(201).json(doc);
  } catch (err) {
    serverError(res, err);
  }
};

const remove = async (req, res) => {
  try {
    const doc = await prisma.document.findFirst({
      where: { id: req.params.id, organizationId: req.organization.id },
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    // Delete physical file
    const uploadDir = process.env.UPLOAD_DIR || './uploads';
    const filename = doc.url.split('/uploads/')[1];
    if (filename) {
      const filePath = path.join(uploadDir, filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    await prisma.document.delete({ where: { id: req.params.id } });
    res.json({ message: 'Document deleted' });
  } catch (err) {
    serverError(res, err);
  }
};

const download = async (req, res) => {
  try {
    const doc = await prisma.document.findFirst({
      where: { id: req.params.id, organizationId: req.organization.id },
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    const uploadDir = process.env.UPLOAD_DIR || './uploads';
    const filename = doc.url.split('/uploads/')[1];
    const filePath = path.join(uploadDir, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File not found on disk' });
    }

    res.download(filePath, doc.filename || filename);
  } catch (err) {
    serverError(res, err);
  }
};

module.exports = { getAll, getById, upload, remove, download };
