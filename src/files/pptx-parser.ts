import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';

export type PptxSlideBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullet'; text: string; level: number }
  | { type: 'table'; rows: string[][] }
  | { type: 'image'; uri: string; alt?: string };

export interface PptxSlide {
  index: number;
  title?: string;
  blocks: PptxSlideBlock[];
  notes?: string;
}

export interface PptxDeck {
  title: string;
  aspectRatio: number;
  slides: PptxSlide[];
}

const MAX_XML_ENTRY_BYTES = 15 * 1024 * 1024;
const MAX_SINGLE_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_DECODED_IMAGE_BYTES = 8 * 1024 * 1024;
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: false,
  parseTagValue: false,
});

const orderedXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: false,
  parseTagValue: false,
  preserveOrder: true,
});

class ZipLimitError extends Error {}

type OrderedNode = Record<string, unknown>;

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function isOle2Binary(bytes: Uint8Array): boolean {
  if (bytes.length < OLE2_MAGIC.length) return false;
  for (let i = 0; i < OLE2_MAGIC.length; i++) {
    if (bytes[i] !== OLE2_MAGIC[i]) return false;
  }
  return true;
}

function hasPkzipEncryptionFlag(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04 &&
    (bytes[6] & 0x01) !== 0
  );
}

function isMediaEntryPath(lowerPath: string): boolean {
  return lowerPath.startsWith('ppt/media/') || lowerPath.startsWith('pictures/');
}

function isAllowedPresentationZipEntry(name: string): boolean {
  const lower = name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (
    lower === 'encryptioninfo' ||
    lower === 'encryptedpackage' ||
    lower === 'content.xml' ||
    lower === 'meta-inf/manifest.xml' ||
    lower === '_rels/.rels'
  ) {
    return true;
  }
  if (/^ppt\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (/^ppt\/[^/]+\.xml$/.test(lower)) return true;
  if (/^ppt\/slides\/[^/]+\.xml$/.test(lower)) return true;
  if (/^ppt\/slides\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (/^ppt\/notesslides\/[^/]+\.xml$/.test(lower)) return true;
  if (/^ppt\/notesslides\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (isMediaEntryPath(lower)) {
    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.slice(dot) : '';
    return ext in IMAGE_MIME_BY_EXT;
  }
  return false;
}

function unzipPresentationEntries(bytes: Uint8Array): Record<string, Uint8Array> {
  let totalEstimated = 0;
  const entries = unzipSync(bytes, {
    filter: (file) => {
      const lower = file.name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      if (!isAllowedPresentationZipEntry(lower)) {
        return false;
      }
      const perEntryLimit = isMediaEntryPath(lower)
        ? MAX_SINGLE_IMAGE_BYTES
        : MAX_XML_ENTRY_BYTES;
      if (file.originalSize > perEntryLimit) {
        if (isMediaEntryPath(lower)) {
          // Skip oversized individual image without failing the whole deck
          return false;
        }
        throw new ZipLimitError(
          'Presentation contains an XML entry larger than 15 MB and cannot be previewed safely.',
        );
      }
      totalEstimated += file.originalSize;
      if (totalEstimated > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new ZipLimitError(
          'Presentation uncompressed size exceeds 50 MB limit and cannot be previewed safely.',
        );
      }
      return true;
    },
  });

  let totalActual = 0;
  for (const [key, data] of Object.entries(entries)) {
    const lower = key.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const limit = isMediaEntryPath(lower) ? MAX_SINGLE_IMAGE_BYTES : MAX_XML_ENTRY_BYTES;
    if (data.byteLength > limit) {
      if (isMediaEntryPath(lower)) {
        delete entries[key];
        continue;
      }
      throw new ZipLimitError(
        'Presentation contains an XML entry larger than 15 MB and cannot be previewed safely.',
      );
    }
    totalActual += data.byteLength;
    if (totalActual > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new ZipLimitError(
        'Presentation uncompressed size exceeds 50 MB limit and cannot be previewed safely.',
      );
    }
  }
  return entries;
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    const chunks: string[] = [];
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
    }
    return btoa(chunks.join(''));
  }
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out.push(
      BASE64_ALPHABET[(n >> 18) & 63],
      BASE64_ALPHABET[(n >> 12) & 63],
      i + 1 < bytes.length ? BASE64_ALPHABET[(n >> 6) & 63] : '=',
      i + 2 < bytes.length ? BASE64_ALPHABET[n & 63] : '=',
    );
  }
  return out.join('');
}

