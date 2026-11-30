// The 12 Moroccan regions in French and Arabic, to store both spellings.
const REGIONS = [
  ['Tanger-Tétouan-Al Hoceïma', 'طنجة-تطوان-الحسيمة'], ['Oriental', 'الشرق'], ['Fès-Meknès', 'فاس-مكناس'],
  ['Rabat-Salé-Kénitra', 'الرباط-سلا-القنيطرة'], ['Béni Mellal-Khénifra', 'بني ملال-خنيفرة'], ['Casablanca-Settat', 'الدار البيضاء-سطات'],
  ['Marrakech-Safi', 'مراكش-آسفي'], ['Drâa-Tafilalet', 'درعة-تافيلالت'], ['Souss-Massa', 'سوس-ماسة'],
  ['Guelmim-Oued Noun', 'كلميم-واد نون'], ['Laâyoune-Sakia El Hamra', 'العيون-الساقية الحمراء'], ['Dakhla-Oued Ed-Dahab', 'الداخلة-وادي الذهب'],
];
const { nameKey } = require('./duplicates');
const hasArabic = (s) => /[؀-ۿ]/.test(String(s || ''));

// Returns { fr, ar } for a region typed in either language (or the raw value if unknown)
function regionPair(value) {
  if (!value) return { fr: null, ar: null };
  const k = nameKey(value);
  const hit = REGIONS.find(([fr, ar]) => nameKey(fr) === k || nameKey(ar) === k);
  if (hit) return { fr: hit[0], ar: hit[1] };
  return hasArabic(value) ? { fr: null, ar: value } : { fr: value, ar: null };
}

module.exports = { REGIONS, regionPair, hasArabic };
