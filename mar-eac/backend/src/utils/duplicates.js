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

const conflict = (res, message, messageAr, field) =>
  res.status(409).json({ code: 'DUPLICATE', field, message, messageAr });

module.exports = { nameKey, phoneKey, conflict };