function getAttr(node: unknown, key: string): string | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const val = (node as Record<string, unknown>)[key];
  return typeof val === 'string' || typeof val === 'number' ? String(val) : undefined;
}

function getOrderedAttr(node: OrderedNode, key: string): string | undefined {
  const attrs = node[':@'] as Record<string, unknown> | undefined;
  if (!attrs) return undefined;
  const val = attrs[key];
  return typeof val === 'string' || typeof val === 'number' ? String(val) : undefined;
}

function findOrderedChildren(nodes: OrderedNode[], tagName: string): OrderedNode[][] {
  const out: OrderedNode[][] = [];
  for (const node of nodes) {
    if (tagName in node && Array.isArray(node[tagName])) {
      out.push(node[tagName] as OrderedNode[]);
    }
  }
  return out;
}

function findFirstOrderedChildNode(
  nodes: OrderedNode[],
  tagName: string,
): OrderedNode | undefined {
  return nodes.find((n) => tagName in n);
}

function collectOrderedScalarText(nodes: OrderedNode[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if ('#text' in node) {
      const t = node['#text'];
      if (t !== undefined && t !== null) parts.push(String(t));
      continue;
    }
    for (const key of Object.keys(node)) {
      if (key === ':@') continue;
      const children = node[key];
      if (Array.isArray(children)) {
        parts.push(collectOrderedScalarText(children as OrderedNode[]));
      }
    }
  }
  return parts.join('');
}

