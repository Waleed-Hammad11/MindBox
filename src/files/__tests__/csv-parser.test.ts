import { parseDelimitedText, renderCsvToHtml } from '../csv-parser';
import { darkTheme } from '../../theme';

describe('CSV / TSV parser and table renderer', () => {
  it('parses quoted cells and escaped quotes properly', () => {
    const rows = parseDelimitedText(
      'Name,Score,Note\n"Alice, A.",98,"Said ""great"""\nBob,85,OK\n',
      ',',
    );
    expect(rows).toEqual([
      ['Name', 'Score', 'Note'],
      ['Alice, A.', '98', 'Said "great"'],
      ['Bob', '85', 'OK'],
    ]);
  });

  it('escapes HTML and enforces strict offline CSP', () => {
    const html = renderCsvToHtml(
      '<script>bad</script>',
      'A\tB\n<img src=x>\t12',
      '\t',
      darkTheme,
    );
    expect(html).toContain('default-src \'none\'');
    expect(html).not.toContain('<script>bad');
    expect(html).toContain('&lt;img src=x&gt;');
  });
});
