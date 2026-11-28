const prisma = require('../config/database');

// Deletes a meeting and everything that hangs off it (relations are NoAction
// on MongoDB, so they would otherwise be left orphaned). Documents are kept
// and simply unlinked from the meeting.
async function deleteMeetingCascade(meetingId) {
  const sessions = await prisma.votingSession.findMany({ where: { meetingId }, select: { id: true } });
  const sessionIds = sessions.map((s) => s.id);
  if (sessionIds.length) {
    await prisma.vote.deleteMany({ where: { votingSessionId: { in: sessionIds } } });
    await prisma.votingSession.deleteMany({ where: { id: { in: sessionIds } } });
  }
  await prisma.meetingAttendance.deleteMany({ where: { meetingId } });
  await prisma.decision.deleteMany({ where: { meetingId } });
  await prisma.document.updateMany({ where: { meetingId }, data: { meetingId: null } });
  await prisma.meeting.delete({ where: { id: meetingId } });
}

module.exports = { deleteMeetingCascade };
