// Helpers to detect "the same thing typed slightly differently".

// Name comparison key: case, accents, Arabic letter variants, tatweel,
// spaces and punctuation are ignored ("Coopérative  Azro" == "cooperative azro").
function nameKey(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')            // Latin accents
    .replace(/[ً-ٰٟـ]/g, '') // Arabic harakat + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

// Moroccan phone comparison key: digits only, +212 / 00212 → 0
function phoneKey(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('00212')) d = '0' + d.slice(5);
  else if (d.startsWith('212') && d.length === 12) d = '0' + d.slice(3);
  return d.length >= 8 ? d : '';
}

// Email comparison key: trimmed, lower case
const emailKey = (s) => String(s || '').trim().toLowerCase();

/**
 * Returns which field of `candidate` ({ name, phone, email }) is already used by
 * another row of `rows` (rows with id === excludeId are ignored), or null.
 */
function findDuplicate(rows, candidate, excludeId) {
  for (const r of rows) {
    if (excludeId && r.id === excludeId) continue;
    if (candidate.email && emailKey(r.email) && emailKey(r.email) === emailKey(candidate.email)) return 'email';
    if (phoneKey(candidate.phone) && phoneKey(r.phone) === phoneKey(candidate.phone)) return 'phone';
    if (candidate.name && nameKey(r.name) && nameKey(r.name) === nameKey(candidate.name)) return 'name';
  }
  return null;
}

const DUP_MSG = {
  email: ['This email is already used', 'هذا البريد الإلكتروني مستعمل مسبقاً.'],
  phone: ['This phone number is already used', 'رقم الهاتف هذا مستعمل مسبقاً.'],
  name:  ['This name already exists', 'هذا الاسم موجود مسبقاً.'],
};
const duplicateResponse = (res, field) => res.status(409).json({ code: 'DUPLICATE', field, message: DUP_MSG[field][0], messageAr: DUP_MSG[field][1] });

const conflict = (res, message, messageAr, field) =>
  res.status(409).json({ code: 'DUPLICATE', field, message, messageAr });

module.exports = { nameKey, phoneKey, emailKey, findDuplicate, duplicateResponse, conflict };
