// Links of the "complete" buttons. They name the missing fields so that the app
// takes the user straight to them (frontend: hooks/useFocusField.ts).

// missing: { fieldName: isMissing }
const focusLink = (path, missing) => {
  const names = Object.keys(missing).filter((k) => missing[k]);
  return names.length ? `${path}?focus=${names.join(',')}` : path;
};

const addMemberLink = () => '/members?add=1&focus=memberName';
const addBoardLink = (role) => `/administratifs?add=1${role ? `&role=${role}` : ''}&focus=memberName`;

// missing: names of the member form fields to fill. Board and staff are edited on their own page.
const editMemberLink = (member, missing) =>
  `${member.role === 'MEMBER' ? '/members' : '/administratifs'}?edit=${member.id}&focus=${missing.join(',')}`;

// First thing to fix on the board: a missing role, then a CIN, then the women quota, then its size
const boardLink = (board, requiredRoles, womenOk) => {
  const role = requiredRoles.find((r) => !board.some((m) => m.role === r));
  if (role) return addBoardLink(role);
  const noCin = board.find((m) => !m.cin);
  if (noCin) return editMemberLink(noCin, ['memberCin']);
  const noGender = !womenOk && board.find((m) => !m.gender);
  if (noGender) return editMemberLink(noGender, ['memberGender']);
  return addBoardLink('ADVISOR');
};

module.exports = { focusLink, addMemberLink, addBoardLink, editMemberLink, boardLink };
