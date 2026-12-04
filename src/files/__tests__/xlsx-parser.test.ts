import { strToU8, zipSync } from 'fflate';
import { darkTheme } from '../../theme';
import {
  buildXlsxSheetRender,
  colIndexToLetters,
  colLettersToIndex,
  excelSerialToIsoDate,
  parseXlsxBuffer,
  renderXlsxSheetToHtml,
} from '../xlsx-parser';

describe('Excel (.xlsx / .ods) parser and HTML renderer', () => {
  it('converts column letters and Excel date serials accurately', () => {
    expect(colLettersToIndex('A')).toBe(0);
    expect(colLettersToIndex('D')).toBe(3);
    expect(colLettersToIndex('AA')).toBe(26);
    expect(colIndexToLetters(0)).toBe('A');
    expect(colIndexToLetters(3)).toBe('D');
    expect(colIndexToLetters(26)).toBe('AA');
    expect(excelSerialToIsoDate(45292)).toBe('2024-01-01');
  });

  it('parses shared strings, rich text, sparse columns, dates, booleans, and merged cells', () => {
    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Grades" sheetId="1" r:id="rId1"/>
    <sheet name="Summary" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

    const workbookRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`;

    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>Student</t></si>
  <si><r><t>Final </t></r><r><t>Score</t></r></si>
  <si><t>&lt;script&gt;alert(1)&lt;/script&gt;</t></si>
</sst>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="yyyy-mm-dd"/>
  </numFmts>
  <cellXfs count="3">
    <xf numFmtId="0"/>
    <xf numFmtId="14"/>
    <xf numFmtId="164"/>
  </cellXfs>
</styleSheet>`;

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="inlineStr"><is><t>Date</t></is></c>
      <c r="D1" t="b"><v>1</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>0</v></c>
      <c r="B2"><v>97.5</v></c>
      <c r="C2" s="1"><v>45292</v></c>
      <c r="D2" s="2"><v>45293</v></c>
    </row>
    <row r="3">
      <c r="A3" t="s"><v>2</v></c>
    </row>
    <row r="5">
      <c r="D5" t="str"><v>Passed</v></c>
    </row>
  </sheetData>
  <mergeCells count="1">
    <mergeCell ref="A1:A2"/>
  </mergeCells>
</worksheet>`;

    const sheet2Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>OK</t></is></c></row>
  </sheetData>
</worksheet>`;

    const zip = zipSync({
      'xl/workbook.xml': strToU8(workbookXml),
      'xl/_rels/workbook.xml.rels': strToU8(workbookRels),
      'xl/sharedStrings.xml': strToU8(sharedStringsXml),
      'xl/styles.xml': strToU8(stylesXml),
      'xl/worksheets/sheet1.xml': strToU8(sheet1Xml),
      'xl/worksheets/sheet2.xml': strToU8(sheet2Xml),
    });

    const wb = parseXlsxBuffer(zip, 'Grades.xlsx', '.xlsx');
    expect(wb.sheets).toHaveLength(2);
    expect(wb.sheets[0].name).toBe('Grades');
    expect(wb.sheets[1].name).toBe('Summary');

    const grades = wb.sheets[0];
    expect(grades.rowCount).toBe(5);
    expect(grades.colCount).toBe(4);
    expect(grades.rows[0]).toEqual(['Student', 'Final Score', 'Date', 'TRUE']);
    expect(grades.rows[1]).toEqual([
      'Student',
      '97.5',
      '2024-01-01',
      '2024-01-02',
    ]);
    expect(grades.rows[2]).toEqual(['<script>alert(1)</script>', '', '', '']);
    expect(grades.rows[4]).toEqual(['', '', '', 'Passed']);
    expect(grades.merges).toEqual([{ startRow: 0, startCol: 0, endRow: 1, endCol: 0 }]);

    const html = renderXlsxSheetToHtml(grades, darkTheme);
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('rowspan="2"');
    expect(html).toContain('class="num"');

    const filteredHtml = renderXlsxSheetToHtml(grades, darkTheme, {
      filterQuery: 'passed',
    });
    expect(filteredHtml).toContain('Passed');
    expect(filteredHtml).not.toContain('97.5');
    expect(filteredHtml).toContain('1 matching rows of 5');
  });

  it('parses OpenDocument .ods spreadsheets', () => {
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:body>
    <office:spreadsheet>
      <table:table table:name="Budget">
        <table:table-row>
          <table:table-cell><text:p>Item</text:p></table:table-cell>
          <table:table-cell office:value-type="float" office:value="42"><text:p>42</text:p></table:table-cell>
        </table:table-row>
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document-content>`;

    const zip = zipSync({ 'content.xml': strToU8(contentXml) });
    const wb = parseXlsxBuffer(zip, 'Budget.ods', '.ods');
    expect(wb.sheets).toHaveLength(1);
    expect(wb.sheets[0].name).toBe('Budget');
    expect(wb.sheets[0].rows).toEqual([['Item', '42']]);
  });

  it('throws descriptive errors for legacy .xls, encrypted, and corrupt files', () => {
    expect(() =>
      parseXlsxBuffer(new Uint8Array([1, 2, 3]), 'old.xls', '.xls'),
    ).toThrow(/Legacy \.xls/i);

    const encryptedZip = zipSync({ EncryptedPackage: strToU8('locked') });
    expect(() =>
      parseXlsxBuffer(encryptedZip, 'locked.xlsx', '.xlsx'),
    ).toThrow(/Password-protected|encrypted/i);

    // PKZIP local file header with general-purpose bit 0 (encrypted) set
    const pkzipEncrypted = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x01, 0x00]);
    expect(() =>
      parseXlsxBuffer(pkzipEncrypted, 'pkzip-locked.xlsx', '.xlsx'),
    ).toThrow(/Password-protected or encrypted Excel/i);

    // OLE2 binary container header
    const ole2Bytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() =>
      parseXlsxBuffer(ole2Bytes, 'ole2.xlsx', '.xlsx'),
    ).toThrow(/Password-protected or legacy binary Excel/i);

    const encryptedOds = zipSync({
      'META-INF/manifest.xml': strToU8(
        '<manifest:manifest><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>',
      ),
      'content.xml': strToU8('<office:document-content/>'),
    });
    expect(() =>
      parseXlsxBuffer(encryptedOds, 'locked.ods', '.ods'),
    ).toThrow(/Password-protected or encrypted ODS/i);

    expect(() =>
      parseXlsxBuffer(new Uint8Array([0x50, 0x4b, 0x00, 0x00]), 'bad.xlsx', '.xlsx'),
    ).toThrow(/corrupt|unsupported/i);
  });

  it('bounds sparse cells and merges at XFD1048576 without OOM and tracks truncation flags', () => {
    expect(colLettersToIndex('XFD')).toBe(16383);

    const styledOnlyXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Header</t></is></c></row>
    <row r="1048576"><c r="XFD1048576" s="1"/></row>
  </sheetData>
</worksheet>`;
    const styledOnlyZip = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Styled" sheetId="1"/></sheets></workbook>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(styledOnlyXml),
    });
    const styledSheet = parseXlsxBuffer(styledOnlyZip, 'Styled.xlsx', '.xlsx').sheets[0];
    expect(styledSheet.rowCount).toBe(1);
    expect(styledSheet.colCount).toBe(1);
    expect(styledSheet.truncatedRows).toBeUndefined();
    expect(styledSheet.truncatedCols).toBeUndefined();

    const sparseXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Start</t></is></c>
      <c r="XFD1" t="inlineStr"><is><t>FarRight</t></is></c>
    </row>
    <row r="1048576">
      <c r="XFD1048576" t="inlineStr"><is><t>Corner</t></is></c>
    </row>
  </sheetData>
  <mergeCells count="2">
    <mergeCell ref="A1:XFD1048576"/>
    <mergeCell ref="XFD1048570:XFD1048576"/>
  </mergeCells>
</worksheet>`;
    const sparseZip = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Sparse" sheetId="1"/></sheets></workbook>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(sparseXml),
    });
    const sparseSheet = parseXlsxBuffer(sparseZip, 'Sparse.xlsx', '.xlsx').sheets[0];
    expect(sparseSheet.truncatedRows).toBe(true);
    expect(sparseSheet.truncatedCols).toBe(true);
    expect(sparseSheet.rowCount).toBeLessThanOrEqual(5000);
    expect(sparseSheet.colCount).toBeLessThanOrEqual(256);
    expect(sparseSheet.rows[0][0]).toBe('Start');
    expect(sparseSheet.merges).toEqual([
      { startRow: 0, startCol: 0, endRow: 4999, endCol: 255 },
    ]);

    const rendered = buildXlsxSheetRender(sparseSheet, darkTheme);
    expect(rendered.html).toContain('Preview capped at 5000 rows × 256 cols');
  });

  it('preserves leading-zero, hex, and scientific strings verbatim and ignores empty shared-string cells', () => {
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>FIRST_SHARED</t></si>
  <si><t>00123</t></si>
  <si><t>0x10</t></si>
  <si><t>1e5</t></si>
  <si><t>   </t></si>
  <si><r><t>  </t></r><r><t>\t</t></r></si>
</sst>`;

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"/>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c>
      <c r="E1" t="s"><v>4</v></c>
      <c r="F1" t="s"><v>5</v></c>
    </row>
    <row r="2">
      <c r="A2" t="str"><v>00123</v></c>
      <c r="B2" t="str"><v>0x10</v></c>
      <c r="C2" t="str"><v>1e5</v></c>
      <c r="D2" t="inlineStr"><is><t>00123</t></is></c>
      <c r="E2" t="inlineStr"><is><t>0x10</t></is></c>
      <c r="F2" t="inlineStr"><is><t>1e5</t></is></c>
    </row>
  </sheetData>
</worksheet>`;

    const zip = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Verbatim" sheetId="1"/></sheets></workbook>',
      ),
      'xl/sharedStrings.xml': strToU8(sharedStringsXml),
      'xl/worksheets/sheet1.xml': strToU8(sheet1Xml),
    });

    const sheet = parseXlsxBuffer(zip, 'Verbatim.xlsx', '.xlsx').sheets[0];
    expect(sheet.rows[0]).toEqual(['', '00123', '0x10', '1e5', '', '']);
    expect(sheet.rows[0][0]).not.toBe('FIRST_SHARED');
    expect(sheet.rows[1]).toEqual(['00123', '0x10', '1e5', '00123', '0x10', '1e5']);
  });

  it('handles date1904 epoch shift, [h]:mm durations without 1900 dates, and fractional times', () => {
    expect(excelSerialToIsoDate(0, true)).toBe('1904-01-01');
    expect(excelSerialToIsoDate(43830, true)).toBe('2024-01-01');
    expect(excelSerialToIsoDate(59, false)).toBe('1900-02-28');
    expect(excelSerialToIsoDate(61, false)).toBe('1900-03-01');

    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <workbookPr date1904="1"/>
  <sheets>
    <sheet name="Times" sheetId="1"/>
  </sheets>
</workbook>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="[h]:mm"/>
  </numFmts>
  <cellXfs count="5">
    <xf numFmtId="0"/>
    <xf numFmtId="14"/>
    <xf numFmtId="164"/>
    <xf numFmtId="20"/>
    <xf numFmtId="22"/>
  </cellXfs>
</styleSheet>`;

    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" s="1"><v>0</v></c>
      <c r="B1" s="1"><v>43830</v></c>
      <c r="C1" s="2"><v>1.5</v></c>
      <c r="D1" s="3"><v>0.5</v></c>
      <c r="E1" s="4"><v>43830.5</v></c>
    </row>
  </sheetData>
</worksheet>`;

    const zip = zipSync({
      'xl/workbook.xml': strToU8(workbookXml),
      'xl/styles.xml': strToU8(stylesXml),
      'xl/worksheets/sheet1.xml': strToU8(sheetXml),
    });

    const sheet = parseXlsxBuffer(zip, 'Times.xlsx', '.xlsx').sheets[0];
    expect(sheet.rows[0]).toEqual([
      '1904-01-01',
      '2024-01-01',
      '36:00',
      '12:00',
      '2024-01-01 12:00',
    ]);
    expect(sheet.rows[0][2]).not.toContain('1900-');
  });

  it('preserves column alignment for ODS middle-row number-columns-repeated > 20', () => {
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:body>
    <office:spreadsheet>
      <table:table table:name="Wide">
        <table:table-row>
          <table:table-cell><text:p>A1</text:p></table:table-cell>
          <table:table-cell table:number-columns-repeated="25"/>
          <table:table-cell><text:p>AA1</text:p></table:table-cell>
          <table:table-cell table:number-columns-repeated="1000"/>
        </table:table-row>
      </table:table>
    </office:spreadsheet>
  </office:body>
</office:document-content>`;

    const zip = zipSync({ 'content.xml': strToU8(contentXml) });
    const sheet = parseXlsxBuffer(zip, 'Wide.ods', '.ods').sheets[0];
    expect(sheet.colCount).toBe(27);
    expect(sheet.rows[0][0]).toBe('A1');
    expect(sheet.rows[0][25]).toBe('');
    expect(sheet.rows[0][26]).toBe('AA1');
  });

  it('rejects ZIP bombs exceeding per-entry (15 MB) and total (50 MB) uncompressed caps', () => {
    const oversizedEntry = new Uint8Array(15 * 1024 * 1024 + 64);
    oversizedEntry.fill(0x20);
    const singleBombZip = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="S1" sheetId="1"/></sheets></workbook>',
      ),
      'xl/worksheets/sheet1.xml': oversizedEntry,
    });
    expect(() =>
      parseXlsxBuffer(singleBombZip, 'bomb1.xlsx', '.xlsx'),
    ).toThrow(/15 MB/i);

    const chunk13Mb = new Uint8Array(13 * 1024 * 1024);
    chunk13Mb.fill(0x20);
    const totalBombZip = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="S1" sheetId="1"/></sheets></workbook>',
      ),
      'xl/worksheets/sheet1.xml': chunk13Mb,
      'xl/worksheets/sheet2.xml': chunk13Mb,
      'xl/worksheets/sheet3.xml': chunk13Mb,
      'xl/worksheets/sheet4.xml': chunk13Mb,
    });
    expect(() =>
      parseXlsxBuffer(totalBombZip, 'bomb-total.xlsx', '.xlsx'),
    ).toThrow(/50 MB/i);
  });

  it('renders distinct empty messages for empty sheets vs unmatched search filters', () => {
    const emptySheetRes = buildXlsxSheetRender(
      { name: 'Blank', rows: [], merges: [], rowCount: 0, colCount: 0 },
      darkTheme,
    );
    expect(emptySheetRes.matchingRows).toBe(0);
    expect(emptySheetRes.totalRows).toBe(0);
    expect(emptySheetRes.html).toContain('Empty sheet.');

    const unmatchedRes = buildXlsxSheetRender(
      { name: 'Data', rows: [['Alpha', '1']], merges: [], rowCount: 1, colCount: 2 },
      darkTheme,
      { filterQuery: 'does-not-exist' },
    );
    expect(unmatchedRes.matchingRows).toBe(0);
    expect(unmatchedRes.totalRows).toBe(1);
    expect(unmatchedRes.html).toContain('No matching cells found.');
  });
});