function normalizeParagraphLines(raw: string): string {
  return raw
    .split('\n')
    .map((line) => line.replace(/[\r\t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function extractDrawingParagraphTextOrdered(pChildren: OrderedNode[]): string {
  const parts: string[] = [];
  for (const child of pChildren) {
    if ('a:r' in child && Array.isArray(child['a:r'])) {
      const tArr = findOrderedChildren(child['a:r'] as OrderedNode[], 'a:t')[0];
      if (tArr) parts.push(collectOrderedScalarText(tArr));
    } else if ('a:fld' in child && Array.isArray(child['a:fld'])) {
      const tArr = findOrderedChildren(child['a:fld'] as OrderedNode[], 'a:t')[0];
      if (tArr) parts.push(collectOrderedScalarText(tArr));
    } else if ('a:br' in child) {
      parts.push('\n');
    } else if ('a:t' in child && Array.isArray(child['a:t'])) {
      parts.push(collectOrderedScalarText(child['a:t'] as OrderedNode[]));
    }
  }
  return normalizeParagraphLines(parts.join(''));
}

function isBulletParagraphOrdered(
  pChildren: OrderedNode[],
  isTitleShape: boolean,
): { isBullet: boolean; level: number } {
  if (isTitleShape) {
    return { isBullet: false, level: 0 };
  }
  const pPrNode = findFirstOrderedChildNode(pChildren, 'a:pPr');
  if (!pPrNode) {
    return { isBullet: false, level: 0 };
  }
  const lvlRaw = getOrderedAttr(pPrNode, '@_lvl');
  const level = lvlRaw ? Math.max(0, Number(lvlRaw) || 0) : 0;
  const pPrChildren = Array.isArray(pPrNode['a:pPr'])
    ? (pPrNode['a:pPr'] as OrderedNode[])
    : [];
  if (findFirstOrderedChildNode(pPrChildren, 'a:buNone')) {
    return { isBullet: false, level: 0 };
  }
  if (
    findFirstOrderedChildNode(pPrChildren, 'a:buChar') ||
    findFirstOrderedChildNode(pPrChildren, 'a:buAutoNum') ||
    lvlRaw !== undefined
  ) {
    return { isBullet: true, level };
  }
  return { isBullet: false, level: 0 };
}

function resolveZipPath(baseDir: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, '/');
  const isRooted = cleanTarget.startsWith('/');
  const rawSegs = (isRooted ? cleanTarget.slice(1) : cleanTarget).split('/');
  const parts = isRooted || !baseDir ? [] : baseDir.split('/').filter(Boolean);
  for (const rawSeg of rawSegs) {
    let seg = rawSeg;
    try {
      seg = decodeURIComponent(rawSeg);
    } catch {
      // Preserve raw segment if percent-encoding is malformed
    }
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

function buildEntryLookup(entries: Record<string, Uint8Array>): Map<string, string> {
  const map = new Map<string, string>();
  for (const key of Object.keys(entries)) {
    map.set(key.toLowerCase(), key);
  }
  return map;
}

function getEntryBytes(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  path: string,
): { key: string; bytes: Uint8Array } | null {
  if (entries[path]) return { key: path, bytes: entries[path] };
  const matched = lookup.get(path.toLowerCase());
  if (matched && entries[matched]) {
    return { key: matched, bytes: entries[matched] };
  }
  return null;
}

interface RelEntry {
  target: string;
  type: string;
}

function parseRels(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  relsPath: string,
  baseDir: string,
): Map<string, RelEntry> {
  const map = new Map<string, RelEntry>();
  const found = getEntryBytes(entries, lookup, relsPath);
  if (!found) return map;
  try {
    const parsed = xmlParser.parse(strFromU8(found.bytes)) as Record<string, unknown>;
    const root = parsed['Relationships'] as Record<string, unknown> | undefined;
    for (const rel of asArray(root?.['Relationship'])) {
      const id = getAttr(rel, '@_Id');
      const target = getAttr(rel, '@_Target');
      const targetMode = getAttr(rel, '@_TargetMode');
      const type = getAttr(rel, '@_Type') ?? '';
      if (targetMode?.toLowerCase() === 'external') continue;
      if (id && target) {
        map.set(id, {
          target: resolveZipPath(baseDir, target),
          type,
        });
      }
    }
  } catch {
    // Ignore malformed rels
  }
  return map;
}

function getRelsPathForPart(partPath: string): { relsPath: string; baseDir: string } {
  const idx = partPath.lastIndexOf('/');
  const baseDir = idx >= 0 ? partPath.slice(0, idx) : '';
  const fileName = idx >= 0 ? partPath.slice(idx + 1) : partPath;
  const relsPath = baseDir ? `${baseDir}/_rels/${fileName}.rels` : `_rels/${fileName}.rels`;
  return { relsPath, baseDir };
}

function extractTableBlockOrdered(tblChildren: OrderedNode[]): PptxSlideBlock | null {
  const rows: string[][] = [];
  for (const trChildren of findOrderedChildren(tblChildren, 'a:tr')) {
    const row: string[] = [];
    for (const tcChildren of findOrderedChildren(trChildren, 'a:tc')) {
      const txBody = findOrderedChildren(tcChildren, 'a:txBody')[0];
      if (!txBody) {
        row.push('');
        continue;
      }
      const paras = findOrderedChildren(txBody, 'a:p')
        .map(extractDrawingParagraphTextOrdered)
        .filter(Boolean);
      row.push(paras.join(' '));
    }
    if (row.length > 0) {
      rows.push(row);
    }
  }
  return rows.length > 0 ? { type: 'table', rows } : null;
}

interface ImageBudget {
  usedBytes: number;
  cache: Map<string, string>;
}

function resolveCachedImageUri(
  rawPath: string,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): string | null {
  const found = getEntryBytes(entries, lookup, rawPath);
  if (!found || found.bytes.byteLength === 0) return null;

  const canonicalKey = found.key.toLowerCase();
  const cached = budget.cache.get(canonicalKey);
  if (cached) {
    return cached;
  }

  const dotIdx = canonicalKey.lastIndexOf('.');
  const ext = dotIdx >= 0 ? canonicalKey.slice(dotIdx) : '';
  const mime = IMAGE_MIME_BY_EXT[ext];
  if (!mime) return null;

  if (
    found.bytes.byteLength > MAX_SINGLE_IMAGE_BYTES ||
    budget.usedBytes + found.bytes.byteLength > MAX_DECODED_IMAGE_BYTES
  ) {
    return null;
  }
  budget.usedBytes += found.bytes.byteLength;

  const dataUri = `data:${mime};base64,${uint8ToBase64(found.bytes)}`;
  budget.cache.set(canonicalKey, dataUri);
  return dataUri;
}

function extractImageBlockOrdered(
  picChildren: OrderedNode[],
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): PptxSlideBlock | null {
  const blipFill = findOrderedChildren(picChildren, 'p:blipFill')[0];
  const blipNode = blipFill ? findFirstOrderedChildNode(blipFill, 'a:blip') : undefined;
  const embedId = blipNode ? getOrderedAttr(blipNode, '@_r:embed') : undefined;
  if (!embedId) return null;

  const rel = rels.get(embedId);
  if (!rel) return null;

  const uri = resolveCachedImageUri(rel.target, entries, lookup, budget);
  if (!uri) return null;

  const nvPicPr = findOrderedChildren(picChildren, 'p:nvPicPr')[0];
  const cNvPr = nvPicPr ? findFirstOrderedChildNode(nvPicPr, 'p:cNvPr') : undefined;
  const alt = cNvPr
    ? getOrderedAttr(cNvPr, '@_descr') || getOrderedAttr(cNvPr, '@_name')
    : undefined;

  return {
    type: 'image',
    uri,
    ...(alt ? { alt } : {}),
  };
}

function collectSpTreeContentOrdered(
  spTreeChildren: OrderedNode[] | undefined,
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
  blocks: PptxSlideBlock[],
  titleRef: { title?: string },
): void {
  if (!spTreeChildren) return;

  for (const child of spTreeChildren) {
    if ('p:sp' in child && Array.isArray(child['p:sp'])) {
      const spChildren = child['p:sp'] as OrderedNode[];
      const nvSpPr = findOrderedChildren(spChildren, 'p:nvSpPr')[0];
      const nvPr = nvSpPr ? findOrderedChildren(nvSpPr, 'p:nvPr')[0] : undefined;
      const phNode = nvPr ? findFirstOrderedChildNode(nvPr, 'p:ph') : undefined;
      const phType = phNode ? getOrderedAttr(phNode, '@_type') : undefined;
      const isTitleShape = phType === 'title' || phType === 'ctrTitle';

      const txBody = findOrderedChildren(spChildren, 'p:txBody')[0];
      if (!txBody) continue;
      for (const pArr of findOrderedChildren(txBody, 'a:p')) {
        const text = extractDrawingParagraphTextOrdered(pArr);
        if (!text) continue;
        if (isTitleShape) {
          if (!titleRef.title) titleRef.title = text;
          blocks.push({ type: 'heading', text });
        } else {
          const { isBullet, level } = isBulletParagraphOrdered(pArr, false);
          if (isBullet) {
            blocks.push({ type: 'bullet', text, level });
          } else {
            blocks.push({ type: 'paragraph', text });
          }
        }
      }
    } else if ('p:graphicFrame' in child && Array.isArray(child['p:graphicFrame'])) {
      const gfChildren = child['p:graphicFrame'] as OrderedNode[];
      const graphic = findOrderedChildren(gfChildren, 'a:graphic')[0];
      const graphicData = graphic
        ? findOrderedChildren(graphic, 'a:graphicData')[0]
        : undefined;
      const tbl = graphicData
        ? findOrderedChildren(graphicData, 'a:tbl')[0]
        : undefined;
      if (tbl) {
        const tableBlock = extractTableBlockOrdered(tbl);
        if (tableBlock) blocks.push(tableBlock);
      }
    } else if ('p:pic' in child && Array.isArray(child['p:pic'])) {
      const imgBlock = extractImageBlockOrdered(
        child['p:pic'] as OrderedNode[],
        rels,
        entries,
        lookup,
        budget,
      );
      if (imgBlock) blocks.push(imgBlock);
    } else if ('p:grpSp' in child && Array.isArray(child['p:grpSp'])) {
      collectSpTreeContentOrdered(
        child['p:grpSp'] as OrderedNode[],
        rels,
        entries,
        lookup,
        budget,
        blocks,
        titleRef,
      );
    } else if (
      'mc:AlternateContent' in child &&
      Array.isArray(child['mc:AlternateContent'])
    ) {
      const altChildren = child['mc:AlternateContent'] as OrderedNode[];
      const choice = findOrderedChildren(altChildren, 'mc:Choice')[0];
      const fallback = findOrderedChildren(altChildren, 'mc:Fallback')[0];
      const probeBlocks: PptxSlideBlock[] = [];
      if (choice) {
        collectSpTreeContentOrdered(
          choice,
          rels,
          entries,
          lookup,
          budget,
          probeBlocks,
          titleRef,
        );
      }
      if (probeBlocks.length > 0) {
        blocks.push(...probeBlocks);
      } else if (fallback) {
        collectSpTreeContentOrdered(
          fallback,
          rels,
          entries,
          lookup,
          budget,
          blocks,
          titleRef,
        );
      }
    }
  }
}

function extractNotesText(
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
): string | undefined {
  for (const rel of rels.values()) {
    if (!rel.type.endsWith('/notesSlide') && !rel.target.includes('notesSlide')) {
      continue;
    }
    const found = getEntryBytes(entries, lookup, rel.target);
    if (!found) continue;
    try {
      const parsed = orderedXmlParser.parse(strFromU8(found.bytes)) as OrderedNode[];
      const notesRoot = findOrderedChildren(parsed, 'p:notes')[0];
      const cSld = notesRoot ? findOrderedChildren(notesRoot, 'p:cSld')[0] : undefined;
      const spTree = cSld ? findOrderedChildren(cSld, 'p:spTree')[0] : undefined;
      if (!spTree) continue;

      const lines: string[] = [];
      for (const spChildren of findOrderedChildren(spTree, 'p:sp')) {
        const nvSpPr = findOrderedChildren(spChildren, 'p:nvSpPr')[0];
        const nvPr = nvSpPr ? findOrderedChildren(nvSpPr, 'p:nvPr')[0] : undefined;
        const phNode = nvPr ? findFirstOrderedChildNode(nvPr, 'p:ph') : undefined;
        if (phNode && getOrderedAttr(phNode, '@_type') === 'sldNum') continue;

        const txBody = findOrderedChildren(spChildren, 'p:txBody')[0];
        if (!txBody) continue;
        for (const pArr of findOrderedChildren(txBody, 'a:p')) {
          const text = extractDrawingParagraphTextOrdered(pArr);
          if (text) lines.push(text);
        }
      }
      if (lines.length > 0) {
        return lines.join('\n');
      }
    } catch {
      // Ignore malformed notes XML
    }
  }
  return undefined;
}

function parseOoxmlPresentation(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  deckTitle: string,
): PptxDeck {
  let aspectRatio = 16 / 9;
  const slidePaths: string[] = [];

  const rootRels = parseRels(entries, lookup, '_rels/.rels', '');
  let presPath = 'ppt/presentation.xml';
  for (const rel of rootRels.values()) {
    if (
      rel.type.endsWith('/officeDocument') ||
      rel.target.toLowerCase().endsWith('presentation.xml')
    ) {
      if (getEntryBytes(entries, lookup, rel.target)) {
        presPath = rel.target;
        break;
      }
    }
  }

  const presEntry = getEntryBytes(entries, lookup, presPath);
  if (presEntry) {
    let presDoc: Record<string, unknown>;
    try {
      presDoc = xmlParser.parse(strFromU8(presEntry.bytes)) as Record<string, unknown>;
    } catch {
      throw new Error('Unable to parse presentation XML (file may be corrupt).');
    }
    const pres = presDoc['p:presentation'] as Record<string, unknown> | undefined;
    const sldSz = pres?.['p:sldSz'] as Record<string, unknown> | undefined;
    const cx = Number(getAttr(sldSz, '@_cx'));
    const cy = Number(getAttr(sldSz, '@_cy'));
    if (Number.isFinite(cx) && Number.isFinite(cy) && cx > 0 && cy > 0) {
      aspectRatio = cx / cy;
    }

    const { relsPath, baseDir } = getRelsPathForPart(presEntry.key);
    const presRels = parseRels(entries, lookup, relsPath, baseDir);
    const sldIdLst = pres?.['p:sldIdLst'] as Record<string, unknown> | undefined;
    for (const sldId of asArray(sldIdLst?.['p:sldId'])) {
      const rId = getAttr(sldId, '@_r:id');
      const rel = rId ? presRels.get(rId) : undefined;
      const found = rel ? getEntryBytes(entries, lookup, rel.target) : null;
      if (found) {
        slidePaths.push(found.key);
      }
    }
  }

  if (slidePaths.length === 0) {
    const fallback = Object.keys(entries)
      .map((path) => {
        const m = path.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
        return m ? { path, num: Number(m[1]) } : null;
      })
      .filter((item): item is { path: string; num: number } => item !== null)
      .sort((a, b) => a.num - b.num);
    for (const item of fallback) {
      slidePaths.push(item.path);
    }
  }

  if (slidePaths.length === 0) {
    throw new Error('No slides found in this PowerPoint file.');
  }

  const budget: ImageBudget = { usedBytes: 0, cache: new Map() };
  const slides: PptxSlide[] = slidePaths.map((slidePath, idx) => {
    let slideDoc: OrderedNode[];
    try {
      slideDoc = orderedXmlParser.parse(strFromU8(entries[slidePath])) as OrderedNode[];
    } catch {
      throw new Error(`Unable to parse slide ${idx + 1} XML (file may be corrupt).`);
    }
    const sld = findOrderedChildren(slideDoc, 'p:sld')[0];
    const cSld = sld ? findOrderedChildren(sld, 'p:cSld')[0] : undefined;
    const spTree = cSld ? findOrderedChildren(cSld, 'p:spTree')[0] : undefined;

    const { relsPath, baseDir } = getRelsPathForPart(slidePath);
    const rels = parseRels(entries, lookup, relsPath, baseDir);
    const blocks: PptxSlideBlock[] = [];
    const titleRef: { title?: string } = {};

    collectSpTreeContentOrdered(
      spTree,
      rels,
      entries,
      lookup,
      budget,
      blocks,
      titleRef,
    );
    const notes = extractNotesText(rels, entries, lookup);

    return {
      index: idx + 1,
      ...(titleRef.title ? { title: titleRef.title } : {}),
      blocks,
      ...(notes ? { notes } : {}),
    };
  });

  return {
    title: deckTitle,
    aspectRatio,
    slides,
  };
}

function collectOdpTextOrdered(nodes: OrderedNode[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if ('#text' in node) {
      const t = node['#text'];
      if (t !== undefined && t !== null) parts.push(String(t));
      continue;
    }
    for (const key of Object.keys(node)) {
      if (key === ':@') continue;
      if (key === 'text:s') {
        const count = Math.max(1, Number(getOrderedAttr(node, '@_text:c')) || 1);
        parts.push(' '.repeat(Math.min(count, 20)));
      } else if (key === 'text:tab') {
        parts.push(' ');
      } else if (key === 'text:line-break') {
        parts.push('\n');
      } else {
        const children = node[key];
        if (Array.isArray(children)) {
          parts.push(collectOdpTextOrdered(children as OrderedNode[]));
        }
      }
    }
  }
  return parts.join('');
}

function collectOdpListOrdered(
  listChildren: OrderedNode[],
  level: number,
  blocks: PptxSlideBlock[],
): void {
  for (const itemChildren of findOrderedChildren(listChildren, 'text:list-item')) {
    for (const child of itemChildren) {
      if ('text:p' in child && Array.isArray(child['text:p'])) {
        const text = normalizeParagraphLines(
          collectOdpTextOrdered(child['text:p'] as OrderedNode[]),
        );
        if (text) blocks.push({ type: 'bullet', text, level });
      } else if ('text:h' in child && Array.isArray(child['text:h'])) {
        const text = normalizeParagraphLines(
          collectOdpTextOrdered(child['text:h'] as OrderedNode[]),
        );
        if (text) blocks.push({ type: 'bullet', text, level });
      } else if ('text:list' in child && Array.isArray(child['text:list'])) {
        collectOdpListOrdered(child['text:list'] as OrderedNode[], level + 1, blocks);
      }
    }
  }
}

function extractOdpTableBlockOrdered(tblChildren: OrderedNode[]): PptxSlideBlock | null {
  const rows: string[][] = [];
  for (const trChildren of findOrderedChildren(tblChildren, 'table:table-row')) {
    const row: string[] = [];
    for (const cellNode of trChildren) {
      if (
        !('table:table-cell' in cellNode) ||
        !Array.isArray(cellNode['table:table-cell'])
      ) {
        continue;
      }
      const repeat = Math.min(
        20,
        Math.max(1, Number(getOrderedAttr(cellNode, '@_table:number-columns-repeated')) || 1),
      );
      const cellChildren = cellNode['table:table-cell'] as OrderedNode[];
      const paras = findOrderedChildren(cellChildren, 'text:p')
        .map((p) => normalizeParagraphLines(collectOdpTextOrdered(p)))
        .filter(Boolean);
      const val = paras.join(' ');
      if (val === '' && repeat > 10) continue;
      for (let i = 0; i < repeat; i++) {
        row.push(val);
      }
    }
    if (row.some((c) => c !== '')) {
      rows.push(row);
    }
  }
  return rows.length > 0 ? { type: 'table', rows } : null;
}

function collectOdpFrameContentOrdered(
  pageChildren: OrderedNode[],
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
  blocks: PptxSlideBlock[],
  titleRef: { title?: string },
): void {
  for (const child of pageChildren) {
    if ('draw:frame' in child && Array.isArray(child['draw:frame'])) {
      const presClass = getOrderedAttr(child, '@_presentation:class');
      const isTitle = presClass === 'title';
      const alt = getOrderedAttr(child, '@_draw:name');
      const frameChildren = child['draw:frame'] as OrderedNode[];

      for (const fChild of frameChildren) {
        if ('draw:text-box' in fChild && Array.isArray(fChild['draw:text-box'])) {
          const textBoxChildren = fChild['draw:text-box'] as OrderedNode[];
          for (const tbChild of textBoxChildren) {
            if ('text:h' in tbChild && Array.isArray(tbChild['text:h'])) {
              const text = normalizeParagraphLines(
                collectOdpTextOrdered(tbChild['text:h'] as OrderedNode[]),
              );
              if (!text) continue;
              if (isTitle && !titleRef.title) titleRef.title = text;
              blocks.push({ type: 'heading', text });
            } else if ('text:p' in tbChild && Array.isArray(tbChild['text:p'])) {
              const text = normalizeParagraphLines(
                collectOdpTextOrdered(tbChild['text:p'] as OrderedNode[]),
              );
              if (!text) continue;
              if (isTitle) {
                if (!titleRef.title) titleRef.title = text;
                blocks.push({ type: 'heading', text });
              } else {
                blocks.push({ type: 'paragraph', text });
              }
            } else if ('text:list' in tbChild && Array.isArray(tbChild['text:list'])) {
              collectOdpListOrdered(tbChild['text:list'] as OrderedNode[], 0, blocks);
            }
          }
        } else if ('draw:image' in fChild) {
          const href = getOrderedAttr(fChild, '@_xlink:href');
          if (href && !/^[a-z]+:/i.test(href)) {
            const cleanPath = resolveZipPath('', href);
            const uri = resolveCachedImageUri(cleanPath, entries, lookup, budget);
            if (uri) {
              blocks.push({ type: 'image', uri, ...(alt ? { alt } : {}) });
            }
          }
        } else if ('table:table' in fChild && Array.isArray(fChild['table:table'])) {
          const tblBlock = extractOdpTableBlockOrdered(
            fChild['table:table'] as OrderedNode[],
          );
          if (tblBlock) blocks.push(tblBlock);
        }
      }
    } else if ('table:table' in child && Array.isArray(child['table:table'])) {
      const tblBlock = extractOdpTableBlockOrdered(child['table:table'] as OrderedNode[]);
      if (tblBlock) blocks.push(tblBlock);
    } else if ('draw:g' in child && Array.isArray(child['draw:g'])) {
      collectOdpFrameContentOrdered(
        child['draw:g'] as OrderedNode[],
        entries,
        lookup,
        budget,
        blocks,
        titleRef,
      );
    }
  }
}

function parseOdpPresentation(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  deckTitle: string,
): PptxDeck {
  const contentEntry = getEntryBytes(entries, lookup, 'content.xml');
  if (!contentEntry) {
    throw new Error('No presentation content found in this ODP file.');
  }

  let docNodes: OrderedNode[];
  try {
    docNodes = orderedXmlParser.parse(strFromU8(contentEntry.bytes)) as OrderedNode[];
  } catch {
    throw new Error('Unable to parse ODP presentation XML (file may be corrupt).');
  }

  const root = findOrderedChildren(docNodes, 'office:document-content')[0];
  const body = root ? findOrderedChildren(root, 'office:body')[0] : undefined;
  const pres = body ? findOrderedChildren(body, 'office:presentation')[0] : undefined;
  const pages = pres ? findOrderedChildren(pres, 'draw:page') : [];

  if (pages.length === 0) {
    throw new Error('No slides found in this ODP presentation.');
  }

  const budget: ImageBudget = { usedBytes: 0, cache: new Map() };
  const slides: PptxSlide[] = pages.map((pageChildren, idx) => {
    const blocks: PptxSlideBlock[] = [];
    const titleRef: { title?: string } = {};

    collectOdpFrameContentOrdered(
      pageChildren,
      entries,
      lookup,
      budget,
      blocks,
      titleRef,
    );

    const notesLines: string[] = [];
    const notesChildren = findOrderedChildren(pageChildren, 'presentation:notes')[0];
    if (notesChildren) {
      for (const frameChildren of findOrderedChildren(notesChildren, 'draw:frame')) {
        const textBox = findOrderedChildren(frameChildren, 'draw:text-box')[0];
        if (!textBox) continue;
        for (const pArr of findOrderedChildren(textBox, 'text:p')) {
          const text = normalizeParagraphLines(collectOdpTextOrdered(pArr));
          if (text) notesLines.push(text);
        }
      }
    }

    return {
      index: idx + 1,
      ...(titleRef.title ? { title: titleRef.title } : {}),
      blocks,
      ...(notesLines.length > 0 ? { notes: notesLines.join('\n') } : {}),
    };
  });

  return {
    title: deckTitle,
    aspectRatio: 16 / 9,
    slides,
  };
}

/**
 * Parses an offline PowerPoint (.pptx, .ppsx) or OpenDocument Presentation (.odp)
 * byte buffer into structured slides, blocks, embedded images, tables, and speaker notes.
 */
export function parsePptxBuffer(
  bytes: Uint8Array,
  fileName: string = 'Presentation',
  extension: string = '',
): PptxDeck {
  const ext = extension.toLowerCase();
  if (ext === '.ppt' || ext === '.pps') {
    throw new Error('Legacy .ppt binary format requires external viewer.');
  }
  if (isOle2Binary(bytes)) {
    throw new Error(
      'Password-protected or legacy binary PowerPoint files require an external viewer.',
    );
  }
  if (hasPkzipEncryptionFlag(bytes)) {
    throw new Error(
      'Password-protected or encrypted PowerPoint files require an external viewer.',
    );
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipPresentationEntries(bytes);
  } catch (err) {
    if (err instanceof ZipLimitError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt')) {
      throw new Error(
        'Password-protected or encrypted PowerPoint files require an external viewer.',
      );
    }
    throw new Error(
      'Unable to read PowerPoint file (file may be corrupt or unsupported).',
    );
  }

  const lookup = buildEntryLookup(entries);
  if (
    getEntryBytes(entries, lookup, 'EncryptionInfo') ||
    getEntryBytes(entries, lookup, 'EncryptedPackage')
  ) {
    throw new Error(
      'Password-protected or encrypted PowerPoint files require an external viewer.',
    );
  }

  const manifestEntry = getEntryBytes(entries, lookup, 'META-INF/manifest.xml');
  if (manifestEntry && strFromU8(manifestEntry.bytes).includes('encryption-data')) {
    throw new Error(
      'Password-protected or encrypted ODP files require an external viewer.',
    );
  }

  if (
    ext === '.odp' ||
    (!getEntryBytes(entries, lookup, 'ppt/presentation.xml') &&
      getEntryBytes(entries, lookup, 'content.xml'))
  ) {
    return parseOdpPresentation(entries, lookup, fileName);
  }

  return parseOoxmlPresentation(entries, lookup, fileName);
}
