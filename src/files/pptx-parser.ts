import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';

export type PptxSlideBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullet'; text: string; level: number }
  | { type: 'table'; rows: string[][] }
  | { type: 'image'; uri: string; alt?: string };

export interface PptxThemeColors {
  dk1: string;
  lt1: string;
  dk2: string;
  lt2: string;
  accent1: string;
  accent2: string;
  accent3: string;
  accent4: string;
  accent5: string;
  accent6: string;
  hlink: string;
  folHlink: string;
}

export interface PptxThemePalette {
  colors: PptxThemeColors;
  majorFont: string;
  minorFont: string;
}

export type PptxFill =
  | { type: 'none' }
  | { type: 'solid'; color: string }
  | {
      type: 'gradient';
      angleDeg: number;
      stops: { pos: number; color: string }[];
    }
  | { type: 'image'; uri: string };

export interface PptxStroke {
  color: string;
  widthPt: number;
  dash?: 'solid' | 'dash' | 'dot' | 'dashDot';
}

export interface PptxTextRun {
  text: string;
  fontSizePt?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  fontFamily?: string;
  baseline?: 'sup' | 'sub';
}

export type PptxBullet =
  | { type: 'none' }
  | { type: 'char'; char: string }
  | { type: 'autoNum'; format: string; startAt: number };

export interface PptxParagraph {
  align?: 'left' | 'center' | 'right' | 'justify';
  rtl?: boolean;
  marLPt?: number;
  indentPt?: number;
  spcBefPt?: number;
  spcAftPt?: number;
  lineHeight?: number;
  bullet?: PptxBullet;
  runs: PptxTextRun[];
}

export interface PptxBodyPr {
  anchor?: 'top' | 'middle' | 'bottom';
  lInsPt?: number;
  tInsPt?: number;
  rInsPt?: number;
  bInsPt?: number;
}

export interface PptxTableCell {
  paragraphs: PptxParagraph[];
  fill?: PptxFill;
  borders?: {
    top?: PptxStroke;
    right?: PptxStroke;
    bottom?: PptxStroke;
    left?: PptxStroke;
  };
  colSpan?: number;
  rowSpan?: number;
  vAlign?: 'top' | 'middle' | 'bottom';
  merged?: boolean;
}

export type PptxLineEnd =
  | 'none'
  | 'triangle'
  | 'arrow'
  | 'stealth'
  | 'oval'
  | 'diamond';

export type PptxCanvasElement =
  | {
      kind: 'shape';
      xPt: number;
      yPt: number;
      wPt: number;
      hPt: number;
      rotDeg?: number;
      flipH?: boolean;
      flipV?: boolean;
      prstGeom: string;
      fill: PptxFill;
      stroke?: PptxStroke;
      bodyPr?: PptxBodyPr;
      paragraphs: PptxParagraph[];
    }
  | {
      kind: 'image';
      xPt: number;
      yPt: number;
      wPt: number;
      hPt: number;
      rotDeg?: number;
      flipH?: boolean;
      flipV?: boolean;
      uri: string;
      alt?: string;
      crop?: { l: number; t: number; r: number; b: number };
      stroke?: PptxStroke;
    }
  | {
      kind: 'connector';
      xPt: number;
      yPt: number;
      wPt: number;
      hPt: number;
      rotDeg?: number;
      flipH?: boolean;
      flipV?: boolean;
      stroke?: PptxStroke;
      headEnd?: PptxLineEnd;
      tailEnd?: PptxLineEnd;
    }
  | {
      kind: 'table';
      xPt: number;
      yPt: number;
      wPt: number;
      hPt: number;
      colWidthsPt: number[];
      rowHeightsPt: number[];
      rows: PptxTableCell[][];
    };

export interface PptxSlide {
  index: number;
  title?: string;
  blocks: PptxSlideBlock[];
  notes?: string;
  background?: PptxFill;
  elements: PptxCanvasElement[];
}

export interface PptxDeck {
  title: string;
  aspectRatio: number;
  slideWidthPt: number;
  slideHeightPt: number;
  theme: PptxThemePalette;
  slides: PptxSlide[];
}

const EMU_PER_PT = 12700;
const DEFAULT_SLIDE_WIDTH_PT = 720;
const DEFAULT_SLIDE_HEIGHT_PT = 405;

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

const DEFAULT_THEME_COLORS: PptxThemeColors = {
  dk1: '#000000',
  lt1: '#FFFFFF',
  dk2: '#1F497D',
  lt2: '#EEECE1',
  accent1: '#4F81BD',
  accent2: '#C0504D',
  accent3: '#9BBB59',
  accent4: '#8064A2',
  accent5: '#4BACC6',
  accent6: '#F79646',
  hlink: '#0000FF',
  folHlink: '#800080',
};

const DEFAULT_THEME: PptxThemePalette = {
  colors: { ...DEFAULT_THEME_COLORS },
  majorFont: 'Calibri Light',
  minorFont: 'Calibri',
};

const DEFAULT_CLR_MAP: Record<string, keyof PptxThemeColors> = {
  bg1: 'lt1',
  tx1: 'dk1',
  bg2: 'lt2',
  tx2: 'dk2',
  accent1: 'accent1',
  accent2: 'accent2',
  accent3: 'accent3',
  accent4: 'accent4',
  accent5: 'accent5',
  accent6: 'accent6',
  hlink: 'hlink',
  folHlink: 'folHlink',
  dk1: 'dk1',
  lt1: 'lt1',
  dk2: 'dk2',
  lt2: 'lt2',
};

const PRESET_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF0000',
  green: '#008000',
  blue: '#0000FF',
  yellow: '#FFFF00',
  cyan: '#00FFFF',
  magenta: '#FF00FF',
  gray: '#808080',
  grey: '#808080',
  silver: '#C0C0C0',
  maroon: '#800000',
  olive: '#808000',
  purple: '#800080',
  teal: '#008080',
  navy: '#000080',
  orange: '#FFA500',
  dkGray: '#A9A9A9',
  ltGray: '#D3D3D3',
};

