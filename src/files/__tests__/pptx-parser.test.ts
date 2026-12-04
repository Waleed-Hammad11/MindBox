import { strToU8, zipSync } from 'fflate';
import { parsePptxBuffer } from '../pptx-parser';
import { buildPptxDeckHtml, buildPptxSlideHtml } from '../pptx-renderer';

describe('PowerPoint (.pptx / .odp) parser', () => {
  it('parses slide order, aspect ratio, bullets, tables, images, and speaker notes', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const presentationXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rIdFirst"/>
    <p:sldId id="257" r:id="rIdSecond"/>
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="6858000"/>
</p:presentation>`;

    const presRelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdFirst" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rIdSecond" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
</Relationships>`;

    const slide2Xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="Title"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p><a:r><a:t>Intro Slide</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Body"/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p><a:pPr><a:buNone/></a:pPr><a:r><a:t>Overview paragraph</a:t></a:r></a:p>
          <a:p><a:pPr lvl="0"><a:buChar char="•"/></a:pPr><a:r><a:t>Top bullet</a:t></a:r></a:p>
          <a:p><a:pPr lvl="1"><a:buChar char="◦"/></a:pPr><a:r><a:t>Nested bullet</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:graphicFrame>
        <a:graphic>
          <a:graphicData>
            <a:tbl>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>Col A</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>Col B</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
              <a:tr>
                <a:tc><a:txBody><a:p><a:r><a:t>10</a:t></a:r></a:p></a:txBody></a:tc>
                <a:tc><a:txBody><a:p><a:r><a:t>20</a:t></a:r></a:p></a:txBody></a:tc>
              </a:tr>
            </a:tbl>
          </a:graphicData>
        </a:graphic>
      </p:graphicFrame>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="4" name="Chart" descr="Sample chart"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rIdImg1"/></p:blipFill>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slide2RelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/pic.png"/>
  <Relationship Id="rIdNotes1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
</Relationships>`;

    const notes1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>Remember to explain the chart.</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>1</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:notes>`;

    const slide1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>Second By Order</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(presentationXml),
      'ppt/_rels/presentation.xml.rels': strToU8(presRelsXml),
      'ppt/slides/slide1.xml': strToU8(slide1Xml),
      'ppt/slides/slide2.xml': strToU8(slide2Xml),
      'ppt/slides/_rels/slide2.xml.rels': strToU8(slide2RelsXml),
      'ppt/notesSlides/notesSlide1.xml': strToU8(notes1Xml),
      'ppt/media/pic.png': pngBytes,
    });

    const deck = parsePptxBuffer(zip, 'Lecture.pptx', '.pptx');
    expect(deck.title).toBe('Lecture.pptx');
    expect(deck.aspectRatio).toBeCloseTo(4 / 3, 4);
    expect(deck.slides).toHaveLength(2);

    const first = deck.slides[0];
    expect(first.index).toBe(1);
    expect(first.title).toBe('Intro Slide');
    expect(first.notes).toBe('Remember to explain the chart.');
    expect(first.blocks).toEqual([
      { type: 'heading', text: 'Intro Slide' },
      { type: 'paragraph', text: 'Overview paragraph' },
      { type: 'bullet', text: 'Top bullet', level: 0 },
      { type: 'bullet', text: 'Nested bullet', level: 1 },
      {
        type: 'table',
        rows: [
          ['Col A', 'Col B'],
          ['10', '20'],
        ],
      },
      {
        type: 'image',
        uri: 'data:image/png;base64,iVBORw0KGgo=',
        alt: 'Sample chart',
      },
    ]);

    expect(deck.slides[1].title).toBe('Second By Order');
  });

  it('parses OpenDocument .odp presentations', () => {
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0">
  <office:body>
    <office:presentation>
      <draw:page draw:name="page1">
        <draw:frame presentation:class="title">
          <draw:text-box><text:p>ODP Title</text:p></draw:text-box>
        </draw:frame>
        <draw:frame>
          <draw:text-box>
            <text:list>
              <text:list-item>
                <text:p>Point A</text:p>
                <text:list><text:list-item><text:p>Subpoint</text:p></text:list-item></text:list>
              </text:list-item>
            </text:list>
          </draw:text-box>
        </draw:frame>
        <presentation:notes>
          <draw:frame><draw:text-box><text:p>ODP speaker note</text:p></draw:text-box></draw:frame>
        </presentation:notes>
      </draw:page>
    </office:presentation>
  </office:body>
</office:document-content>`;

    const zip = zipSync({ 'content.xml': strToU8(contentXml) });
    const deck = parsePptxBuffer(zip, 'Deck.odp', '.odp');
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0].title).toBe('ODP Title');
    expect(deck.slides[0].notes).toBe('ODP speaker note');
    expect(deck.slides[0].blocks).toEqual([
      { type: 'heading', text: 'ODP Title' },
      { type: 'bullet', text: 'Point A', level: 0 },
      { type: 'bullet', text: 'Subpoint', level: 1 },
    ]);
  });

  it('throws descriptive errors for legacy .ppt, encrypted, and corrupt files', () => {
    expect(() =>
      parsePptxBuffer(new Uint8Array([1, 2, 3]), 'old.ppt', '.ppt'),
    ).toThrow(/Legacy \.ppt/i);

    const encryptedZip = zipSync({ EncryptionInfo: strToU8('encrypted') });
    expect(() =>
      parsePptxBuffer(encryptedZip, 'locked.pptx', '.pptx'),
    ).toThrow(/Password-protected|encrypted/i);

    const pkzipEncrypted = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x01, 0x00]);
    expect(() =>
      parsePptxBuffer(pkzipEncrypted, 'pkzip.pptx', '.pptx'),
    ).toThrow(/Password-protected or encrypted PowerPoint/i);

    const ole2Bytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() =>
      parsePptxBuffer(ole2Bytes, 'ole2.pptx', '.pptx'),
    ).toThrow(/Password-protected or legacy binary PowerPoint/i);

    const encryptedOdp = zipSync({
      'META-INF/manifest.xml': strToU8(
        '<manifest:manifest><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>',
      ),
      'content.xml': strToU8('<office:document-content/>'),
    });
    expect(() =>
      parsePptxBuffer(encryptedOdp, 'locked.odp', '.odp'),
    ).toThrow(/Password-protected or encrypted ODP/i);

    expect(() =>
      parsePptxBuffer(new Uint8Array([0x50, 0x4b, 0x00, 0x00]), 'bad.pptx', '.pptx'),
    ).toThrow(/corrupt|unsupported/i);
  });

  it('resolves rooted/relative/percent-encoded targets, skips external rels, and matches case-insensitively', () => {
    const pngA = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
    const pngB = new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]);

    const presentationXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>
</p:presentation>`;

    const presRelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="/ppt/slides/Slide1.xml"/>
</Relationships>`;

    const slide1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="1" name="Rooted"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rImg1"/></p:blipFill>
      </p:pic>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="Encoded"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rImg2"/></p:blipFill>
      </p:pic>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="3" name="External"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rExt"/></p:blipFill>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slide1RelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="/ppt/slides/../media/image1.png"/>
  <Relationship Id="rImg2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/my%20chart.png"/>
  <Relationship Id="rExt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/remote.png" TargetMode="External"/>
</Relationships>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(presentationXml),
      'ppt/_rels/presentation.xml.rels': strToU8(presRelsXml),
      'PPT/SLIDES/SLIDE1.XML': strToU8(slide1Xml),
      'ppt/slides/_rels/Slide1.xml.rels': strToU8(slide1RelsXml),
      'PPT/MEDIA/Image1.PNG': pngA,
      'ppt/media/My Chart.png': pngB,
    });

    const deck = parsePptxBuffer(zip, 'Paths.pptx', '.pptx');
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0].blocks).toEqual([
      {
        type: 'image',
        uri: 'data:image/png;base64,iVBORwECAwQ=',
        alt: 'Rooted',
      },
      {
        type: 'image',
        uri: 'data:image/png;base64,iVBORwUGBwg=',
        alt: 'Encoded',
      },
    ]);
  });

  it('preserves interleaved spTree order, inline a:r/a:fld/a:br order, and mc:AlternateContent Choice vs Fallback', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const presentationXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>
</p:presentation>`;

    const presRelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
</Relationships>`;

    const slide1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:txBody>
          <a:p><a:r><a:t>Hello </a:t></a:r><a:fld type="slidenum"><a:t>Slide 1</a:t></a:fld><a:br/><a:r><a:t>World</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="MidImage"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rImg1"/></p:blipFill>
      </p:pic>
      <p:sp>
        <p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>After image</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <mc:AlternateContent>
        <mc:Choice Requires="p14">
          <p:sp><p:txBody><a:p><a:r><a:t>Preferred choice</a:t></a:r></a:p></p:txBody></p:sp>
        </mc:Choice>
        <mc:Fallback>
          <p:sp><p:txBody><a:p><a:r><a:t>Should not render</a:t></a:r></a:p></p:txBody></p:sp>
        </mc:Fallback>
      </mc:AlternateContent>
      <mc:AlternateContent>
        <mc:Choice Requires="unsupported">
          <p:unknownTag/>
        </mc:Choice>
        <mc:Fallback>
          <p:sp><p:txBody><a:p><a:r><a:t>Used fallback</a:t></a:r></a:p></p:txBody></p:sp>
        </mc:Fallback>
      </mc:AlternateContent>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slide1RelsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/mid.png"/>
</Relationships>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(presentationXml),
      'ppt/_rels/presentation.xml.rels': strToU8(presRelsXml),
      'ppt/slides/slide1.xml': strToU8(slide1Xml),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(slide1RelsXml),
      'ppt/media/mid.png': pngBytes,
    });

    const deck = parsePptxBuffer(zip, 'Order.pptx', '.pptx');
    expect(deck.slides[0].blocks).toEqual([
      { type: 'paragraph', text: 'Hello Slide 1\nWorld' },
      { type: 'image', uri: 'data:image/png;base64,iVBORw0KGgo=', alt: 'MidImage' },
      { type: 'paragraph', text: 'After image' },
      { type: 'paragraph', text: 'Preferred choice' },
      { type: 'paragraph', text: 'Used fallback' },
    ]);
  });

  it('deduplicates repeated identical image paths across multiple slides without exhausting the 8 MB budget', () => {
    const threeMbPng = new Uint8Array(3 * 1024 * 1024);
    threeMbPng.set([137, 80, 78, 71, 13, 10, 26, 10], 0);

    const makeSlide = (n: number) => `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="${n}" name="Logo ${n}"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rLogo"/></p:blipFill>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slideRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/>
</Relationships>`;

    const presXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="1" r:id="r1"/>
    <p:sldId id="2" r:id="r2"/>
    <p:sldId id="3" r:id="r3"/>
    <p:sldId id="4" r:id="r4"/>
  </p:sldIdLst>
</p:presentation>`;

    const presRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="r3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>
  <Relationship Id="r4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide4.xml"/>
</Relationships>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(presXml),
      'ppt/_rels/presentation.xml.rels': strToU8(presRels),
      'ppt/slides/slide1.xml': strToU8(makeSlide(1)),
      'ppt/slides/slide2.xml': strToU8(makeSlide(2)),
      'ppt/slides/slide3.xml': strToU8(makeSlide(3)),
      'ppt/slides/slide4.xml': strToU8(makeSlide(4)),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(slideRels),
      'ppt/slides/_rels/slide2.xml.rels': strToU8(slideRels),
      'ppt/slides/_rels/slide3.xml.rels': strToU8(slideRels),
      'ppt/slides/_rels/slide4.xml.rels': strToU8(slideRels),
      'ppt/media/logo.png': threeMbPng,
    });

    const deck = parsePptxBuffer(zip, 'Dedup.pptx', '.pptx');
    expect(deck.slides).toHaveLength(4);
    const uris = deck.slides.map((s) => s.blocks[0]?.type === 'image' ? s.blocks[0].uri : null);
    expect(uris[0]).toMatch(/^data:image\/png;base64,/);
    expect(uris).toEqual([uris[0], uris[0], uris[0], uris[0]]);
  });

  it('rejects ZIP bombs exceeding per-entry (15 MB) and total (50 MB) uncompressed limits', () => {
    const hugeXml = new Uint8Array(15 * 1024 * 1024 + 64);
    hugeXml.fill(0x20);
    const singleBomb = zipSync({
      'ppt/presentation.xml': strToU8('<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'),
      'ppt/slides/slide1.xml': hugeXml,
    });
    expect(() => parsePptxBuffer(singleBomb, 'bomb1.pptx', '.pptx')).toThrow(/15 MB/i);

    const chunk13Mb = new Uint8Array(13 * 1024 * 1024);
    chunk13Mb.fill(0x20);
    const totalBomb = zipSync({
      'ppt/presentation.xml': strToU8('<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'),
      'ppt/slides/slide1.xml': chunk13Mb,
      'ppt/slides/slide2.xml': chunk13Mb,
      'ppt/slides/slide3.xml': chunk13Mb,
      'ppt/slides/slide4.xml': chunk13Mb,
    });
    expect(() => parsePptxBuffer(totalBomb, 'bomb-total.pptx', '.pptx')).toThrow(/50 MB/i);
  });

  it('parses ODP slides with mixed headings, paragraphs, images, tables, and grouped frames', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">
  <office:body>
    <office:presentation>
      <draw:page draw:name="page1">
        <draw:frame presentation:class="title">
          <draw:text-box><text:h>Architecture</text:h></draw:text-box>
        </draw:frame>
        <draw:frame draw:name="Diagram">
          <draw:image xlink:href="Pictures/diagram.png"/>
        </draw:frame>
        <draw:frame draw:name="RemoteImg">
          <draw:image xlink:href="https://example.com/skip.png"/>
        </draw:frame>
        <draw:g>
          <draw:frame>
            <draw:text-box><text:p>Grouped caption</text:p></draw:text-box>
          </draw:frame>
        </draw:g>
        <draw:frame>
          <table:table>
            <table:table-row>
              <table:table-cell><text:p>Layer</text:p></table:table-cell>
              <table:table-cell><text:p>Role</text:p></table:table-cell>
            </table:table-row>
            <table:table-row>
              <table:table-cell><text:p>DB</text:p></table:table-cell>
              <table:table-cell><text:p>Storage</text:p></table:table-cell>
            </table:table-row>
          </table:table>
        </draw:frame>
      </draw:page>
    </office:presentation>
  </office:body>
</office:document-content>`;

    const zip = zipSync({
      'content.xml': strToU8(contentXml),
      'Pictures/diagram.png': pngBytes,
    });
    const deck = parsePptxBuffer(zip, 'Mixed.odp', '.odp');
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0].title).toBe('Architecture');
    expect(deck.slides[0].blocks).toEqual([
      { type: 'heading', text: 'Architecture' },
      { type: 'image', uri: 'data:image/png;base64,iVBORw0KGgo=', alt: 'Diagram' },
      { type: 'paragraph', text: 'Grouped caption' },
      {
        type: 'table',
        rows: [
          ['Layer', 'Role'],
          ['DB', 'Storage'],
        ],
      },
    ]);
  });

  it('resolves theme colors with lumMod, layout/master placeholder inheritance, background, and decorative shapes', () => {
    const themeXml = `<?xml version="1.0" encoding="UTF-8"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <a:themeElements>
    <a:clrScheme name="Custom">
      <a:dk1><a:srgbClr val="112233"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="334455"/></a:dk2>
      <a:lt2><a:srgbClr val="EEEEEE"/></a:lt2>
      <a:accent1><a:srgbClr val="0080FF"/></a:accent1>
      <a:accent2><a:srgbClr val="FF0000"/></a:accent2>
      <a:accent3><a:srgbClr val="00FF00"/></a:accent3>
      <a:accent4><a:srgbClr val="FFFF00"/></a:accent4>
      <a:accent5><a:srgbClr val="00FFFF"/></a:accent5>
      <a:accent6><a:srgbClr val="FF00FF"/></a:accent6>
      <a:hlink><a:srgbClr val="0000FF"/></a:hlink>
      <a:folHlink><a:srgbClr val="800080"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="CustomFonts">
      <a:majorFont><a:latin typeface="Inter"/></a:majorFont>
      <a:minorFont><a:latin typeface="Roboto"/></a:minorFont>
    </a:fontScheme>
  </a:themeElements>
</a:theme>`;

    const masterXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:schemeClr val="lt2"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="1" name="MasterBar"/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="127000"/></a:xfrm>
          <a:prstGeom prst="rect"/>
          <a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:solidFill>
        </p:spPr>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:txStyles>
    <p:titleStyle>
      <a:lvl1pPr algn="ctr"><a:defRPr sz="3600" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr>
    </p:titleStyle>
  </p:txStyles>
</p:sldMaster>`;

    const layoutXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="TitlePh"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="635000" y="254000"/><a:ext cx="7620000" cy="1270000"/></a:xfrm>
        </p:spPr>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sldLayout>`;

    const slideXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="SlideTitle"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:p><a:r><a:t>Inherited Title</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>',
      ),
      'ppt/_rels/presentation.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
      ),
      'ppt/slides/slide1.xml': strToU8(slideXml),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>',
      ),
      'ppt/slideLayouts/slideLayout1.xml': strToU8(layoutXml),
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdM" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>',
      ),
      'ppt/slideMasters/slideMaster1.xml': strToU8(masterXml),
      'ppt/slideMasters/_rels/slideMaster1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>',
      ),
      'ppt/theme/theme1.xml': strToU8(themeXml),
    });

    const deck = parsePptxBuffer(zip, 'ThemeTest.pptx', '.pptx');
    expect(deck.slideWidthPt).toBe(720);
    expect(deck.slideHeightPt).toBe(405);
    expect(deck.theme.colors.accent1).toBe('#0080FF');
    expect(deck.theme.majorFont).toBe('Inter');

    const slide = deck.slides[0];
    expect(slide.background).toEqual({ type: 'solid', color: '#EEEEEE' });
    expect(slide.elements).toHaveLength(2);

    // Master decorative bar with 50% lumMod on #0080FF -> #004080
    const masterBar = slide.elements[0];
    expect(masterBar.kind).toBe('shape');
    if (masterBar.kind === 'shape') {
      expect(masterBar.fill).toEqual({ type: 'solid', color: '#004080' });
      expect(masterBar.wPt).toBe(720);
      expect(masterBar.hPt).toBe(10);
    }

    // Slide title inherited xfrm from layout & txStyles from master
    const titleEl = slide.elements[1];
    expect(titleEl.kind).toBe('shape');
    if (titleEl.kind === 'shape') {
      expect(titleEl.xPt).toBe(50);
      expect(titleEl.yPt).toBe(20);
      expect(titleEl.wPt).toBe(600);
      expect(titleEl.hPt).toBe(100);
      expect(titleEl.paragraphs[0].align).toBe('center');
      expect(titleEl.paragraphs[0].runs[0].fontSizePt).toBe(36);
      expect(titleEl.paragraphs[0].runs[0].bold).toBe(true);
      expect(titleEl.paragraphs[0].runs[0].color).toBe('#112233');
    }
  });

  it('extracts p:grpSp affine transforms, a:srcRect crops, table gridSpan/vMerge, and ODP positioned frames', () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const slideXml = `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:grpSp>
        <p:grpSpPr>
          <a:xfrm>
            <a:off x="1270000" y="1270000"/><a:ext cx="2540000" cy="1270000"/>
            <a:chOff x="0" y="0"/><a:chExt cx="1270000" cy="635000"/>
          </a:xfrm>
        </p:grpSpPr>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="1" name="ChildBox"/><p:nvPr/></p:nvSpPr>
          <p:spPr>
            <a:xfrm rot="5400000" flipH="1"><a:off x="127000" y="127000"/><a:ext cx="635000" cy="254000"/></a:xfrm>
            <a:prstGeom prst="roundRect"/>
          </p:spPr>
          <p:txBody><a:p><a:r><a:t>&lt;script&gt;alert(1)&lt;/script&gt;</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:grpSp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="Cropped" descr="Crop &quot;test&quot;"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rImg"/><a:srcRect l="10000" t="20000" r="10000" b="0"/></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1270000" cy="1270000"/></a:xfrm></p:spPr>
      </p:pic>
      <p:graphicFrame>
        <p:xfrm><a:off x="127000" y="2540000"/><a:ext cx="5080000" cy="1270000"/></p:xfrm>
        <a:graphic><a:graphicData><a:tbl>
          <a:tblGrid><a:gridCol w="2540000"/><a:gridCol w="2540000"/></a:tblGrid>
          <a:tr h="635000">
            <a:tc gridSpan="2"><a:txBody><a:p><a:r><a:t>Merged Header</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc hMerge="1"><a:txBody><a:p/></a:txBody></a:tc>
          </a:tr>
          <a:tr h="635000">
            <a:tc rowSpan="2"><a:txBody><a:p><a:r><a:t>Tall</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>R2C2</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
          <a:tr h="635000">
            <a:tc vMerge="1"><a:txBody><a:p/></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>R3C2</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
        </a:tbl></a:graphicData></a:graphic>
      </p:graphicFrame>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const zip = zipSync({
      'ppt/presentation.xml': strToU8(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
      ),
      'ppt/_rels/presentation.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
      ),
      'ppt/slides/slide1.xml': strToU8(slideXml),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/pic.png"/></Relationships>',
      ),
      'ppt/media/pic.png': pngBytes,
    });

    const deck = parsePptxBuffer(zip, 'Geometry.pptx', '.pptx');
    const els = deck.slides[0].elements;
    expect(els).toHaveLength(3);

    // Group child scaled 2x and offset by (100, 100)pt
    const shapeEl = els[0];
    expect(shapeEl.kind).toBe('shape');
    if (shapeEl.kind === 'shape') {
      expect(shapeEl.xPt).toBe(120);
      expect(shapeEl.yPt).toBe(120);
      expect(shapeEl.wPt).toBe(100);
      expect(shapeEl.hPt).toBe(40);
      expect(shapeEl.rotDeg).toBe(90);
      expect(shapeEl.flipH).toBe(true);
      expect(shapeEl.prstGeom).toBe('roundRect');
    }

    // Cropped image
    const imgEl = els[1];
    expect(imgEl.kind).toBe('image');
    if (imgEl.kind === 'image') {
      expect(imgEl.crop).toEqual({ l: 10, t: 20, r: 10, b: 0 });
    }

    // Table colSpan/rowSpan
    const tblEl = els[2];
    expect(tblEl.kind).toBe('table');
    if (tblEl.kind === 'table') {
      expect(tblEl.rows[0][0].colSpan).toBe(2);
      expect(tblEl.rows[0][1].merged).toBe(true);
      expect(tblEl.rows[1][0].rowSpan).toBe(2);
      expect(tblEl.rows[2][0].merged).toBe(true);
    }

    // Verify XSS escaping in renderer
    const slideHtml = buildPptxSlideHtml(deck, 0, { scale: 1, stageBg: '#000000' });
    expect(slideHtml).not.toContain('<script>alert(1)</script>');
    expect(slideHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(slideHtml).toContain('colspan="2"');
    expect(slideHtml).toContain('rowspan="2"');

    const deckHtml = buildPptxDeckHtml(deck, { scale: 0.5, stageBg: '#111111' });
    expect(deckHtml).toContain('transform:scale(0.5000)');

    // ODP positioned frame + page-layout-properties
    const odpXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0">
  <office:automatic-styles>
    <style:page-layout style:name="PM1">
      <style:page-layout-properties fo:page-width="10in" fo:page-height="7.5in"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:body><office:presentation><draw:page draw:name="p1">
    <draw:frame svg:x="1in" svg:y="2in" svg:width="4in" svg:height="1.5in">
      <draw:text-box><text:p>Positioned ODP</text:p></draw:text-box>
    </draw:frame>
  </draw:page></office:presentation></office:body>
</office:document-content>`;
    const odpDeck = parsePptxBuffer(zipSync({ 'content.xml': strToU8(odpXml) }), 'Pos.odp', '.odp');
    expect(odpDeck.slideWidthPt).toBe(720);
    expect(odpDeck.slideHeightPt).toBe(540);
    expect(odpDeck.slides[0].elements).toHaveLength(1);
    const odpEl = odpDeck.slides[0].elements[0];
    if (odpEl.kind === 'shape') {
      expect(odpEl.xPt).toBe(72);
      expect(odpEl.yPt).toBe(144);
      expect(odpEl.wPt).toBe(288);
      expect(odpEl.hPt).toBe(108);
    }
  });
});
