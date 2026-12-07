const { BOARD_ROLES } = require('./boardRoles');
// Legal quota: the bureau (board) must include at least one woman.
const prisma = require('../config/database');

const boardWomenStatus = async (organizationId) => {
  const board = await prisma.member.findMany({
    where: { organizationId, isActive: true, role: { in: BOARD_ROLES } },
    select: { gender: true },
  });
  const women = board.filter((m) => m.gender === 'F').length;
  return { boardCount: board.length, women, ok: women >= 1 };
};

const QUOTA_ERROR = {
  code: 'WOMEN_QUOTA',
  message: 'The board must include at least one woman before a meeting can be created.',
  messageAr: 'يجب أن يضم المكتب امرأة واحدة على الأقل قبل إنشاء أي اجتماع. حدّد جنس أعضاء المكتب أو أضف عضوة.',
};

module.exports = { boardWomenStatus, QUOTA_ERROR };
