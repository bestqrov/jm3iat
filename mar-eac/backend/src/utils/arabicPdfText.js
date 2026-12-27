const arabicReshaper = require('arabic-reshaper');

// PDFKit lays text out word by word: a word containing Arabic is drawn right to left
// (digits and brackets included), any other word left to right, and words follow each
// other from left to right. This prepares a string so that the result reads correctly.
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR    = /[0-9A-Za-z\u00C0-\u024F]/;
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };

const reverse = (s) => [...s].reverse().join('');

const arabicWord = (word) => word
  .replace(/[()[\]{}<>]/g, (c) => MIRROR[c])
  .replace(/[0-9A-Za-z\u00C0-\u024F]+(?:[.,:/-][0-9A-Za-z\u00C0-\u024F]+)*%?/g, reverse);

const arabicPdfText = (text) => {
  if (text === null || text === undefined || text === '') return '';
  // Reshape Arabic words only: the reshaper turns the '.' of 100.000 into an Arabic comma
  const words = String(text).split(/\s+/).filter(Boolean)
    .map((w) => (ARABIC.test(w) ? arabicReshaper.convertArabic(w) : w));
  if (!words.some((w) => ARABIC.test(w))) return words.join(' '); // plain French or a number

  // Keep consecutive French words / numbers in their own order ("Coop Atlas", "10 000,00 MAD")
  const groups = [];
  const kind = (w) => (ARABIC.test(w) ? 'ar' : LTR.test(w) ? 'ltr' : 'neutral');
  for (let i = 0; i < words.length; i++) {
    if (kind(words[i]) !== 'ltr') { groups.push([words[i]]); continue; }
    let end = i;
    for (let j = i + 1; j < words.length && kind(words[j]) !== 'ar'; j++) if (kind(words[j]) === 'ltr') end = j;
    groups.push(words.slice(i, end + 1));
    i = end;
  }
  // The space after an Arabic word is drawn on its left, so a second one separates it from the next word
  return groups.reverse()
    .map((g) => (ARABIC.test(g[0]) ? `${arabicWord(g[0])} ` : g.join(' ')))
    .join(' ').trimEnd();
};

module.exports = { arabicPdfText };
