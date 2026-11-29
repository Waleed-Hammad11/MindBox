import { detectTextDirection, resolveEditorDirection } from '../direction';

describe('Text direction detection (FR-16)', () => {
  it('detects Arabic, English, and mixed strings from first strong letter', () => {
    expect(detectTextDirection('مرحبا بالعالم')).toBe('rtl');
    expect(detectTextDirection('Hello world')).toBe('ltr');
    expect(detectTextDirection('123 - تجربة مع English')).toBe('rtl');
    expect(detectTextDirection('123 - English مع عربي')).toBe('ltr');
    expect(detectTextDirection('   12345 !!!')).toBe('ltr');
  });

  it('honors explicit rtl/ltr settings over auto detection', () => {
    expect(resolveEditorDirection('rtl', 'English text')).toBe('rtl');
    expect(resolveEditorDirection('ltr', 'نص عربي')).toBe('ltr');
    expect(resolveEditorDirection('auto', 'نص عربي')).toBe('rtl');
    expect(resolveEditorDirection('auto', 'English text')).toBe('ltr');
  });
});
