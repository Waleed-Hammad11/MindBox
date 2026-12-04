import { strToU8, zipSync } from 'fflate';
import { parsePptxBuffer } from '../pptx-parser';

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
});