const RTL_CHAR_RE = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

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
    lower === 'styles.xml' ||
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
  if (/^ppt\/theme\/theme[^/]*\.xml$/.test(lower)) return true;
  if (/^ppt\/theme\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (/^ppt\/slidelayouts\/[^/]+\.xml$/.test(lower)) return true;
  if (/^ppt\/slidelayouts\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (/^ppt\/slidemasters\/[^/]+\.xml$/.test(lower)) return true;
  if (/^ppt\/slidemasters\/_rels\/[^/]+\.rels$/.test(lower)) return true;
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

function findOrderedChildNodes(nodes: OrderedNode[], tagName: string): OrderedNode[] {
  return nodes.filter((n) => tagName in n);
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

function findRelTargetBySuffix(rels: Map<string, RelEntry>, suffix: string): string | undefined {
  for (const rel of rels.values()) {
    if (rel.type.endsWith(suffix)) {
      return rel.target;
    }
  }
  return undefined;
}

// --- Color & Theme Helpers ---

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function applyColorModifiers(
  rgb: [number, number, number],
  modChildren: OrderedNode[],
): string {
  let [r, g, b] = rgb;
  let alpha = 1;

  for (const mod of modChildren) {
    if ('a:lumMod' in mod) {
      const val = Number(getOrderedAttr(mod, '@_val'));
      if (Number.isFinite(val)) {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l * (val / 100000))));
      }
    } else if ('a:lumOff' in mod) {
      const val = Number(getOrderedAttr(mod, '@_val'));
      if (Number.isFinite(val)) {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l + val / 100000)));
      }
    } else if ('a:tint' in mod) {
      const val = Number(getOrderedAttr(mod, '@_val'));
      if (Number.isFinite(val)) {
        const f = Math.max(0, Math.min(1, val / 100000));
        r = clampByte(r * f + 255 * (1 - f));
        g = clampByte(g * f + 255 * (1 - f));
        b = clampByte(b * f + 255 * (1 - f));
      }
    } else if ('a:shade' in mod) {
      const val = Number(getOrderedAttr(mod, '@_val'));
      if (Number.isFinite(val)) {
        const f = Math.max(0, Math.min(1, val / 100000));
        r = clampByte(r * f);
        g = clampByte(g * f);
        b = clampByte(b * f);
      }
    } else if ('a:alpha' in mod) {
      const val = Number(getOrderedAttr(mod, '@_val'));
      if (Number.isFinite(val)) {
        alpha = Math.max(0, Math.min(1, val / 100000));
      }
    }
  }

  if (alpha < 1) {
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(3))})`;
  }
  return rgbToHex(r, g, b);
}

function resolveColorFromNodes(
  nodes: OrderedNode[],
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  phClr?: string,
): string | undefined {
  for (const node of nodes) {
    if ('a:srgbClr' in node) {
      const hex = getOrderedAttr(node, '@_val');
      const rgb = hex ? parseHexRgb(hex) : null;
      if (!rgb) continue;
      const mods = Array.isArray(node['a:srgbClr']) ? (node['a:srgbClr'] as OrderedNode[]) : [];
      return applyColorModifiers(rgb, mods);
    }
    if ('a:schemeClr' in node) {
      const rawScheme = getOrderedAttr(node, '@_val') ?? '';
      let baseHex: string | undefined;
      if (rawScheme === 'phClr' && phClr) {
        baseHex = phClr;
      } else {
        const mappedKey = clrMap[rawScheme] ?? (rawScheme as keyof PptxThemeColors);
        baseHex = theme.colors[mappedKey];
      }
      const rgb = baseHex ? parseHexRgb(baseHex) : null;
      if (!rgb) continue;
      const mods = Array.isArray(node['a:schemeClr']) ? (node['a:schemeClr'] as OrderedNode[]) : [];
      return applyColorModifiers(rgb, mods);
    }
    if ('a:sysClr' in node) {
      const lastClr = getOrderedAttr(node, '@_lastClr') ?? getOrderedAttr(node, '@_val');
      const rgb = lastClr ? parseHexRgb(lastClr) : null;
      if (!rgb) continue;
      const mods = Array.isArray(node['a:sysClr']) ? (node['a:sysClr'] as OrderedNode[]) : [];
      return applyColorModifiers(rgb, mods);
    }
    if ('a:prstClr' in node) {
      const val = getOrderedAttr(node, '@_val') ?? '';
      const hex = PRESET_COLORS[val];
      const rgb = hex ? parseHexRgb(hex) : null;
      if (!rgb) continue;
      const mods = Array.isArray(node['a:prstClr']) ? (node['a:prstClr'] as OrderedNode[]) : [];
      return applyColorModifiers(rgb, mods);
    }
  }
  return undefined;
}

function parseThemeXml(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  themePath: string,
): PptxThemePalette {
  const palette: PptxThemePalette = {
    colors: { ...DEFAULT_THEME_COLORS },
    majorFont: DEFAULT_THEME.majorFont,
    minorFont: DEFAULT_THEME.minorFont,
  };
  const found = getEntryBytes(entries, lookup, themePath);
  if (!found) return palette;

  try {
    const doc = orderedXmlParser.parse(strFromU8(found.bytes)) as OrderedNode[];
    const themeRoot = findOrderedChildren(doc, 'a:theme')[0];
    const themeElements = themeRoot
      ? findOrderedChildren(themeRoot, 'a:themeElements')[0]
      : undefined;
    if (!themeElements) return palette;

    const clrScheme = findOrderedChildren(themeElements, 'a:clrScheme')[0];
    if (clrScheme) {
      const keys: (keyof PptxThemeColors)[] = [
        'dk1',
        'lt1',
        'dk2',
        'lt2',
        'accent1',
        'accent2',
        'accent3',
        'accent4',
        'accent5',
        'accent6',
        'hlink',
        'folHlink',
      ];
      for (const k of keys) {
        const slot = findOrderedChildren(clrScheme, `a:${k}`)[0];
        if (!slot) continue;
        const resolved = resolveColorFromNodes(slot, palette, DEFAULT_CLR_MAP);
        if (resolved && resolved.startsWith('#')) {
          palette.colors[k] = resolved;
        }
      }
    }

    const fontScheme = findOrderedChildren(themeElements, 'a:fontScheme')[0];
    if (fontScheme) {
      const major = findOrderedChildren(fontScheme, 'a:majorFont')[0];
      const majorLatin = major ? findFirstOrderedChildNode(major, 'a:latin') : undefined;
      const majorFace = majorLatin ? getOrderedAttr(majorLatin, '@_typeface') : undefined;
      if (majorFace) palette.majorFont = majorFace;

      const minor = findOrderedChildren(fontScheme, 'a:minorFont')[0];
      const minorLatin = minor ? findFirstOrderedChildNode(minor, 'a:latin') : undefined;
      const minorFace = minorLatin ? getOrderedAttr(minorLatin, '@_typeface') : undefined;
      if (minorFace) palette.minorFont = minorFace;
    }
  } catch {
    // Fallback to default palette if theme XML is malformed
  }

  return palette;
}

function parseClrMapNode(
  node: OrderedNode | undefined,
  base: Record<string, keyof PptxThemeColors>,
): Record<string, keyof PptxThemeColors> {
  if (!node) return base;
  const out = { ...base };
  const attrs = node[':@'] as Record<string, unknown> | undefined;
  if (!attrs) return out;
  for (const [attrKey, attrVal] of Object.entries(attrs)) {
    const key = attrKey.replace(/^@_/, '');
    if (typeof attrVal === 'string' && attrVal in DEFAULT_THEME_COLORS) {
      out[key] = attrVal as keyof PptxThemeColors;
    }
  }
  return out;
}

// --- Geometry, Fill, Stroke, Text Extraction Helpers ---

interface XfrmBox {
  xPt: number;
  yPt: number;
  wPt: number;
  hPt: number;
  rotDeg?: number;
  flipH?: boolean;
  flipV?: boolean;
}

interface AffineTransform {
  gx: number;
  gy: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
}

function parseXfrm(xfrmNode: OrderedNode | undefined, xfrmChildren: OrderedNode[] | undefined): XfrmBox | null {
  if (!xfrmNode || !xfrmChildren) return null;
  const offNode = findFirstOrderedChildNode(xfrmChildren, 'a:off');
  const extNode = findFirstOrderedChildNode(xfrmChildren, 'a:ext');
  if (!offNode && !extNode) return null;

  const xRaw = offNode ? Number(getOrderedAttr(offNode, '@_x')) : NaN;
  const yRaw = offNode ? Number(getOrderedAttr(offNode, '@_y')) : NaN;
  const wRaw = extNode ? Number(getOrderedAttr(extNode, '@_cx')) : NaN;
  const hRaw = extNode ? Number(getOrderedAttr(extNode, '@_cy')) : NaN;

  if (!Number.isFinite(xRaw) || !Number.isFinite(yRaw) || !Number.isFinite(wRaw) || !Number.isFinite(hRaw)) {
    return null;
  }

  const rotRaw = Number(getOrderedAttr(xfrmNode, '@_rot'));
  const rotDeg = Number.isFinite(rotRaw) && rotRaw !== 0 ? rotRaw / 60000 : undefined;
  const flipH = getOrderedAttr(xfrmNode, '@_flipH') === '1' ? true : undefined;
  const flipV = getOrderedAttr(xfrmNode, '@_flipV') === '1' ? true : undefined;

  return {
    xPt: xRaw / EMU_PER_PT,
    yPt: yRaw / EMU_PER_PT,
    wPt: wRaw / EMU_PER_PT,
    hPt: hRaw / EMU_PER_PT,
    ...(rotDeg !== undefined ? { rotDeg } : {}),
    ...(flipH ? { flipH } : {}),
    ...(flipV ? { flipV } : {}),
  };
}

function applyAffineList(box: XfrmBox, transforms: AffineTransform[]): XfrmBox {
  let { xPt, yPt, wPt, hPt } = box;
  for (let i = transforms.length - 1; i >= 0; i--) {
    const t = transforms[i];
    xPt = (xPt - t.cx) * t.sx + t.gx;
    yPt = (yPt - t.cy) * t.sy + t.gy;
    wPt = wPt * t.sx;
    hPt = hPt * t.sy;
  }
  return { ...box, xPt, yPt, wPt, hPt };
}

function parseGroupTransform(grpSpChildren: OrderedNode[]): AffineTransform | null {
  const grpSpPr = findOrderedChildren(grpSpChildren, 'p:grpSpPr')[0];
  if (!grpSpPr) return null;
  const xfrmNode = findFirstOrderedChildNode(grpSpPr, 'a:xfrm');
  const xfrmChildren = xfrmNode && Array.isArray(xfrmNode['a:xfrm'])
    ? (xfrmNode['a:xfrm'] as OrderedNode[])
    : undefined;
  if (!xfrmChildren) return null;

  const offNode = findFirstOrderedChildNode(xfrmChildren, 'a:off');
  const extNode = findFirstOrderedChildNode(xfrmChildren, 'a:ext');
  const chOffNode = findFirstOrderedChildNode(xfrmChildren, 'a:chOff');
  const chExtNode = findFirstOrderedChildNode(xfrmChildren, 'a:chExt');
  if (!offNode || !extNode) return null;

  const gx = (Number(getOrderedAttr(offNode, '@_x')) || 0) / EMU_PER_PT;
  const gy = (Number(getOrderedAttr(offNode, '@_y')) || 0) / EMU_PER_PT;
  const gw = (Number(getOrderedAttr(extNode, '@_cx')) || 0) / EMU_PER_PT;
  const gh = (Number(getOrderedAttr(extNode, '@_cy')) || 0) / EMU_PER_PT;
  const cx = chOffNode ? (Number(getOrderedAttr(chOffNode, '@_x')) || 0) / EMU_PER_PT : gx;
  const cy = chOffNode ? (Number(getOrderedAttr(chOffNode, '@_y')) || 0) / EMU_PER_PT : gy;
  const cw = chExtNode ? (Number(getOrderedAttr(chExtNode, '@_cx')) || 0) / EMU_PER_PT : gw;
  const ch = chExtNode ? (Number(getOrderedAttr(chExtNode, '@_cy')) || 0) / EMU_PER_PT : gh;

  return {
    gx,
    gy,
    cx,
    cy,
    sx: cw > 0 ? gw / cw : 1,
    sy: ch > 0 ? gh / ch : 1,
  };
}

function extractFillFromNodes(
  nodes: OrderedNode[],
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  rels?: Map<string, RelEntry>,
  entries?: Record<string, Uint8Array>,
  lookup?: Map<string, string>,
  budget?: ImageBudget,
  phClr?: string,
): PptxFill | undefined {
  if (findFirstOrderedChildNode(nodes, 'a:noFill')) {
    return { type: 'none' };
  }
  const solidFill = findOrderedChildren(nodes, 'a:solidFill')[0];
  if (solidFill) {
    const color = resolveColorFromNodes(solidFill, theme, clrMap, phClr);
    if (color) return { type: 'solid', color };
  }
  const gradFill = findOrderedChildren(nodes, 'a:gradFill')[0];
  if (gradFill) {
    const gsLst = findOrderedChildren(gradFill, 'a:gsLst')[0];
    const stops: { pos: number; color: string }[] = [];
    if (gsLst) {
      for (const gsNode of findOrderedChildNodes(gsLst, 'a:gs')) {
        const posRaw = Number(getOrderedAttr(gsNode, '@_pos'));
        const pos = Number.isFinite(posRaw) ? Math.max(0, Math.min(100, posRaw / 1000)) : 0;
        const gsChildren = Array.isArray(gsNode['a:gs']) ? (gsNode['a:gs'] as OrderedNode[]) : [];
        const color = resolveColorFromNodes(gsChildren, theme, clrMap, phClr);
        if (color) stops.push({ pos, color });
      }
    }
    const linNode = findFirstOrderedChildNode(gradFill, 'a:lin');
    const angRaw = linNode ? Number(getOrderedAttr(linNode, '@_ang')) : NaN;
    const ooxmlDeg = Number.isFinite(angRaw) ? angRaw / 60000 : 0;
    const angleDeg = (ooxmlDeg + 90) % 360;
    if (stops.length > 0) {
      stops.sort((a, b) => a.pos - b.pos);
      return { type: 'gradient', angleDeg, stops };
    }
  }
  const blipFill = findOrderedChildren(nodes, 'a:blipFill')[0];
  if (blipFill && rels && entries && lookup && budget) {
    const blipNode = findFirstOrderedChildNode(blipFill, 'a:blip');
    const embedId = blipNode ? getOrderedAttr(blipNode, '@_r:embed') : undefined;
    const rel = embedId ? rels.get(embedId) : undefined;
    if (rel) {
      const uri = resolveCachedImageUri(rel.target, entries, lookup, budget);
      if (uri) return { type: 'image', uri };
    }
  }
  return undefined;
}

function extractLineEnd(
  lnChildren: OrderedNode[],
  tag: 'a:headEnd' | 'a:tailEnd',
): PptxLineEnd | undefined {
  const node = findFirstOrderedChildNode(lnChildren, tag);
  if (!node) return undefined;
  const type = getOrderedAttr(node, '@_type');
  if (
    type === 'triangle' ||
    type === 'arrow' ||
    type === 'stealth' ||
    type === 'oval' ||
    type === 'diamond' ||
    type === 'none'
  ) {
    return type;
  }
  return undefined;
}

function extractStrokeFromLn(
  lnNode: OrderedNode | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  phClr?: string,
): { stroke?: PptxStroke; headEnd?: PptxLineEnd; tailEnd?: PptxLineEnd } {
  if (!lnNode) return {};
  const tagName = Object.keys(lnNode).find((k) => k !== ':@');
  const lnChildren = tagName && Array.isArray(lnNode[tagName])
    ? (lnNode[tagName] as OrderedNode[])
    : [];
  if (findFirstOrderedChildNode(lnChildren, 'a:noFill')) {
    return {};
  }
  const fill = extractFillFromNodes(lnChildren, theme, clrMap, undefined, undefined, undefined, undefined, phClr);
  const color = fill?.type === 'solid' ? fill.color : undefined;
  if (!color) return {};

  const wRaw = Number(getOrderedAttr(lnNode, '@_w'));
  const widthPt = Number.isFinite(wRaw) && wRaw > 0 ? Math.max(0.5, wRaw / EMU_PER_PT) : 1;

  const prstDash = findFirstOrderedChildNode(lnChildren, 'a:prstDash');
  const dashVal = prstDash ? getOrderedAttr(prstDash, '@_val') : undefined;
  let dash: PptxStroke['dash'] = 'solid';
  if (dashVal === 'dash' || dashVal === 'lgDash') dash = 'dash';
  else if (dashVal === 'dot' || dashVal === 'sysDot') dash = 'dot';
  else if (dashVal === 'dashDot' || dashVal === 'lgDashDot') dash = 'dashDot';

  return {
    stroke: { color, widthPt, dash },
    headEnd: extractLineEnd(lnChildren, 'a:headEnd'),
    tailEnd: extractLineEnd(lnChildren, 'a:tailEnd'),
  };
}

function extractBodyPr(txBodyChildren: OrderedNode[]): PptxBodyPr | undefined {
  const bodyPr = findFirstOrderedChildNode(txBodyChildren, 'a:bodyPr');
  if (!bodyPr) return undefined;
  const anchorRaw = getOrderedAttr(bodyPr, '@_anchor');
  const anchor: PptxBodyPr['anchor'] =
    anchorRaw === 'ctr' ? 'middle' : anchorRaw === 'b' ? 'bottom' : anchorRaw === 't' ? 'top' : undefined;
  const lIns = Number(getOrderedAttr(bodyPr, '@_lIns'));
  const tIns = Number(getOrderedAttr(bodyPr, '@_tIns'));
  const rIns = Number(getOrderedAttr(bodyPr, '@_rIns'));
  const bIns = Number(getOrderedAttr(bodyPr, '@_bIns'));

  return {
    ...(anchor ? { anchor } : {}),
    ...(Number.isFinite(lIns) ? { lInsPt: lIns / EMU_PER_PT } : {}),
    ...(Number.isFinite(tIns) ? { tInsPt: tIns / EMU_PER_PT } : {}),
    ...(Number.isFinite(rIns) ? { rInsPt: rIns / EMU_PER_PT } : {}),
    ...(Number.isFinite(bIns) ? { bInsPt: bIns / EMU_PER_PT } : {}),
  };
}

interface LevelStyleDefaults {
  align?: PptxParagraph['align'];
  rtl?: boolean;
  marLPt?: number;
  indentPt?: number;
  spcBefPt?: number;
  spcAftPt?: number;
  lineHeight?: number;
  bullet?: PptxBullet;
  fontSizePt?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  fontFamily?: string;
}

function extractRPrDefaults(
  rPrNode: OrderedNode | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
): Partial<PptxTextRun> {
  if (!rPrNode) return {};
  const tagName = Object.keys(rPrNode).find((k) => k !== ':@');
  const children = tagName && Array.isArray(rPrNode[tagName])
    ? (rPrNode[tagName] as OrderedNode[])
    : [];

  const szRaw = Number(getOrderedAttr(rPrNode, '@_sz'));
  const fontSizePt = Number.isFinite(szRaw) && szRaw > 0 ? szRaw / 100 : undefined;
  const bRaw = getOrderedAttr(rPrNode, '@_b');
  const bold = bRaw === '1' ? true : bRaw === '0' ? false : undefined;
  const iRaw = getOrderedAttr(rPrNode, '@_i');
  const italic = iRaw === '1' ? true : iRaw === '0' ? false : undefined;
  const uRaw = getOrderedAttr(rPrNode, '@_u');
  const underline = uRaw && uRaw !== 'none' ? true : uRaw === 'none' ? false : undefined;
  const strikeRaw = getOrderedAttr(rPrNode, '@_strike');
  const strike = strikeRaw && strikeRaw !== 'noStrike' ? true : strikeRaw === 'noStrike' ? false : undefined;
  const baseRaw = Number(getOrderedAttr(rPrNode, '@_baseline'));
  const baseline: PptxTextRun['baseline'] =
    Number.isFinite(baseRaw) && baseRaw > 0
      ? 'sup'
      : Number.isFinite(baseRaw) && baseRaw < 0
        ? 'sub'
        : undefined;

  const fill = extractFillFromNodes(children, theme, clrMap);
  const color = fill?.type === 'solid' ? fill.color : undefined;

  const latinNode = findFirstOrderedChildNode(children, 'a:latin');
  let fontFamily = latinNode ? getOrderedAttr(latinNode, '@_typeface') : undefined;
  if (fontFamily === '+mj-lt') fontFamily = theme.majorFont;
  else if (fontFamily === '+mn-lt') fontFamily = theme.minorFont;

  return {
    ...(fontSizePt !== undefined ? { fontSizePt } : {}),
    ...(bold !== undefined ? { bold } : {}),
    ...(italic !== undefined ? { italic } : {}),
    ...(underline !== undefined ? { underline } : {}),
    ...(strike !== undefined ? { strike } : {}),
    ...(baseline ? { baseline } : {}),
    ...(color ? { color } : {}),
    ...(fontFamily ? { fontFamily } : {}),
  };
}

function parseSpacingPts(
  container: OrderedNode[],
  tag: 'a:spcBef' | 'a:spcAft',
  baseFontPt: number,
): number | undefined {
  const spcChildren = findOrderedChildren(container, tag)[0];
  if (!spcChildren) return undefined;
  const ptsNode = findFirstOrderedChildNode(spcChildren, 'a:spcPts');
  if (ptsNode) {
    const v = Number(getOrderedAttr(ptsNode, '@_val'));
    if (Number.isFinite(v)) return v / 100;
  }
  const pctNode = findFirstOrderedChildNode(spcChildren, 'a:spcPct');
  if (pctNode) {
    const v = Number(getOrderedAttr(pctNode, '@_val'));
    if (Number.isFinite(v)) return (v / 100000) * baseFontPt;
  }
  return undefined;
}

function extractPPrDefaults(
  pPrNode: OrderedNode | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
): LevelStyleDefaults {
  if (!pPrNode) return {};
  const tagName = Object.keys(pPrNode).find((k) => k !== ':@');
  const children = tagName && Array.isArray(pPrNode[tagName])
    ? (pPrNode[tagName] as OrderedNode[])
    : [];

  const algnRaw = getOrderedAttr(pPrNode, '@_algn');
  const align: PptxParagraph['align'] =
    algnRaw === 'ctr'
      ? 'center'
      : algnRaw === 'r'
        ? 'right'
        : algnRaw === 'just'
          ? 'justify'
          : algnRaw === 'l'
            ? 'left'
            : undefined;

  const rtlRaw = getOrderedAttr(pPrNode, '@_rtl');
  const rtl = rtlRaw === '1' ? true : rtlRaw === '0' ? false : undefined;

  const marLRaw = Number(getOrderedAttr(pPrNode, '@_marL'));
  const marLPt = Number.isFinite(marLRaw) ? marLRaw / EMU_PER_PT : undefined;
  const indentRaw = Number(getOrderedAttr(pPrNode, '@_indent'));
  const indentPt = Number.isFinite(indentRaw) ? indentRaw / EMU_PER_PT : undefined;

  const defRPrNode = findFirstOrderedChildNode(children, 'a:defRPr');
  const rPrDefaults = extractRPrDefaults(defRPrNode, theme, clrMap);
  const baseFont = rPrDefaults.fontSizePt ?? 16;

  const spcBefPt = parseSpacingPts(children, 'a:spcBef', baseFont);
  const spcAftPt = parseSpacingPts(children, 'a:spcAft', baseFont);

  let lineHeight: number | undefined;
  const lnSpc = findOrderedChildren(children, 'a:lnSpc')[0];
  if (lnSpc) {
    const pctNode = findFirstOrderedChildNode(lnSpc, 'a:spcPct');
    if (pctNode) {
      const v = Number(getOrderedAttr(pctNode, '@_val'));
      if (Number.isFinite(v) && v > 0) lineHeight = v / 100000;
    }
  }

  let bullet: PptxBullet | undefined;
  if (findFirstOrderedChildNode(children, 'a:buNone')) {
    bullet = { type: 'none' };
  } else {
    const buChar = findFirstOrderedChildNode(children, 'a:buChar');
    const buAuto = findFirstOrderedChildNode(children, 'a:buAutoNum');
    if (buChar) {
      bullet = { type: 'char', char: getOrderedAttr(buChar, '@_char') || '•' };
    } else if (buAuto) {
      bullet = {
        type: 'autoNum',
        format: getOrderedAttr(buAuto, '@_type') || 'arabicPeriod',
        startAt: Number(getOrderedAttr(buAuto, '@_startAt')) || 1,
      };
    }
  }

  return {
    ...(align ? { align } : {}),
    ...(rtl !== undefined ? { rtl } : {}),
    ...(marLPt !== undefined ? { marLPt } : {}),
    ...(indentPt !== undefined ? { indentPt } : {}),
    ...(spcBefPt !== undefined ? { spcBefPt } : {}),
    ...(spcAftPt !== undefined ? { spcAftPt } : {}),
    ...(lineHeight !== undefined ? { lineHeight } : {}),
    ...(bullet ? { bullet } : {}),
    ...rPrDefaults,
  };
}

function parseLevelStyleMap(
  listStyleChildren: OrderedNode[] | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
): Record<number, LevelStyleDefaults> {
  const map: Record<number, LevelStyleDefaults> = {};
  if (!listStyleChildren) return map;
  const defPPr = findFirstOrderedChildNode(listStyleChildren, 'a:defPPr');
  if (defPPr) {
    map[0] = extractPPrDefaults(defPPr, theme, clrMap);
  }
  for (let lvl = 1; lvl <= 9; lvl++) {
    const node = findFirstOrderedChildNode(listStyleChildren, `a:lvl${lvl}pPr`);
    if (node) {
      map[lvl - 1] = extractPPrDefaults(node, theme, clrMap);
    }
  }
  return map;
}

function mergeStyleDefaults(
  ...layers: (LevelStyleDefaults | undefined)[]
): LevelStyleDefaults {
  const out: LevelStyleDefaults = {};
  for (const layer of layers) {
    if (!layer) continue;
    Object.assign(out, layer);
  }
  return out;
}

function extractRichParagraphs(
  txBodyChildren: OrderedNode[],
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  shapeLstStyle: Record<number, LevelStyleDefaults>,
  layoutLstStyle: Record<number, LevelStyleDefaults>,
  masterLstStyle: Record<number, LevelStyleDefaults>,
  txStyleMap: Record<number, LevelStyleDefaults>,
  isTitleShape: boolean,
): PptxParagraph[] {
  const paragraphs: PptxParagraph[] = [];

  for (const pChildren of findOrderedChildren(txBodyChildren, 'a:p')) {
    const pPrNode = findFirstOrderedChildNode(pChildren, 'a:pPr');
    const lvlRaw = pPrNode ? Number(getOrderedAttr(pPrNode, '@_lvl')) : 0;
    const lvl = Number.isFinite(lvlRaw) && lvlRaw >= 0 ? Math.min(8, lvlRaw) : 0;
    const pPrDefaults = extractPPrDefaults(pPrNode, theme, clrMap);

    const merged = mergeStyleDefaults(
      {
        fontSizePt: isTitleShape ? 32 : 18,
        color: theme.colors.dk1,
        fontFamily: isTitleShape ? theme.majorFont : theme.minorFont,
        align: 'left',
      },
      txStyleMap[lvl],
      masterLstStyle[lvl],
      layoutLstStyle[lvl],
      shapeLstStyle[lvl],
      pPrDefaults,
    );

    const endParaRPr = findFirstOrderedChildNode(pChildren, 'a:endParaRPr');
    const endDefaults = extractRPrDefaults(endParaRPr, theme, clrMap);

    const runs: PptxTextRun[] = [];
    let fullText = '';

    for (const child of pChildren) {
      if ('a:r' in child && Array.isArray(child['a:r'])) {
        const rChildren = child['a:r'] as OrderedNode[];
        const rPrNode = findFirstOrderedChildNode(rChildren, 'a:rPr');
        const rPr = extractRPrDefaults(rPrNode, theme, clrMap);
        const tArr = findOrderedChildren(rChildren, 'a:t')[0];
        const text = tArr ? collectOrderedScalarText(tArr) : '';
        if (text) {
          fullText += text;
          runs.push({
            text,
            fontSizePt: rPr.fontSizePt ?? merged.fontSizePt,
            bold: rPr.bold ?? merged.bold,
            italic: rPr.italic ?? merged.italic,
            underline: rPr.underline ?? merged.underline,
            strike: rPr.strike ?? merged.strike,
            color: rPr.color ?? merged.color,
            fontFamily: rPr.fontFamily ?? merged.fontFamily,
            ...(rPr.baseline ? { baseline: rPr.baseline } : {}),
          });
        }
      } else if ('a:fld' in child && Array.isArray(child['a:fld'])) {
        const fldChildren = child['a:fld'] as OrderedNode[];
        const rPrNode = findFirstOrderedChildNode(fldChildren, 'a:rPr');
        const rPr = extractRPrDefaults(rPrNode, theme, clrMap);
        const tArr = findOrderedChildren(fldChildren, 'a:t')[0];
        const text = tArr ? collectOrderedScalarText(tArr) : '';
        if (text) {
          fullText += text;
          runs.push({
            text,
            fontSizePt: rPr.fontSizePt ?? merged.fontSizePt,
            bold: rPr.bold ?? merged.bold,
            italic: rPr.italic ?? merged.italic,
            underline: rPr.underline ?? merged.underline,
            strike: rPr.strike ?? merged.strike,
            color: rPr.color ?? merged.color,
            fontFamily: rPr.fontFamily ?? merged.fontFamily,
          });
        }
      } else if ('a:br' in child) {
        runs.push({
          text: '\n',
          fontSizePt: endDefaults.fontSizePt ?? merged.fontSizePt,
        });
      }
    }

    const rtl =
      merged.rtl !== undefined
        ? merged.rtl
        : RTL_CHAR_RE.test(fullText)
          ? true
          : undefined;

    paragraphs.push({
      ...(merged.align ? { align: merged.align } : {}),
      ...(rtl !== undefined ? { rtl } : {}),
      ...(merged.marLPt !== undefined ? { marLPt: merged.marLPt } : {}),
      ...(merged.indentPt !== undefined ? { indentPt: merged.indentPt } : {}),
      ...(merged.spcBefPt !== undefined ? { spcBefPt: merged.spcBefPt } : {}),
      ...(merged.spcAftPt !== undefined ? { spcAftPt: merged.spcAftPt } : {}),
      ...(merged.lineHeight !== undefined ? { lineHeight: merged.lineHeight } : {}),
      ...(merged.bullet ? { bullet: merged.bullet } : {}),
      runs,
    });
  }

  return paragraphs;
}

// --- Table Extraction ---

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

function extractTableElementOrdered(
  tblChildren: OrderedNode[],
  box: XfrmBox,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
): Extract<PptxCanvasElement, { kind: 'table' }> | null {
  const tblGrid = findOrderedChildren(tblChildren, 'a:tblGrid')[0];
  const colWidthsPt: number[] = [];
  if (tblGrid) {
    for (const colNode of findOrderedChildNodes(tblGrid, 'a:gridCol')) {
      const w = Number(getOrderedAttr(colNode, '@_w'));
      colWidthsPt.push(Number.isFinite(w) && w > 0 ? w / EMU_PER_PT : 80);
    }
  }

  const rowHeightsPt: number[] = [];
  const rows: PptxTableCell[][] = [];

  for (const trNode of findOrderedChildNodes(tblChildren, 'a:tr')) {
    const hRaw = Number(getOrderedAttr(trNode, '@_h'));
    rowHeightsPt.push(Number.isFinite(hRaw) && hRaw > 0 ? hRaw / EMU_PER_PT : 28);
    const trChildren = Array.isArray(trNode['a:tr']) ? (trNode['a:tr'] as OrderedNode[]) : [];
    const row: PptxTableCell[] = [];

    for (const tcNode of findOrderedChildNodes(trChildren, 'a:tc')) {
      const tcChildren = Array.isArray(tcNode['a:tc']) ? (tcNode['a:tc'] as OrderedNode[]) : [];
      const gridSpanRaw = Number(getOrderedAttr(tcNode, '@_gridSpan'));
      const rowSpanRaw = Number(getOrderedAttr(tcNode, '@_rowSpan'));
      const hMerge = getOrderedAttr(tcNode, '@_hMerge') === '1';
      const vMerge = getOrderedAttr(tcNode, '@_vMerge') === '1';

      const tcPr = findOrderedChildren(tcChildren, 'a:tcPr')[0];
      const tcPrNode = findFirstOrderedChildNode(tcChildren, 'a:tcPr');
      const anchorRaw = tcPrNode ? getOrderedAttr(tcPrNode, '@_anchor') : undefined;
      const vAlign: PptxTableCell['vAlign'] =
        anchorRaw === 'ctr' ? 'middle' : anchorRaw === 'b' ? 'bottom' : anchorRaw === 't' ? 'top' : undefined;

      const fill = tcPr ? extractFillFromNodes(tcPr, theme, clrMap) : undefined;
      let borders: PptxTableCell['borders'];
      if (tcPr) {
        const top = extractStrokeFromLn(findFirstOrderedChildNode(tcPr, 'a:lnT'), theme, clrMap).stroke;
        const right = extractStrokeFromLn(findFirstOrderedChildNode(tcPr, 'a:lnR'), theme, clrMap).stroke;
        const bottom = extractStrokeFromLn(findFirstOrderedChildNode(tcPr, 'a:lnB'), theme, clrMap).stroke;
        const left = extractStrokeFromLn(findFirstOrderedChildNode(tcPr, 'a:lnL'), theme, clrMap).stroke;
        if (top || right || bottom || left) {
          borders = { top, right, bottom, left };
        }
      }

      const txBody = findOrderedChildren(tcChildren, 'a:txBody')[0];
      const paragraphs = txBody
        ? extractRichParagraphs(txBody, theme, clrMap, {}, {}, {}, {}, false)
        : [];

      row.push({
        paragraphs,
        ...(fill ? { fill } : {}),
        ...(borders ? { borders } : {}),
        ...(Number.isFinite(gridSpanRaw) && gridSpanRaw > 1 ? { colSpan: gridSpanRaw } : {}),
        ...(Number.isFinite(rowSpanRaw) && rowSpanRaw > 1 ? { rowSpan: rowSpanRaw } : {}),
        ...(vAlign ? { vAlign } : {}),
        ...(hMerge || vMerge ? { merged: true } : {}),
      });
    }
    rows.push(row);
  }

  // Propagate vMerge upwards if rowSpan wasn't explicitly set on the anchor cell
  for (let r = rows.length - 1; r > 0; r--) {
    for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c]?.merged) {
        // Find nearest non-merged cell above in same column
        let anchorRow = r - 1;
        while (anchorRow >= 0 && rows[anchorRow]?.[c]?.merged) {
          anchorRow--;
        }
        if (anchorRow >= 0 && rows[anchorRow]?.[c]) {
          const spanCount = r - anchorRow + 1;
          const existing = rows[anchorRow][c].rowSpan ?? 1;
          if (spanCount > existing) {
            rows[anchorRow][c].rowSpan = spanCount;
          }
        }
      }
    }
  }

  if (rows.length === 0) return null;
  return {
    kind: 'table',
    xPt: box.xPt,
    yPt: box.yPt,
    wPt: box.wPt,
    hPt: box.hPt,
    colWidthsPt,
    rowHeightsPt,
    rows,
  };
}

// --- Image Helpers ---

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

function extractImageDataOrdered(
  picChildren: OrderedNode[],
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): {
  uri: string;
  alt?: string;
  crop?: { l: number; t: number; r: number; b: number };
} | null {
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

  let crop: { l: number; t: number; r: number; b: number } | undefined;
  const srcRect = blipFill ? findFirstOrderedChildNode(blipFill, 'a:srcRect') : undefined;
  if (srcRect) {
    const l = Math.max(0, (Number(getOrderedAttr(srcRect, '@_l')) || 0) / 1000);
    const t = Math.max(0, (Number(getOrderedAttr(srcRect, '@_t')) || 0) / 1000);
    const r = Math.max(0, (Number(getOrderedAttr(srcRect, '@_r')) || 0) / 1000);
    const b = Math.max(0, (Number(getOrderedAttr(srcRect, '@_b')) || 0) / 1000);
    if (l > 0 || t > 0 || r > 0 || b > 0) {
      crop = { l, t, r, b };
    }
  }

  return { uri, ...(alt ? { alt } : {}), ...(crop ? { crop } : {}) };
}

// --- Placeholder & Layout / Master Resolution ---

interface PlaceholderInfo {
  phType?: string;
  phIdx?: string;
  xfrm?: XfrmBox;
  prstGeom?: string;
  fill?: PptxFill;
  stroke?: PptxStroke;
  bodyPr?: PptxBodyPr;
  lstStyle: Record<number, LevelStyleDefaults>;
}

interface MasterData {
  rels: Map<string, RelEntry>;
  clrMap: Record<string, keyof PptxThemeColors>;
  background?: PptxFill;
  placeholdersByKey: Map<string, PlaceholderInfo>;
  placeholdersByIdx: Map<string, PlaceholderInfo>;
  placeholdersByType: Map<string, PlaceholderInfo>;
  txStyles: {
    titleStyle: Record<number, LevelStyleDefaults>;
    bodyStyle: Record<number, LevelStyleDefaults>;
    otherStyle: Record<number, LevelStyleDefaults>;
  };
  decorativeElements: PptxCanvasElement[];
}

interface LayoutData {
  rels: Map<string, RelEntry>;
  master?: MasterData;
  showMasterSp: boolean;
  clrMap: Record<string, keyof PptxThemeColors>;
  background?: PptxFill;
  placeholdersByKey: Map<string, PlaceholderInfo>;
  placeholdersByIdx: Map<string, PlaceholderInfo>;
  placeholdersByType: Map<string, PlaceholderInfo>;
  decorativeElements: PptxCanvasElement[];
}

function getPhKey(phType?: string, phIdx?: string): string {
  return `${phType ?? ''}:${phIdx ?? ''}`;
}

function findMatchingPlaceholder(
  phType: string | undefined,
  phIdx: string | undefined,
  source: {
    placeholdersByKey: Map<string, PlaceholderInfo>;
    placeholdersByIdx: Map<string, PlaceholderInfo>;
    placeholdersByType: Map<string, PlaceholderInfo>;
  } | undefined,
): PlaceholderInfo | undefined {
  if (!source) return undefined;
  if (phType && phIdx) {
    const exact = source.placeholdersByKey.get(getPhKey(phType, phIdx));
    if (exact) return exact;
  }
  if (phIdx) {
    const byIdx = source.placeholdersByIdx.get(phIdx);
    if (byIdx) return byIdx;
  }
  if (phType) {
    const byType = source.placeholdersByType.get(phType);
    if (byType) return byType;
    if (phType === 'ctrTitle') {
      return source.placeholdersByType.get('title');
    }
    if (phType === 'subTitle') {
      return source.placeholdersByType.get('body');
    }
  }
  return undefined;
}

function extractBackgroundFromCSld(
  cSldChildren: OrderedNode[] | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): PptxFill | undefined {
  if (!cSldChildren) return undefined;
  const bg = findOrderedChildren(cSldChildren, 'p:bg')[0];
  if (!bg) return undefined;
  const bgPr = findOrderedChildren(bg, 'p:bgPr')[0];
  if (bgPr) {
    return extractFillFromNodes(bgPr, theme, clrMap, rels, entries, lookup, budget);
  }
  const bgRef = findOrderedChildren(bg, 'p:bgRef')[0];
  if (bgRef) {
    const color = resolveColorFromNodes(bgRef, theme, clrMap);
    if (color) return { type: 'solid', color };
  }
  return undefined;
}

function extractShapeStyleProps(
  spChildren: OrderedNode[],
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): {
  xfrm?: XfrmBox;
  prstGeom?: string;
  fill?: PptxFill;
  stroke?: PptxStroke;
  bodyPr?: PptxBodyPr;
  lstStyle: Record<number, LevelStyleDefaults>;
  phType?: string;
  phIdx?: string;
} {
  const nvSpPr = findOrderedChildren(spChildren, 'p:nvSpPr')[0];
  const nvPr = nvSpPr ? findOrderedChildren(nvSpPr, 'p:nvPr')[0] : undefined;
  const phNode = nvPr ? findFirstOrderedChildNode(nvPr, 'p:ph') : undefined;
  const phType = phNode ? getOrderedAttr(phNode, '@_type') : undefined;
  const phIdx = phNode ? getOrderedAttr(phNode, '@_idx') : undefined;

  const spPr = findOrderedChildren(spChildren, 'p:spPr')[0];
  let xfrm: XfrmBox | undefined;
  let prstGeom: string | undefined;
  let fill: PptxFill | undefined;
  let stroke: PptxStroke | undefined;

  if (spPr) {
    const xfrmNode = findFirstOrderedChildNode(spPr, 'a:xfrm');
    const xfrmChildren = xfrmNode && Array.isArray(xfrmNode['a:xfrm'])
      ? (xfrmNode['a:xfrm'] as OrderedNode[])
      : undefined;
    xfrm = parseXfrm(xfrmNode, xfrmChildren) ?? undefined;

    const prstGeomNode = findFirstOrderedChildNode(spPr, 'a:prstGeom');
    prstGeom = prstGeomNode ? getOrderedAttr(prstGeomNode, '@_prst') : undefined;

    fill = extractFillFromNodes(spPr, theme, clrMap, rels, entries, lookup, budget);
    const lnNode = findFirstOrderedChildNode(spPr, 'a:ln');
    stroke = extractStrokeFromLn(lnNode, theme, clrMap).stroke;
  }

  // Fallback to p:style fillRef / lnRef if spPr omitted fill/stroke
  const styleChildren = findOrderedChildren(spChildren, 'p:style')[0];
  if (styleChildren) {
    if (!fill) {
      const fillRef = findFirstOrderedChildNode(styleChildren, 'a:fillRef');
      const idx = fillRef ? Number(getOrderedAttr(fillRef, '@_idx')) : 0;
      if (fillRef && idx > 0) {
        const c = resolveColorFromNodes(
          Array.isArray(fillRef['a:fillRef']) ? (fillRef['a:fillRef'] as OrderedNode[]) : [],
          theme,
          clrMap,
        );
        if (c) fill = { type: 'solid', color: c };
      }
    }
    if (!stroke) {
      const lnRef = findFirstOrderedChildNode(styleChildren, 'a:lnRef');
      const idx = lnRef ? Number(getOrderedAttr(lnRef, '@_idx')) : 0;
      if (lnRef && idx > 0) {
        const c = resolveColorFromNodes(
          Array.isArray(lnRef['a:lnRef']) ? (lnRef['a:lnRef'] as OrderedNode[]) : [],
          theme,
          clrMap,
        );
        if (c) stroke = { color: c, widthPt: 1, dash: 'solid' };
      }
    }
  }

  const txBody = findOrderedChildren(spChildren, 'p:txBody')[0];
  const bodyPr = txBody ? extractBodyPr(txBody) : undefined;
  const lstStyleChildren = txBody ? findOrderedChildren(txBody, 'a:lstStyle')[0] : undefined;
  const lstStyle = parseLevelStyleMap(lstStyleChildren, theme, clrMap);

  return { xfrm, prstGeom, fill, stroke, bodyPr, lstStyle, phType, phIdx };
}

function collectSpTreeContentOrdered(
  spTreeChildren: OrderedNode[] | undefined,
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
  blocks: PptxSlideBlock[],
  elements: PptxCanvasElement[],
  titleRef: { title?: string },
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  layout?: LayoutData,
  master?: MasterData,
  transforms: AffineTransform[] = [],
  collectNonPlaceholdersOnly = false,
): void {
  if (!spTreeChildren) return;

  for (const child of spTreeChildren) {
    if ('p:sp' in child && Array.isArray(child['p:sp'])) {
      const spChildren = child['p:sp'] as OrderedNode[];
      const props = extractShapeStyleProps(spChildren, theme, clrMap, rels, entries, lookup, budget);
      const isPlaceholder = props.phType !== undefined || props.phIdx !== undefined;
      if (collectNonPlaceholdersOnly && isPlaceholder) {
        continue;
      }

      const isTitleShape = props.phType === 'title' || props.phType === 'ctrTitle';
      const layoutPh = isPlaceholder
        ? findMatchingPlaceholder(props.phType, props.phIdx, layout)
        : undefined;
      const masterPh = isPlaceholder
        ? findMatchingPlaceholder(props.phType, props.phIdx, master)
        : undefined;

      const txBody = findOrderedChildren(spChildren, 'p:txBody')[0];

      // 1. Legacy blocks extraction (only for actual slide shapes, not decorative master/layout)
      if (!collectNonPlaceholdersOnly && txBody) {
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
      }

      // 2. Canvas element extraction
      const fallbackXfrm: XfrmBox | undefined =
        !props.xfrm && !layoutPh?.xfrm && !masterPh?.xfrm && !collectNonPlaceholdersOnly && txBody
          ? {
              xPt: 48,
              yPt: isTitleShape ? 32 : 112 + (elements.length % 4) * 56,
              wPt: 624,
              hPt: isTitleShape ? 68 : 220,
            }
          : undefined;
      const rawXfrm = props.xfrm ?? layoutPh?.xfrm ?? masterPh?.xfrm ?? fallbackXfrm;
      if (rawXfrm) {
        const box = transforms.length > 0 ? applyAffineList(rawXfrm, transforms) : rawXfrm;
        if (box.wPt > 0 && box.hPt > 0) {
          const txStyleMap = isTitleShape
            ? master?.txStyles.titleStyle ?? {}
            : props.phType === 'body' || props.phType === 'subTitle' || props.phType === 'obj'
              ? master?.txStyles.bodyStyle ?? {}
              : master?.txStyles.otherStyle ?? {};

          const paragraphs = txBody
            ? extractRichParagraphs(
                txBody,
                theme,
                clrMap,
                props.lstStyle,
                layoutPh?.lstStyle ?? {},
                masterPh?.lstStyle ?? {},
                txStyleMap,
                isTitleShape,
              )
            : [];

          elements.push({
            kind: 'shape',
            xPt: box.xPt,
            yPt: box.yPt,
            wPt: box.wPt,
            hPt: box.hPt,
            ...(box.rotDeg !== undefined ? { rotDeg: box.rotDeg } : {}),
            ...(box.flipH ? { flipH: true } : {}),
            ...(box.flipV ? { flipV: true } : {}),
            prstGeom: props.prstGeom ?? layoutPh?.prstGeom ?? masterPh?.prstGeom ?? 'rect',
            fill: props.fill ?? layoutPh?.fill ?? masterPh?.fill ?? { type: 'none' },
            ...((props.stroke ?? layoutPh?.stroke ?? masterPh?.stroke)
              ? { stroke: props.stroke ?? layoutPh?.stroke ?? masterPh?.stroke }
              : {}),
            ...((props.bodyPr ?? layoutPh?.bodyPr ?? masterPh?.bodyPr)
              ? { bodyPr: props.bodyPr ?? layoutPh?.bodyPr ?? masterPh?.bodyPr }
              : {}),
            paragraphs,
          });
        }
      }
    } else if ('p:cxnSp' in child && Array.isArray(child['p:cxnSp'])) {
      if (collectNonPlaceholdersOnly) {
        const cxnChildren = child['p:cxnSp'] as OrderedNode[];
        const nvCxn = findOrderedChildren(cxnChildren, 'p:nvCxnSpPr')[0];
        const nvPr = nvCxn ? findOrderedChildren(nvCxn, 'p:nvPr')[0] : undefined;
        if (nvPr && findFirstOrderedChildNode(nvPr, 'p:ph')) continue;
      }
      const cxnChildren = child['p:cxnSp'] as OrderedNode[];
      const spPr = findOrderedChildren(cxnChildren, 'p:spPr')[0];
      if (spPr) {
        const xfrmNode = findFirstOrderedChildNode(spPr, 'a:xfrm');
        const xfrmChildren = xfrmNode && Array.isArray(xfrmNode['a:xfrm'])
          ? (xfrmNode['a:xfrm'] as OrderedNode[])
          : undefined;
        const rawXfrm = parseXfrm(xfrmNode, xfrmChildren);
        if (rawXfrm && (rawXfrm.wPt > 0 || rawXfrm.hPt > 0)) {
          const box = transforms.length > 0 ? applyAffineList(rawXfrm, transforms) : rawXfrm;
          const lnNode = findFirstOrderedChildNode(spPr, 'a:ln');
          const { stroke, headEnd, tailEnd } = extractStrokeFromLn(lnNode, theme, clrMap);
          elements.push({
            kind: 'connector',
            xPt: box.xPt,
            yPt: box.yPt,
            wPt: box.wPt,
            hPt: box.hPt,
            ...(box.rotDeg !== undefined ? { rotDeg: box.rotDeg } : {}),
            ...(box.flipH ? { flipH: true } : {}),
            ...(box.flipV ? { flipV: true } : {}),
            ...(stroke ? { stroke } : { stroke: { color: theme.colors.dk1, widthPt: 1, dash: 'solid' } }),
            ...(headEnd ? { headEnd } : {}),
            ...(tailEnd ? { tailEnd } : {}),
          });
        }
      }
    } else if ('p:graphicFrame' in child && Array.isArray(child['p:graphicFrame'])) {
      const gfChildren = child['p:graphicFrame'] as OrderedNode[];
      const nvGf = findOrderedChildren(gfChildren, 'p:nvGraphicFramePr')[0];
      const nvPr = nvGf ? findOrderedChildren(nvGf, 'p:nvPr')[0] : undefined;
      const phNode = nvPr ? findFirstOrderedChildNode(nvPr, 'p:ph') : undefined;
      if (collectNonPlaceholdersOnly && phNode) continue;

      const graphic = findOrderedChildren(gfChildren, 'a:graphic')[0];
      const graphicData = graphic ? findOrderedChildren(graphic, 'a:graphicData')[0] : undefined;
      const tbl = graphicData ? findOrderedChildren(graphicData, 'a:tbl')[0] : undefined;
      if (tbl) {
        if (!collectNonPlaceholdersOnly) {
          const tableBlock = extractTableBlockOrdered(tbl);
          if (tableBlock) blocks.push(tableBlock);
        }
        const xfrmNode = findFirstOrderedChildNode(gfChildren, 'p:xfrm');
        const xfrmChildren = xfrmNode && Array.isArray(xfrmNode['p:xfrm'])
          ? (xfrmNode['p:xfrm'] as OrderedNode[])
          : undefined;
        let rawXfrm = parseXfrm(xfrmNode, xfrmChildren);
        if (!rawXfrm && phNode) {
          const phType = getOrderedAttr(phNode, '@_type');
          const phIdx = getOrderedAttr(phNode, '@_idx');
          rawXfrm =
            findMatchingPlaceholder(phType, phIdx, layout)?.xfrm ??
            findMatchingPlaceholder(phType, phIdx, master)?.xfrm ??
            null;
        }
        if (rawXfrm && rawXfrm.wPt > 0 && rawXfrm.hPt > 0) {
          const box = transforms.length > 0 ? applyAffineList(rawXfrm, transforms) : rawXfrm;
          const tblEl = extractTableElementOrdered(tbl, box, theme, clrMap);
          if (tblEl) elements.push(tblEl);
        }
      }
    } else if ('p:pic' in child && Array.isArray(child['p:pic'])) {
      const picChildren = child['p:pic'] as OrderedNode[];
      const nvPicPr = findOrderedChildren(picChildren, 'p:nvPicPr')[0];
      const nvPr = nvPicPr ? findOrderedChildren(nvPicPr, 'p:nvPr')[0] : undefined;
      const phNode = nvPr ? findFirstOrderedChildNode(nvPr, 'p:ph') : undefined;
      if (collectNonPlaceholdersOnly && phNode) continue;

      const imgData = extractImageDataOrdered(picChildren, rels, entries, lookup, budget);
      if (imgData) {
        if (!collectNonPlaceholdersOnly) {
          blocks.push({
            type: 'image',
            uri: imgData.uri,
            ...(imgData.alt ? { alt: imgData.alt } : {}),
          });
        }
        const spPr = findOrderedChildren(picChildren, 'p:spPr')[0];
        const xfrmNode = spPr ? findFirstOrderedChildNode(spPr, 'a:xfrm') : undefined;
        const xfrmChildren = xfrmNode && Array.isArray(xfrmNode['a:xfrm'])
          ? (xfrmNode['a:xfrm'] as OrderedNode[])
          : undefined;
        let rawXfrm = parseXfrm(xfrmNode, xfrmChildren);
        if (!rawXfrm && phNode) {
          const phType = getOrderedAttr(phNode, '@_type');
          const phIdx = getOrderedAttr(phNode, '@_idx');
          rawXfrm =
            findMatchingPlaceholder(phType, phIdx, layout)?.xfrm ??
            findMatchingPlaceholder(phType, phIdx, master)?.xfrm ??
            null;
        }
        if (rawXfrm && rawXfrm.wPt > 0 && rawXfrm.hPt > 0) {
          const box = transforms.length > 0 ? applyAffineList(rawXfrm, transforms) : rawXfrm;
          const lnNode = spPr ? findFirstOrderedChildNode(spPr, 'a:ln') : undefined;
          const { stroke } = extractStrokeFromLn(lnNode, theme, clrMap);
          elements.push({
            kind: 'image',
            xPt: box.xPt,
            yPt: box.yPt,
            wPt: box.wPt,
            hPt: box.hPt,
            ...(box.rotDeg !== undefined ? { rotDeg: box.rotDeg } : {}),
            ...(box.flipH ? { flipH: true } : {}),
            ...(box.flipV ? { flipV: true } : {}),
            uri: imgData.uri,
            ...(imgData.alt ? { alt: imgData.alt } : {}),
            ...(imgData.crop ? { crop: imgData.crop } : {}),
            ...(stroke ? { stroke } : {}),
          });
        }
      }
    } else if ('p:grpSp' in child && Array.isArray(child['p:grpSp'])) {
      const grpChildren = child['p:grpSp'] as OrderedNode[];
      const grpTransform = parseGroupTransform(grpChildren);
      const nextTransforms = grpTransform ? [...transforms, grpTransform] : transforms;
      collectSpTreeContentOrdered(
        grpChildren,
        rels,
        entries,
        lookup,
        budget,
        blocks,
        elements,
        titleRef,
        theme,
        clrMap,
        layout,
        master,
        nextTransforms,
        collectNonPlaceholdersOnly,
      );
    } else if (
      'mc:AlternateContent' in child &&
      Array.isArray(child['mc:AlternateContent'])
    ) {
      const altChildren = child['mc:AlternateContent'] as OrderedNode[];
      const choice = findOrderedChildren(altChildren, 'mc:Choice')[0];
      const fallback = findOrderedChildren(altChildren, 'mc:Fallback')[0];
      const probeBlocks: PptxSlideBlock[] = [];
      const probeElements: PptxCanvasElement[] = [];
      if (choice) {
        collectSpTreeContentOrdered(
          choice,
          rels,
          entries,
          lookup,
          budget,
          probeBlocks,
          probeElements,
          titleRef,
          theme,
          clrMap,
          layout,
          master,
          transforms,
          collectNonPlaceholdersOnly,
        );
      }
      if (probeBlocks.length > 0 || probeElements.length > 0) {
        blocks.push(...probeBlocks);
        elements.push(...probeElements);
      } else if (fallback) {
        collectSpTreeContentOrdered(
          fallback,
          rels,
          entries,
          lookup,
          budget,
          blocks,
          elements,
          titleRef,
          theme,
          clrMap,
          layout,
          master,
          transforms,
          collectNonPlaceholdersOnly,
        );
      }
    }
  }
}

function indexPlaceholders(
  spTree: OrderedNode[] | undefined,
  theme: PptxThemePalette,
  clrMap: Record<string, keyof PptxThemeColors>,
  rels: Map<string, RelEntry>,
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  budget: ImageBudget,
): {
  placeholdersByKey: Map<string, PlaceholderInfo>;
  placeholdersByIdx: Map<string, PlaceholderInfo>;
  placeholdersByType: Map<string, PlaceholderInfo>;
} {
  const placeholdersByKey = new Map<string, PlaceholderInfo>();
  const placeholdersByIdx = new Map<string, PlaceholderInfo>();
  const placeholdersByType = new Map<string, PlaceholderInfo>();
  if (!spTree) {
    return { placeholdersByKey, placeholdersByIdx, placeholdersByType };
  }

  for (const spChildren of findOrderedChildren(spTree, 'p:sp')) {
    const props = extractShapeStyleProps(spChildren, theme, clrMap, rels, entries, lookup, budget);
    if (props.phType === undefined && props.phIdx === undefined) continue;
    const info: PlaceholderInfo = {
      phType: props.phType,
      phIdx: props.phIdx,
      xfrm: props.xfrm,
      prstGeom: props.prstGeom,
      fill: props.fill,
      stroke: props.stroke,
      bodyPr: props.bodyPr,
      lstStyle: props.lstStyle,
    };
    placeholdersByKey.set(getPhKey(props.phType, props.phIdx), info);
    if (props.phIdx && !placeholdersByIdx.has(props.phIdx)) {
      placeholdersByIdx.set(props.phIdx, info);
    }
    if (props.phType && !placeholdersByType.has(props.phType)) {
      placeholdersByType.set(props.phType, info);
    }
  }

  return { placeholdersByKey, placeholdersByIdx, placeholdersByType };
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
  let slideWidthPt = DEFAULT_SLIDE_WIDTH_PT;
  let slideHeightPt = DEFAULT_SLIDE_HEIGHT_PT;
  let aspectRatio = slideWidthPt / slideHeightPt;
  const slidePaths: string[] = [];
  let presRels = new Map<string, RelEntry>();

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
      slideWidthPt = cx / EMU_PER_PT;
      slideHeightPt = cy / EMU_PER_PT;
      aspectRatio = slideWidthPt / slideHeightPt;
    }

    const { relsPath, baseDir } = getRelsPathForPart(presEntry.key);
    presRels = parseRels(entries, lookup, relsPath, baseDir);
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

  const presThemePath = findRelTargetBySuffix(presRels, '/theme') ?? 'ppt/theme/theme1.xml';
  let deckTheme = parseThemeXml(entries, lookup, presThemePath);
  const themeCache = new Map<string, PptxThemePalette>([[presThemePath.toLowerCase(), deckTheme]]);
  const masterCache = new Map<string, MasterData>();
  const layoutCache = new Map<string, LayoutData>();
  const budget: ImageBudget = { usedBytes: 0, cache: new Map() };

  const loadMaster = (masterPath: string): MasterData | undefined => {
    const key = masterPath.toLowerCase();
    if (masterCache.has(key)) return masterCache.get(key);
    const found = getEntryBytes(entries, lookup, masterPath);
    if (!found) return undefined;
    try {
      const doc = orderedXmlParser.parse(strFromU8(found.bytes)) as OrderedNode[];
      const sldMaster = findOrderedChildren(doc, 'p:sldMaster')[0];
      if (!sldMaster) return undefined;
      const { relsPath, baseDir } = getRelsPathForPart(found.key);
      const rels = parseRels(entries, lookup, relsPath, baseDir);

      const themeTarget = findRelTargetBySuffix(rels, '/theme');
      if (themeTarget) {
        const tKey = themeTarget.toLowerCase();
        if (!themeCache.has(tKey)) {
          const parsedTheme = parseThemeXml(entries, lookup, themeTarget);
          themeCache.set(tKey, parsedTheme);
          deckTheme = parsedTheme;
        }
      }
      const theme = themeTarget ? themeCache.get(themeTarget.toLowerCase()) ?? deckTheme : deckTheme;

      const clrMapNode = findFirstOrderedChildNode(sldMaster, 'p:clrMap');
      const clrMap = parseClrMapNode(clrMapNode, DEFAULT_CLR_MAP);

      const cSld = findOrderedChildren(sldMaster, 'p:cSld')[0];
      const spTree = cSld ? findOrderedChildren(cSld, 'p:spTree')[0] : undefined;
      const background = extractBackgroundFromCSld(cSld, theme, clrMap, rels, entries, lookup, budget);
      const phIndex = indexPlaceholders(spTree, theme, clrMap, rels, entries, lookup, budget);

      const txStylesNode = findOrderedChildren(sldMaster, 'p:txStyles')[0];
      const titleStyle = txStylesNode
        ? parseLevelStyleMap(findOrderedChildren(txStylesNode, 'p:titleStyle')[0], theme, clrMap)
        : {};
      const bodyStyle = txStylesNode
        ? parseLevelStyleMap(findOrderedChildren(txStylesNode, 'p:bodyStyle')[0], theme, clrMap)
        : {};
      const otherStyle = txStylesNode
        ? parseLevelStyleMap(findOrderedChildren(txStylesNode, 'p:otherStyle')[0], theme, clrMap)
        : {};

      const decorativeElements: PptxCanvasElement[] = [];
      collectSpTreeContentOrdered(
        spTree,
        rels,
        entries,
        lookup,
        budget,
        [],
        decorativeElements,
        {},
        theme,
        clrMap,
        undefined,
        undefined,
        [],
        true,
      );

      const data: MasterData = {
        rels,
        clrMap,
        background,
        ...phIndex,
        txStyles: { titleStyle, bodyStyle, otherStyle },
        decorativeElements,
      };
      masterCache.set(key, data);
      return data;
    } catch {
      return undefined;
    }
  };

  const loadLayout = (layoutPath: string): LayoutData | undefined => {
    const key = layoutPath.toLowerCase();
    if (layoutCache.has(key)) return layoutCache.get(key);
    const found = getEntryBytes(entries, lookup, layoutPath);
    if (!found) return undefined;
    try {
      const doc = orderedXmlParser.parse(strFromU8(found.bytes)) as OrderedNode[];
      const sldLayoutNode = findFirstOrderedChildNode(doc, 'p:sldLayout');
      const sldLayout = sldLayoutNode && Array.isArray(sldLayoutNode['p:sldLayout'])
        ? (sldLayoutNode['p:sldLayout'] as OrderedNode[])
        : undefined;
      if (!sldLayoutNode || !sldLayout) return undefined;

      const showMasterSp = getOrderedAttr(sldLayoutNode, '@_showMasterSp') !== '0';
      const { relsPath, baseDir } = getRelsPathForPart(found.key);
      const rels = parseRels(entries, lookup, relsPath, baseDir);
      const masterTarget = findRelTargetBySuffix(rels, '/slideMaster');
      const master = masterTarget ? loadMaster(masterTarget) : undefined;

      const clrMapOvr = findOrderedChildren(sldLayout, 'p:clrMapOvr')[0];
      const overrideNode = clrMapOvr ? findFirstOrderedChildNode(clrMapOvr, 'a:overrideClrMapping') : undefined;
      const clrMap = parseClrMapNode(overrideNode, master?.clrMap ?? DEFAULT_CLR_MAP);

      const cSld = findOrderedChildren(sldLayout, 'p:cSld')[0];
      const spTree = cSld ? findOrderedChildren(cSld, 'p:spTree')[0] : undefined;
      const background = extractBackgroundFromCSld(cSld, deckTheme, clrMap, rels, entries, lookup, budget);
      const phIndex = indexPlaceholders(spTree, deckTheme, clrMap, rels, entries, lookup, budget);

      const decorativeElements: PptxCanvasElement[] = [];
      collectSpTreeContentOrdered(
        spTree,
        rels,
        entries,
        lookup,
        budget,
        [],
        decorativeElements,
        {},
        deckTheme,
        clrMap,
        undefined,
        master,
        [],
        true,
      );

      const data: LayoutData = {
        rels,
        master,
        showMasterSp,
        clrMap,
        background,
        ...phIndex,
        decorativeElements,
      };
      layoutCache.set(key, data);
      return data;
    } catch {
      return undefined;
    }
  };

  const slides: PptxSlide[] = slidePaths.map((slidePath, idx) => {
    let slideDoc: OrderedNode[];
    try {
      slideDoc = orderedXmlParser.parse(strFromU8(entries[slidePath])) as OrderedNode[];
    } catch {
      throw new Error(`Unable to parse slide ${idx + 1} XML (file may be corrupt).`);
    }
    const sldNode = findFirstOrderedChildNode(slideDoc, 'p:sld');
    const sld = sldNode && Array.isArray(sldNode['p:sld'])
      ? (sldNode['p:sld'] as OrderedNode[])
      : undefined;
    const showMasterSp = sldNode ? getOrderedAttr(sldNode, '@_showMasterSp') !== '0' : true;
    const cSld = sld ? findOrderedChildren(sld, 'p:cSld')[0] : undefined;
    const spTree = cSld ? findOrderedChildren(cSld, 'p:spTree')[0] : undefined;

    const { relsPath, baseDir } = getRelsPathForPart(slidePath);
    const rels = parseRels(entries, lookup, relsPath, baseDir);
    const layoutTarget = findRelTargetBySuffix(rels, '/slideLayout');
    const layout = layoutTarget ? loadLayout(layoutTarget) : undefined;
    const master = layout?.master;

    const clrMapOvr = sld ? findOrderedChildren(sld, 'p:clrMapOvr')[0] : undefined;
    const overrideNode = clrMapOvr ? findFirstOrderedChildNode(clrMapOvr, 'a:overrideClrMapping') : undefined;
    const clrMap = parseClrMapNode(overrideNode, layout?.clrMap ?? master?.clrMap ?? DEFAULT_CLR_MAP);

    const slideBg = extractBackgroundFromCSld(cSld, deckTheme, clrMap, rels, entries, lookup, budget);
    const background: PptxFill =
      slideBg ?? layout?.background ?? master?.background ?? { type: 'solid', color: '#FFFFFF' };

    const blocks: PptxSlideBlock[] = [];
    const elements: PptxCanvasElement[] = [];

    if (showMasterSp) {
      if (master && layout?.showMasterSp !== false) {
        elements.push(...master.decorativeElements);
      }
      if (layout) {
        elements.push(...layout.decorativeElements);
      }
    }

    const titleRef: { title?: string } = {};
    collectSpTreeContentOrdered(
      spTree,
      rels,
      entries,
      lookup,
      budget,
      blocks,
      elements,
      titleRef,
      deckTheme,
      clrMap,
      layout,
      master,
    );
    const notes = extractNotesText(rels, entries, lookup);

    return {
      index: idx + 1,
      ...(titleRef.title ? { title: titleRef.title } : {}),
      blocks,
      ...(notes ? { notes } : {}),
      background,
      elements,
    };
  });

  return {
    title: deckTitle,
    aspectRatio,
    slideWidthPt,
    slideHeightPt,
    theme: deckTheme,
    slides,
  };
}

// --- ODP Parsing ---

function odpLengthToPt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*(cm|mm|in|pt|px)?$/i);
  if (!m) return undefined;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return undefined;
  const unit = (m[2] ?? 'pt').toLowerCase();
  if (unit === 'cm') return val * 28.3464567;
  if (unit === 'mm') return val * 2.83464567;
  if (unit === 'in') return val * 72;
  if (unit === 'px') return val * 0.75;
  return val;
}

function extractOdpPageSize(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  contentDocNodes: OrderedNode[],
): { slideWidthPt: number; slideHeightPt: number } {
  const tryFindInNodes = (nodes: OrderedNode[]): { w?: number; h?: number } => {
    for (const node of nodes) {
      if ('style:page-layout-properties' in node) {
        const w = odpLengthToPt(getOrderedAttr(node, '@_fo:page-width'));
        const h = odpLengthToPt(getOrderedAttr(node, '@_fo:page-height'));
        if (w && h && w > 0 && h > 0) return { w, h };
      }
      for (const key of Object.keys(node)) {
        if (key === ':@') continue;
        const children = node[key];
        if (Array.isArray(children)) {
          const found = tryFindInNodes(children as OrderedNode[]);
          if (found.w && found.h) return found;
        }
      }
    }
    return {};
  };

  let size = tryFindInNodes(contentDocNodes);
  if (!size.w || !size.h) {
    const stylesEntry = getEntryBytes(entries, lookup, 'styles.xml');
    if (stylesEntry) {
      try {
        const stylesNodes = orderedXmlParser.parse(strFromU8(stylesEntry.bytes)) as OrderedNode[];
        size = tryFindInNodes(stylesNodes);
      } catch {
        // Ignore malformed styles.xml
      }
    }
  }
  return {
    slideWidthPt: size.w ?? DEFAULT_SLIDE_WIDTH_PT,
    slideHeightPt: size.h ?? DEFAULT_SLIDE_HEIGHT_PT,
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
  paragraphs: PptxParagraph[],
  isTitle: boolean,
): void {
  for (const itemChildren of findOrderedChildren(listChildren, 'text:list-item')) {
    for (const child of itemChildren) {
      if ('text:p' in child && Array.isArray(child['text:p'])) {
        const text = normalizeParagraphLines(
          collectOdpTextOrdered(child['text:p'] as OrderedNode[]),
        );
        if (text) {
          blocks.push({ type: 'bullet', text, level });
          paragraphs.push({
            marLPt: level * 18,
            rtl: RTL_CHAR_RE.test(text) ? true : undefined,
            bullet: { type: 'char', char: level > 0 ? '◦' : '•' },
            runs: [{ text, fontSizePt: isTitle ? 28 : 16, color: '#111827' }],
          });
        }
      } else if ('text:h' in child && Array.isArray(child['text:h'])) {
        const text = normalizeParagraphLines(
          collectOdpTextOrdered(child['text:h'] as OrderedNode[]),
        );
        if (text) {
          blocks.push({ type: 'bullet', text, level });
          paragraphs.push({
            marLPt: level * 18,
            rtl: RTL_CHAR_RE.test(text) ? true : undefined,
            bullet: { type: 'char', char: level > 0 ? '◦' : '•' },
            runs: [{ text, fontSizePt: isTitle ? 28 : 16, color: '#111827' }],
          });
        }
      } else if ('text:list' in child && Array.isArray(child['text:list'])) {
        collectOdpListOrdered(
          child['text:list'] as OrderedNode[],
          level + 1,
          blocks,
          paragraphs,
          isTitle,
        );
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
  elements: PptxCanvasElement[],
  titleRef: { title?: string },
): void {
  for (const child of pageChildren) {
    if ('draw:frame' in child && Array.isArray(child['draw:frame'])) {
      const presClass = getOrderedAttr(child, '@_presentation:class');
      const isTitle = presClass === 'title';
      const alt = getOrderedAttr(child, '@_draw:name');
      const xPt = odpLengthToPt(getOrderedAttr(child, '@_svg:x'));
      const yPt = odpLengthToPt(getOrderedAttr(child, '@_svg:y'));
      const wPt = odpLengthToPt(getOrderedAttr(child, '@_svg:width'));
      const hPt = odpLengthToPt(getOrderedAttr(child, '@_svg:height'));
      const hasBox = xPt !== undefined && yPt !== undefined && wPt !== undefined && hPt !== undefined && wPt > 0 && hPt > 0;
      const frameChildren = child['draw:frame'] as OrderedNode[];

      for (const fChild of frameChildren) {
        if ('draw:text-box' in fChild && Array.isArray(fChild['draw:text-box'])) {
          const textBoxChildren = fChild['draw:text-box'] as OrderedNode[];
          const frameParagraphs: PptxParagraph[] = [];
          for (const tbChild of textBoxChildren) {
            if ('text:h' in tbChild && Array.isArray(tbChild['text:h'])) {
              const text = normalizeParagraphLines(
                collectOdpTextOrdered(tbChild['text:h'] as OrderedNode[]),
              );
              if (!text) continue;
              if (isTitle && !titleRef.title) titleRef.title = text;
              blocks.push({ type: 'heading', text });
              frameParagraphs.push({
                rtl: RTL_CHAR_RE.test(text) ? true : undefined,
                runs: [{ text, fontSizePt: 28, bold: true, color: '#111827' }],
              });
            } else if ('text:p' in tbChild && Array.isArray(tbChild['text:p'])) {
              const text = normalizeParagraphLines(
                collectOdpTextOrdered(tbChild['text:p'] as OrderedNode[]),
              );
              if (!text) continue;
              if (isTitle) {
                if (!titleRef.title) titleRef.title = text;
                blocks.push({ type: 'heading', text });
                frameParagraphs.push({
                  rtl: RTL_CHAR_RE.test(text) ? true : undefined,
                  runs: [{ text, fontSizePt: 28, bold: true, color: '#111827' }],
                });
              } else {
                blocks.push({ type: 'paragraph', text });
                frameParagraphs.push({
                  rtl: RTL_CHAR_RE.test(text) ? true : undefined,
                  runs: [{ text, fontSizePt: 16, color: '#111827' }],
                });
              }
            } else if ('text:list' in tbChild && Array.isArray(tbChild['text:list'])) {
              collectOdpListOrdered(
                tbChild['text:list'] as OrderedNode[],
                0,
                blocks,
                frameParagraphs,
                isTitle,
              );
            }
          }
          if (hasBox && frameParagraphs.length > 0) {
            elements.push({
              kind: 'shape',
              xPt,
              yPt,
              wPt,
              hPt,
              prstGeom: 'rect',
              fill: { type: 'none' },
              paragraphs: frameParagraphs,
            });
          }
        } else if ('draw:image' in fChild) {
          const href = getOrderedAttr(fChild, '@_xlink:href');
          if (href && !/^[a-z]+:/i.test(href)) {
            const cleanPath = resolveZipPath('', href);
            const uri = resolveCachedImageUri(cleanPath, entries, lookup, budget);
            if (uri) {
              blocks.push({ type: 'image', uri, ...(alt ? { alt } : {}) });
              if (hasBox) {
                elements.push({
                  kind: 'image',
                  xPt,
                  yPt,
                  wPt,
                  hPt,
                  uri,
                  ...(alt ? { alt } : {}),
                });
              }
            }
          }
        } else if ('table:table' in fChild && Array.isArray(fChild['table:table'])) {
          const tblBlock = extractOdpTableBlockOrdered(
            fChild['table:table'] as OrderedNode[],
          );
          if (tblBlock) {
            blocks.push(tblBlock);
            if (hasBox && tblBlock.type === 'table') {
              const colCount = tblBlock.rows[0]?.length || 1;
              const rowCount = tblBlock.rows.length || 1;
              elements.push({
                kind: 'table',
                xPt,
                yPt,
                wPt,
                hPt,
                colWidthsPt: Array(colCount).fill(wPt / colCount),
                rowHeightsPt: Array(rowCount).fill(hPt / rowCount),
                rows: tblBlock.rows.map((r) =>
                  r.map((cellText) => ({
                    paragraphs: cellText
                      ? [{ runs: [{ text: cellText, fontSizePt: 12, color: '#111827' }] }]
                      : [],
                  })),
                ),
              });
            }
          }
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
        elements,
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

  const { slideWidthPt, slideHeightPt } = extractOdpPageSize(entries, lookup, docNodes);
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
    const elements: PptxCanvasElement[] = [];
    const titleRef: { title?: string } = {};

    collectOdpFrameContentOrdered(
      pageChildren,
      entries,
      lookup,
      budget,
      blocks,
      elements,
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
      background: { type: 'solid', color: '#FFFFFF' },
      elements,
    };
  });

  return {
    title: deckTitle,
    aspectRatio: slideWidthPt / slideHeightPt,
    slideWidthPt,
    slideHeightPt,
    theme: {
      colors: { ...DEFAULT_THEME_COLORS },
      majorFont: DEFAULT_THEME.majorFont,
      minorFont: DEFAULT_THEME.minorFont,
    },
    slides,
  };
}

/**
 * Parses an offline PowerPoint (.pptx, .ppsx) or OpenDocument Presentation (.odp)
 * byte buffer into structured slides, positioned canvas elements, blocks, embedded images, tables, and speaker notes.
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
