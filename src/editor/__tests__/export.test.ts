import { sanitizeFilename } from '../export';

describe('Markdown export helpers', () => {
  it('sanitizes filenames while preserving Arabic and English characters', () => {
    expect(sanitizeFilename('  My: Note/Title?  ')).toBe('My_ Note_Title_');
    expect(sanitizeFilename('مقدمة في هياكل البيانات')).toBe('مقدمة في هياكل البيانات');
    expect(sanitizeFilename('   ')).toBe('untitled');
  });
});
