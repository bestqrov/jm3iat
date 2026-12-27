const { arabicPdfText } = require('../utils/arabicPdfText');

describe('arabicPdfText', () => {
  it('keeps numbers readable next to Arabic', () => {
    expect(arabicPdfText('100.000 درهم')).toMatch(/ 100\.000$/);
    expect(arabicPdfText('سنة2027')).toContain('7202'); // drawn right to left with its word
  });
  it('keeps French text and plain numbers unchanged', () => {
    expect(arabicPdfText('Pressoir moderne')).toBe('Pressoir moderne');
    expect(arabicPdfText('0% (0/7)')).toBe('0% (0/7)');
    expect(arabicPdfText('100.000,00 MAD')).toBe('100.000,00 MAD');
    expect(arabicPdfText('تعاونية Coop Atlas')).toMatch(/^Coop Atlas /);
    expect(arabicPdfText(null)).toBe('');
  });
});
