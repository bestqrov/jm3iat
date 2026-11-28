const prisma = require('../../config/database');
const { serverError } = require('../../utils/httpError');

const orgId = (req) => req.organization.id;

const getEvents = async (req, res) => {
  try {
    const { from, to } = req.query;
    const id = orgId(req);
    const dateFilter = {};
    if (from) dateFilter.gte = new Date(from);
    if (to) dateFilter.lte = new Date(to);

    const [meetings, reminders, transportAttendances] = await Promise.all([
      prisma.meeting.findMany({
        where: { organizationId: id, ...(from || to ? { date: dateFilter } : {}) },
        select: { id: true, title: true, date: true, location: true, status: true },
      }),
      prisma.reminder.findMany({
        where: { organizationId: id, ...(from || to ? { scheduledFor: dateFilter } : {}) },
        select: { id: true, title: true, scheduledFor: true, isRead: true, type: true },
      }),
      prisma.transportAttendance.findMany({
        where: { organizationId: id, ...(from || to ? { date: dateFilter } : {}) },
        select: { id: true, date: true, studentId: true, status: true },
        take: 100,
      }),
    ]);

    const events = [
      ...meetings.map(m => ({
        id: m.id, type: 'meeting', title: m.title,
        date: m.date, color: '#4f46e5', link: '/meetings',
        meta: { location: m.location, status: m.status },
      })),
      ...reminders.map(r => ({
        id: r.id, type: 'reminder', title: r.title,
        date: r.scheduledFor, color: '#f59e0b', link: '/reminders',
        meta: { type: r.type, isRead: r.isRead },
      })),
    ];

    res.json({ events, counts: { meetings: meetings.length, reminders: reminders.length } });
  } catch (err) {
    serverError(res, err);
  }
};

module.exports = { getEvents };
