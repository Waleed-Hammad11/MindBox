import { strToU8, zipSync } from 'fflate';
import { darkTheme } from '../../theme';
import { buildWordDocumentHtml, parseWordBuffer } from '../docx-parser';

describe('Word (.docx / .odt / .rtf / misnamed .doc) parser and HTML builder', () => {
  it('parses .docx headings/outline, styles inheritance, theme colors, RTL Arabic, numbering lists, tables with gridSpan/vMerge, PNG/EMF images, OMML math, hyperlinks, and footnotes', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const themeXml = `<?xml version="1.0" encoding="UTF-8"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <a:themeElements>
    <a:clrScheme name="Office">
      <a:dk1><a:srgbClr val="112233"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="334455"/></a:dk2>
      <a:lt2><a:srgbClr val="F0F4F8"/></a:lt2>
      <a:accent1><a:srgbClr val="2563EB"/></a:accent1>
    </a:clrScheme>
  </a:themeElements>
</a:theme>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:color w:themeColor="dk1"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:color w:themeColor="accent1"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="CustomSub">
    <w:name w:val="Custom Sub"/>
    <w:basedOn w:val="Heading1"/>
    <w:pPr><w:outlineLvl w:val="1"/></w:pPr>
  </w:style>
</w:styles>`;

    const numberingXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerLetter"/>
      <w:lvlText w:val="%2)"/>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="10">
    <w:abstractNumId w:val="1"/>
  </w:num>
</w:numbering>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.png"/>
  <Relationship Id="rIdEmf" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/vector.emf"/>
  <Relationship Id="rIdSafeLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/docs" TargetMode="External"/>
  <Relationship Id="rIdBadLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>
</Relationships>`;

    const footnotesXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:t>sep</w:t></w:r></w:p></w:footnote>
  <w:footnote w:id="1"><w:p><w:r><w:t>Footnote detail.</w:t></w:r></w:p></w:footnote>
</w:footnotes>`;

    const documentXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Chapter One</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:pStyle w:val="CustomSub"/></w:pPr>
      <w:r><w:t>Section 1.1</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:bidi/></w:pPr>
      <w:r><w:t>مرحبا بالعالم</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr>
      <w:r><w:t>First item</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="10"/></w:numPr></w:pPr>
      <w:r><w:t>Nested item</w:t></w:r>
    </w:p>
    <w:p>
      <w:hyperlink r:id="rIdSafeLink"><w:r><w:t>Safe Link</w:t></w:r></w:hyperlink>
      <w:hyperlink r:id="rIdBadLink"><w:r><w:t>Blocked Link</w:t></w:r></w:hyperlink>
      <w:r><w:footnoteReference w:id="1"/></w:r>
      <m:oMath>
        <m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f>
        <m:r><m:t>+</m:t></m:r>
        <m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>
      </m:oMath>
    </w:p>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:inline>
            <wp:docPr id="1" name="Photo" descr="Sample PNG"/>
            <a:graphic><a:graphicData><a:pic><a:blipFill><a:blip r:embed="rIdImg"/></a:blipFill></a:pic></a:graphicData></a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
      <w:r>
        <w:drawing>
          <wp:inline>
            <a:graphic><a:graphicData><a:pic><a:blipFill><a:blip r:embed="rIdEmf"/></a:blipFill></a:pic></a:graphicData></a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tblGrid><w:gridCol w:w="5000"/><w:gridCol w:w="5000"/></w:tblGrid>
      <w:tr>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/><w:shd w:fill="E2E8F0"/></w:tcPr><w:p><w:r><w:t>Merged Header</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>Span V</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>R1C2</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>
        <w:tc><w:p><w:r><w:t>R2C2</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    const zipBytes = zipSync({
      'word/theme/theme1.xml': strToU8(themeXml),
      'word/styles.xml': strToU8(stylesXml),
      'word/numbering.xml': strToU8(numberingXml),
      'word/_rels/document.xml.rels': strToU8(relsXml),
      'word/footnotes.xml': strToU8(footnotesXml),
      'word/document.xml': strToU8(documentXml),
      'word/media/photo.png': pngBytes,
      'word/media/vector.emf': new Uint8Array([1, 2, 3, 4]),
    });

    const doc = parseWordBuffer(zipBytes, 'Sample.docx', '.docx');
    expect(doc.format).toBe('docx');
    expect(doc.title).toBe('Sample');
    expect(doc.headings).toEqual([
      { id: 'heading-1', level: 1, text: 'Chapter One' },
      { id: 'heading-2', level: 2, text: 'Section 1.1' },
    ]);
    expect(doc.footnotes).toHaveLength(1);

    const { html, matchCount } = buildWordDocumentHtml(doc, darkTheme, {
      paperMode: true,
      zoom: 1,
      searchQuery: 'item',
      anchorId: 'heading-2',
    });

    expect(matchCount).toBe(2);
    expect(html).toContain('<mark class="find-hit">item</mark>');
    expect(html).toContain('id="heading-2" class="anchor-target"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('1.');
    expect(html).toContain('a)');
    expect(html).toContain('https://example.com/docs');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('(a)/(b)+x^(2)');
    expect(html).toContain('data:image/png;base64,');
    expect(html).toContain('[Unsupported image: .emf]');
    expect(html).toContain('colspan="2"');
    expect(html).toContain('rowspan="2"');
    expect(html).toContain('Footnote detail.');
  });

  it('renders Theme mode using themeToCssVars when paperMode is false', () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Hello Theme</w:t></w:r></w:p></w:body>
</w:document>`;
    const zipBytes = zipSync({ 'word/document.xml': strToU8(docXml) });
    const doc = parseWordBuffer(zipBytes, 'ThemeDoc.docx', '.docx');
    const { html } = buildWordDocumentHtml(doc, darkTheme, {
      paperMode: false,
      zoom: 1.25,
    });
    expect(html).toContain(`--bg:${darkTheme.background};`);
    expect(html).toContain('var(--surface)');
    expect(html).toContain('font-size: 18.8px');
  });

  it('parses OpenDocument .odt files with headings, lists, tables, and embedded Pictures', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink">
  <office:body>
    <office:text>
      <text:h text:outline-level="1">ODT Title</text:h>
      <text:list><text:list-item><text:p>ODT Bullet</text:p></text:list-item></text:list>
      <text:p><draw:frame draw:name="Pic"><draw:image xlink:href="Pictures/img.png"/></draw:frame></text:p>
      <table:table>
        <table:table-row>
          <table:table-cell table:number-columns-spanned="2"><text:p>Wide Cell</text:p></table:table-cell>
        </table:table-row>
      </table:table>
    </office:text>
  </office:body>
</office:document-content>`;

    const odtBytes = zipSync({
      mimetype: strToU8('application/vnd.oasis.opendocument.text'),
      'content.xml': strToU8(contentXml),
      'Pictures/img.png': pngBytes,
    });

    const doc = parseWordBuffer(odtBytes, 'Notes.odt', '.odt');
    expect(doc.format).toBe('odt');
    expect(doc.headings).toEqual([{ id: 'heading-1', level: 1, text: 'ODT Title' }]);
    const { html } = buildWordDocumentHtml(doc, darkTheme, { paperMode: true, zoom: 1 });
    expect(html).toContain('ODT Bullet');
    expect(html).toContain('data:image/png;base64,');
    expect(html).toContain('colspan="2"');
  });

  it('parses .rtf files skipping header destinations and decoding Unicode + Windows-1256 Arabic', () => {
    const rtf =
      '{\\rtf1\\ansi\\ansicpg1256' +
      '{\\fonttbl{\\f0 TahomaRTF;}}' +
      '{\\colortbl;\\red0\\green0\\blue0;}' +
      '{\\*\\generator MindBoxTest;}' +
      '\\pard\\qc\\b Bold Title\\b0\\par' +
      '\\pard\\rtlpar\\\'e5\\\'d1\\\'cd\\\'c8\\\'c7 \\u1605?\\par}';

    const doc = parseWordBuffer(strToU8(rtf), 'Letter.rtf', '.rtf');
    expect(doc.format).toBe('rtf');
    const { html } = buildWordDocumentHtml(doc, darkTheme, { paperMode: true, zoom: 1 });
    expect(html).toContain('Bold Title');
    expect(html).toContain('font-weight:700');
    expect(html).toContain('text-align:center');
    expect(html).toContain('مرحبا');
    expect(html).toContain('م');
    expect(html).not.toContain('TahomaRTF');
    expect(html).not.toContain('MindBoxTest');
  });

  it('sniffs misnamed .doc files (PKZIP, RTF, sanitized HTML) and rejects OLE2 binary .doc', () => {
    // 1. True OLE2 .doc rejected
    const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(() => parseWordBuffer(ole2, 'Legacy.doc', '.doc')).toThrow(
      'Legacy .doc binary format requires an external Word viewer.',
    );

    // 2. Misnamed .doc that is actually DOCX
    const docxAsDoc = zipSync({
      'word/document.xml': strToU8(
        '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Misnamed DOCX</w:t></w:r></w:p></w:body></w:document>',
      ),
    });
    expect(parseWordBuffer(docxAsDoc, 'Report.doc', '.doc').format).toBe('docx');

    // 3. Misnamed .doc that is actually RTF
    const rtfAsDoc = strToU8('{\\rtf1\\ansi Hello RTF}');
    expect(parseWordBuffer(rtfAsDoc, 'Memo.doc', '.doc').format).toBe('rtf');

    // 4. Misnamed .doc that is actually HTML (must sanitize XSS!)
    const htmlAsDoc = strToU8(
      '<!DOCTYPE html><html><head><script>alert("xss")</script></head><body><h1>Safe Heading</h1><p onclick="evil()">Body &lt;tag&gt;</p></body></html>',
    );
    const htmlDoc = parseWordBuffer(htmlAsDoc, 'Export.doc', '.doc');
    expect(htmlDoc.format).toBe('html');
    expect(htmlDoc.headings).toEqual([
      { id: 'heading-1', level: 1, text: 'Safe Heading' },
    ]);
    const { html } = buildWordDocumentHtml(htmlDoc, darkTheme, { paperMode: true, zoom: 1 });
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('onclick=');
    expect(html).toContain('Safe Heading');
    expect(html).toContain('Body &lt;tag&gt;');
  });

  it('rejects encrypted DOCX/ODT archives and escapes XSS payloads in DOCX text', () => {
    // PKZIP encryption flag (bit 0 of bytes[6])
    const pkEncrypted = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x01, 0x00]);
    expect(() => parseWordBuffer(pkEncrypted, 'Secret.docx', '.docx')).toThrow(
      /encrypted|password/i,
    );

    // ODT manifest encryption-data
    const odtEncrypted = zipSync({
      'META-INF/manifest.xml': strToU8(
        '<manifest:manifest><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>',
      ),
      'content.xml': strToU8('<office:document-content/>'),
    });
    expect(() => parseWordBuffer(odtEncrypted, 'Secret.odt', '.odt')).toThrow(
      /encrypted/i,
    );

    // XSS in DOCX text node
    const xssDocx = zipSync({
      'word/document.xml': strToU8(
        '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>&lt;img src=x onerror=alert(1)&gt;</w:t></w:r></w:p></w:body></w:document>',
      ),
    });
    const doc = parseWordBuffer(xssDocx, 'Xss.docx', '.docx');
    const { html } = buildWordDocumentHtml(doc, darkTheme, { paperMode: true, zoom: 1 });
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
  });
});
