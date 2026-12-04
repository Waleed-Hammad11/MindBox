import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { Theme } from '../theme';
import { themeToCssVars } from '../reader/template';

export interface WordHeading {
  id: string;
  level: number;
  text: string;
}

export interface WordRunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  vertAlign?: 'superscript' | 'subscript';
  color?: string;
  highlight?: string;
  fontSizePt?: number;
  fontFamily?: string;
}

export type WordInline =
  | { type: 'text'; text: string; style?: WordRunStyle }
  | { type: 'break' }
  | { type: 'tab' }
  | { type: 'link'; href: string; children: WordInline[] }
  | { type: 'image'; uri: string; alt?: string; widthPx?: number; heightPx?: number }
  | { type: 'imagePlaceholder'; label: string }
  | { type: 'math'; text: string }
  | { type: 'noteRef'; kind: 'footnote' | 'endnote'; id: string };

export interface WordParagraphStyle {
  align?: 'left' | 'center' | 'right' | 'justify';
  rtl?: boolean;
  indentLeftPx?: number;
  indentRightPx?: number;
  firstLinePx?: number;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  lineHeight?: string;
  background?: string;
  borders?: {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
  };
  isQuote?: boolean;
}

export interface WordListInfo {
  numId: string;
  level: number;
  ordered: boolean;
  marker: string;
  indentPx: number;
}

export interface WordTableCell {
  blocks: WordBlock[];
  colspan: number;
  rowspan: number;
  vAlign?: 'top' | 'middle' | 'bottom';
  background?: string;
  widthPct?: number;
  borders?: {
    top?: string;
    bottom?: string;
    left?: string;
    right?: string;
  };
}

export interface WordTableRow {
  isHeader?: boolean;
  cells: WordTableCell[];
}

export type WordBlock =
  | {
      type: 'paragraph';
      headingId?: string;
      headingLevel?: number;
      style?: WordParagraphStyle;
      list?: WordListInfo;
      inlines: WordInline[];
    }
  | {
      type: 'table';
      colWidthsPct?: number[];
      rows: WordTableRow[];
      rtl?: boolean;
    }
  | {
      type: 'pageBreak';
    };

export interface WordNote {
  id: string;
  blocks: WordBlock[];
}

export interface WordDocument {
  title: string;
  format: 'docx' | 'odt' | 'rtf' | 'html';
  headings: WordHeading[];
  blocks: WordBlock[];
  footnotes?: WordNote[];
  endnotes?: WordNote[];
}

export interface BuildWordHtmlOptions {
  paperMode: boolean;
  zoom: number;
  searchQuery?: string;
  anchorId?: string;
}

const MAX_XML_ENTRY_BYTES = 15 * 1024 * 1024;
const MAX_SINGLE_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_DECODED_IMAGE_BYTES = 12 * 1024 * 1024;
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
};

const WORD_HIGHLIGHT_MAP: Record<string, string> = {
  yellow: '#fef08a',
  green: '#bbf7d0',
  cyan: '#a5f3fc',
  magenta: '#f5d0fe',
  blue: '#bfdbfe',
  red: '#fecaca',
  darkBlue: '#93c5fd',
  darkCyan: '#67e8f9',
  darkGreen: '#86efac',
  darkMagenta: '#e879f9',
  darkRed: '#fca5a5',
  darkYellow: '#fde047',
  darkGray: '#cbd5e1',
  lightGray: '#e2e8f0',
  black: '#1e293b',
};

const WIN1256_HIGH: string[] = [
  '\u20AC', '\u067E', '\u201A', '\u0192', '\u201E', '\u2026', '\u2020', '\u2021',
  '\u02C6', '\u2030', '\u0679', '\u2039', '\u0152', '\u0686', '\u0698', '\u0688',
  '\u06AF', '\u2018', '\u2019', '\u201C', '\u201D', '\u2022', '\u2013', '\u2014',
  '\u06A9', '\u2122', '\u0691', '\u203A', '\u0153', '\u200C', '\u200D', '\u06BA',
  '\u00A0', '\u060C', '\u00A2', '\u00A3', '\u00A4', '\u00A5', '\u00A6', '\u00A7',
  '\u00A8', '\u00A9', '\u06BE', '\u00AB', '\u00AC', '\u00AD', '\u00AE', '\u00AF',
  '\u00B0', '\u00B1', '\u00B2', '\u00B3', '\u00B4', '\u00B5', '\u00B6', '\u00B7',
  '\u00B8', '\u00B9', '\u061B', '\u00BB', '\u00BC', '\u00BD', '\u00BE', '\u061F',
  '\u06C1', '\u0621', '\u0622', '\u0623', '\u0624', '\u0625', '\u0626', '\u0627',
  '\u0628', '\u0629', '\u062A', '\u062B', '\u062C', '\u062D', '\u062E', '\u062F',
  '\u0630', '\u0631', '\u0632', '\u0633', '\u0634', '\u0635', '\u0636', '\u0637',
  '\u0638', '\u0639', '\u063A', '\u005B', '\u005C', '\u005D', '\u005E', '\u005F',
  '\u0640', '\u0641', '\u0642', '\u0643', '\u0644', '\u0645', '\u0646', '\u0647',
  '\u0648', '\u0649', '\u064A', '\u064B', '\u064C', '\u064D', '\u064E', '\u064F',
  '\u0650', '\u0651', '\u0652', '\u0653', '\u0654', '\u0655', '\u0076', '\u00D7',
  '\u0656', '\u0657', '\u0658', '\u0659', '\u065A', '\u200E', '\u200F', '\u06D2',
];

const WIN1252_80_9F: string[] = [
  '\u20AC', '\u0081', '\u201A', '\u0192', '\u201E', '\u2026', '\u2020', '\u2021',
  '\u02C6', '\u2030', '\u0160', '\u2039', '\u0152', '\u008D', '\u017D', '\u008F',
  '\u0090', '\u2018', '\u2019', '\u201C', '\u201D', '\u2022', '\u2013', '\u2014',
  '\u02DC', '\u2122', '\u0161', '\u203A', '\u0153', '\u009D', '\u017E', '\u0178',
];

const RTL_CHAR_RE = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function stripTitleExtension(fileName: string, extension?: string): string {
  if (!fileName) return 'Document';
  if (extension && fileName.toLowerCase().endsWith(extension.toLowerCase())) {
    const stripped = fileName.slice(0, fileName.length - extension.length);
    return stripped || fileName;
  }
  return fileName.replace(/\.(docx|doc|odt|rtf)$/i, '') || fileName;
}

function isOle2Binary(bytes: Uint8Array): boolean {
  if (bytes.length < OLE2_MAGIC.length) return false;
  for (let i = 0; i < OLE2_MAGIC.length; i++) {
    if (bytes[i] !== OLE2_MAGIC[i]) return false;
  }
  return true;
}

function isPkzipHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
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
  return lowerPath.startsWith('word/media/') || lowerPath.startsWith('pictures/');
}

function isAllowedWordZipEntry(name: string): boolean {
  const lower = name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (
    lower === 'encryptioninfo' ||
    lower === 'encryptedpackage' ||
    lower === 'mimetype' ||
    lower === 'content.xml' ||
    lower === 'styles.xml' ||
    lower === 'meta-inf/manifest.xml' ||
    lower === '_rels/.rels'
  ) {
    return true;
  }
  if (/^word\/[^/]+\.xml$/.test(lower)) return true;
  if (/^word\/theme\/[^/]+\.xml$/.test(lower)) return true;
  if (/^word\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (isMediaEntryPath(lower)) {
    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.slice(dot) : '';
    return ext in IMAGE_MIME_BY_EXT;
  }
  return false;
}

function unzipWordEntries(bytes: Uint8Array): Record<string, Uint8Array> {
  let totalEstimated = 0;
  const entries = unzipSync(bytes, {
    filter: (file) => {
      const lower = file.name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      if (!isAllowedWordZipEntry(lower)) return false;
      const perEntryLimit = isMediaEntryPath(lower)
        ? MAX_SINGLE_IMAGE_BYTES
        : MAX_XML_ENTRY_BYTES;
      if (file.originalSize > perEntryLimit) {
        throw new ZipLimitError(
          `Entry "${file.name}" exceeds the ${Math.round(perEntryLimit / (1024 * 1024))} MB limit.`,
        );
      }
      totalEstimated += file.originalSize;
      if (totalEstimated > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new ZipLimitError(
          'Document exceeds the 50 MB uncompressed safety limit.',
        );
      }
      return true;
    },
  });

  let actualTotal = 0;
  for (const [name, data] of Object.entries(entries)) {
    const lower = name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const perEntryLimit = isMediaEntryPath(lower)
      ? MAX_SINGLE_IMAGE_BYTES
      : MAX_XML_ENTRY_BYTES;
    if (data.byteLength > perEntryLimit) {
      throw new ZipLimitError(
        `Entry "${name}" exceeds the ${Math.round(perEntryLimit / (1024 * 1024))} MB limit.`,
      );
    }
    actualTotal += data.byteLength;
    if (actualTotal > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new ZipLimitError(
        'Document exceeds the 50 MB uncompressed safety limit.',
      );
    }
  }
  return entries;
}

function findEntryCaseInsensitive(
  entries: Record<string, Uint8Array>,
  targetPath: string,
): Uint8Array | undefined {
  const normalized = targetPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (entries[normalized]) return entries[normalized];
  for (const [key, value] of Object.entries(entries)) {
    if (key.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase() === normalized) {
      return value;
    }
  }
  return undefined;
}

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      chunks.push(String.fromCharCode(...slice));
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
      BASE64_CHARS[(n >> 18) & 63],
      BASE64_CHARS[(n >> 12) & 63],
      i + 1 < bytes.length ? BASE64_CHARS[(n >> 6) & 63] : '=',
      i + 2 < bytes.length ? BASE64_CHARS[n & 63] : '=',
    );
  }
  return out.join('');
}

function safeDecodeUtf8(bytes: Uint8Array): string {
  return strFromU8(bytes);
}

// --- Ordered XML helpers ---

function getOrderedTagName(node: OrderedNode): string | null {
  for (const key of Object.keys(node)) {
    if (key !== ':@' && key !== '#text') return key;
  }
  return null;
}

function getOrderedAttrs(node: OrderedNode): Record<string, string> {
  const raw = node[':@'];
  if (!raw || typeof raw !== 'object') return {};
  return raw as Record<string, string>;
}

function getAttr(attrs: Record<string, string>, name: string): string | undefined {
  return attrs[`@_${name}`] ?? attrs[name];
}

function getOrderedChildren(node: OrderedNode, tagName?: string): OrderedNode[] {
  const tag = tagName ?? getOrderedTagName(node);
  if (!tag) return [];
  const val = node[tag];
  return Array.isArray(val) ? (val as OrderedNode[]) : [];
}

function findOrderedChild(
  children: OrderedNode[],
  tagName: string,
): OrderedNode | undefined {
  return children.find((c) => getOrderedTagName(c) === tagName);
}

function findOrderedChildren(
  children: OrderedNode[],
  tagName: string,
): OrderedNode[] {
  return children.filter((c) => getOrderedTagName(c) === tagName);
}

function extractOrderedText(node: OrderedNode): string {
  const tag = getOrderedTagName(node);
  if (!tag) {
    return typeof node['#text'] === 'string' ? node['#text'] : '';
  }
  const children = getOrderedChildren(node, tag);
  let out = '';
  for (const child of children) {
    out += extractOrderedText(child);
  }
  return out;
}

// --- Color & CSS helpers ---

function normalizeHexColor(val: string | undefined): string | undefined {
  if (!val) return undefined;
  const clean = val.trim().replace(/^#/, '');
  if (clean.toLowerCase() === 'auto' || clean.toLowerCase() === 'none') {
    return undefined;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  return undefined;
}

function applyTintShade(hex: string, tintHex?: string, shadeHex?: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  if (tintHex && /^[0-9a-fA-F]{2}$/.test(tintHex)) {
    const t = parseInt(tintHex, 16) / 255;
    r = Math.round(r + (255 - r) * (1 - t));
    g = Math.round(g + (255 - g) * (1 - t));
    b = Math.round(b + (255 - b) * (1 - t));
  }
  if (shadeHex && /^[0-9a-fA-F]{2}$/.test(shadeHex)) {
    const s = parseInt(shadeHex, 16) / 255;
    r = Math.round(r * s);
    g = Math.round(g * s);
    b = Math.round(b * s);
  }
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseBoolFlag(node: OrderedNode | undefined): boolean | undefined {
  if (!node) return undefined;
  const val = getAttr(getOrderedAttrs(node), 'w:val');
  if (val === undefined) return true;
  return val !== '0' && val.toLowerCase() !== 'false' && val.toLowerCase() !== 'off';
}

function twipsToPx(twipsStr: string | undefined): number | undefined {
  if (!twipsStr) return undefined;
  const n = Number(twipsStr);
  if (!Number.isFinite(n)) return undefined;
  return Math.round((n / 15) * 10) / 10;
}

function twipsToPt(twipsStr: string | undefined): number | undefined {
  if (!twipsStr) return undefined;
  const n = Number(twipsStr);
  if (!Number.isFinite(n)) return undefined;
  return Math.round((n / 20) * 10) / 10;
}

function parseBorderSpec(
  node: OrderedNode | undefined,
  themeColors: Record<string, string>,
): string | undefined {
  if (!node) return undefined;
  const attrs = getOrderedAttrs(node);
  const val = getAttr(attrs, 'w:val');
  if (!val || val === 'none' || val === 'nil') return undefined;
  const szEighths = Number(getAttr(attrs, 'w:sz') ?? '4');
  const px = Math.max(1, Math.round((Number.isFinite(szEighths) ? szEighths : 4) / 6));
  const style =
    val === 'dotted' ? 'dotted' : val === 'dashed' ? 'dashed' : val === 'double' ? 'double' : 'solid';
  const color =
    resolveAttrColor(attrs, 'w:color', 'w:themeColor', 'w:themeTint', 'w:themeShade', themeColors) ??
    '#cbd5e1';
  return `${px}px ${style} ${color}`;
}

function resolveAttrColor(
  attrs: Record<string, string>,
  colorAttr: string,
  themeAttr: string,
  tintAttr: string,
  shadeAttr: string,
  themeColors: Record<string, string>,
): string | undefined {
  const direct = normalizeHexColor(getAttr(attrs, colorAttr));
  if (direct) return direct;
  const themeKey = getAttr(attrs, themeAttr);
  if (!themeKey) return undefined;
  const base = themeColors[themeKey];
  if (!base) return undefined;
  return applyTintShade(base, getAttr(attrs, tintAttr), getAttr(attrs, shadeAttr));
}

// --- OOXML Theme, Styles, Numbering, Rels ---

function parseThemeColors(entries: Record<string, Uint8Array>): Record<string, string> {
  const map: Record<string, string> = {};
  const themeBytes = findEntryCaseInsensitive(entries, 'word/theme/theme1.xml');
  if (!themeBytes) return map;
  try {
    const parsed = xmlParser.parse(safeDecodeUtf8(themeBytes)) as Record<string, unknown>;
    const themeRoot = (parsed['a:theme'] ?? parsed.theme) as Record<string, unknown> | undefined;
    const elements = (themeRoot?.['a:themeElements'] ?? themeRoot?.themeElements) as
      | Record<string, unknown>
      | undefined;
    const clrScheme = (elements?.['a:clrScheme'] ?? elements?.clrScheme) as
      | Record<string, unknown>
      | undefined;
    if (!clrScheme) return map;

    const keys = [
      'dk1', 'lt1', 'dk2', 'lt2',
      'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
      'hlink', 'folHlink',
    ];
    for (const k of keys) {
      const slot = (clrScheme[`a:${k}`] ?? clrScheme[k]) as Record<string, unknown> | undefined;
      if (!slot) continue;
      const srgb = (slot['a:srgbClr'] ?? slot.srgbClr) as Record<string, unknown> | undefined;
      const sys = (slot['a:sysClr'] ?? slot.sysClr) as Record<string, unknown> | undefined;
      const hex = normalizeHexColor(
        (srgb?.['@_val'] as string | undefined) ?? (sys?.['@_lastClr'] as string | undefined),
      );
      if (hex) map[k] = hex;
    }
    if (map.dk1) map.tx1 = map.dk1;
    if (map.lt1) map.bg1 = map.lt1;
    if (map.dk2) map.tx2 = map.dk2;
    if (map.lt2) map.bg2 = map.lt2;
  } catch {
    // Theme XML is optional
  }
  return map;
}

interface ParsedStyleDef {
  styleId: string;
  name?: string;
  type?: string;
  basedOn?: string;
  pStyle: WordParagraphStyle;
  rStyle: WordRunStyle;
  outlineLvl?: number;
  numId?: string;
  ilvl?: number;
  pageBreakBefore?: boolean;
}

interface ParsedStyles {
  docDefaultP: WordParagraphStyle;
  docDefaultR: WordRunStyle;
  byId: Map<string, ParsedStyleDef>;
}

function parseRunPropsNode(
  rPrNode: OrderedNode | undefined,
  themeColors: Record<string, string>,
): WordRunStyle {
  const style: WordRunStyle = {};
  if (!rPrNode) return style;
  const children = getOrderedChildren(rPrNode, 'w:rPr');

  const b = findOrderedChild(children, 'w:b');
  if (b !== undefined) style.bold = parseBoolFlag(b);

  const i = findOrderedChild(children, 'w:i');
  if (i !== undefined) style.italic = parseBoolFlag(i);

  const u = findOrderedChild(children, 'w:u');
  if (u !== undefined) {
    const val = getAttr(getOrderedAttrs(u), 'w:val');
    style.underline = val !== 'none' && val !== '0';
  }

  const strike = findOrderedChild(children, 'w:strike') ?? findOrderedChild(children, 'w:dstrike');
  if (strike !== undefined) style.strike = parseBoolFlag(strike);

  const vert = findOrderedChild(children, 'w:vertAlign');
  if (vert) {
    const val = getAttr(getOrderedAttrs(vert), 'w:val');
    if (val === 'superscript' || val === 'subscript') {
      style.vertAlign = val;
    }
  }

  const colorNode = findOrderedChild(children, 'w:color');
  if (colorNode) {
    const c = resolveAttrColor(
      getOrderedAttrs(colorNode),
      'w:val',
      'w:themeColor',
      'w:themeTint',
      'w:themeShade',
      themeColors,
    );
    if (c) style.color = c;
  }

  const hlNode = findOrderedChild(children, 'w:highlight');
  if (hlNode) {
    const val = getAttr(getOrderedAttrs(hlNode), 'w:val');
    if (val && WORD_HIGHLIGHT_MAP[val]) {
      style.highlight = WORD_HIGHLIGHT_MAP[val];
    }
  } else {
    const shdNode = findOrderedChild(children, 'w:shd');
    if (shdNode) {
      const fill = resolveAttrColor(
        getOrderedAttrs(shdNode),
        'w:fill',
        'w:themeFill',
        'w:themeFillTint',
        'w:themeFillShade',
        themeColors,
      );
      if (fill) style.highlight = fill;
    }
  }

  const szNode = findOrderedChild(children, 'w:sz');
  if (szNode) {
    const halfPt = Number(getAttr(getOrderedAttrs(szNode), 'w:val'));
    if (Number.isFinite(halfPt) && halfPt > 0) {
      style.fontSizePt = Math.round((halfPt / 2) * 10) / 10;
    }
  }

  const fontsNode = findOrderedChild(children, 'w:rFonts');
  if (fontsNode) {
    const attrs = getOrderedAttrs(fontsNode);
    const fam =
      getAttr(attrs, 'w:ascii') ??
      getAttr(attrs, 'w:hAnsi') ??
      getAttr(attrs, 'w:cs');
    if (fam && !fam.startsWith('+')) {
      style.fontFamily = fam.replace(/["'<>]/g, '');
    }
  }

  return style;
}

function parseParagraphPropsNode(
  pPrNode: OrderedNode | undefined,
  themeColors: Record<string, string>,
): {
  pStyle: WordParagraphStyle;
  pStyleId?: string;
  outlineLvl?: number;
  numId?: string;
  ilvl?: number;
  pageBreakBefore?: boolean;
} {
  const pStyle: WordParagraphStyle = {};
  if (!pPrNode) return { pStyle };
  const children = getOrderedChildren(pPrNode, 'w:pPr');

  const pStyleNode = findOrderedChild(children, 'w:pStyle');
  const pStyleId = pStyleNode ? getAttr(getOrderedAttrs(pStyleNode), 'w:val') : undefined;

  const jcNode = findOrderedChild(children, 'w:jc');
  if (jcNode) {
    const val = getAttr(getOrderedAttrs(jcNode), 'w:val');
    if (val === 'center') pStyle.align = 'center';
    else if (val === 'right' || val === 'end') pStyle.align = 'right';
    else if (val === 'both' || val === 'distribute') pStyle.align = 'justify';
    else if (val === 'left' || val === 'start') pStyle.align = 'left';
  }

  const bidiNode = findOrderedChild(children, 'w:bidi');
  if (bidiNode !== undefined) {
    pStyle.rtl = parseBoolFlag(bidiNode);
  }

  const indNode = findOrderedChild(children, 'w:ind');
  if (indNode) {
    const attrs = getOrderedAttrs(indNode);
    const left = twipsToPx(getAttr(attrs, 'w:left') ?? getAttr(attrs, 'w:start'));
    const right = twipsToPx(getAttr(attrs, 'w:right') ?? getAttr(attrs, 'w:end'));
    const firstLine = twipsToPx(getAttr(attrs, 'w:firstLine'));
    const hanging = twipsToPx(getAttr(attrs, 'w:hanging'));
    if (left !== undefined) pStyle.indentLeftPx = left;
    if (right !== undefined) pStyle.indentRightPx = right;
    if (firstLine !== undefined) pStyle.firstLinePx = firstLine;
    else if (hanging !== undefined) pStyle.firstLinePx = -hanging;
  }

  const spacingNode = findOrderedChild(children, 'w:spacing');
  if (spacingNode) {
    const attrs = getOrderedAttrs(spacingNode);
    const before = twipsToPt(getAttr(attrs, 'w:before'));
    const after = twipsToPt(getAttr(attrs, 'w:after'));
    const lineRaw = Number(getAttr(attrs, 'w:line'));
    const lineRule = getAttr(attrs, 'w:lineRule') ?? 'auto';
    if (before !== undefined) pStyle.spaceBeforePt = before;
    if (after !== undefined) pStyle.spaceAfterPt = after;
    if (Number.isFinite(lineRaw) && lineRaw > 0) {
      if (lineRule === 'auto') {
        const ratio = Math.max(1.0, Math.min(3.0, lineRaw / 240));
        pStyle.lineHeight = ratio.toFixed(2);
      } else {
        pStyle.lineHeight = `${Math.round((lineRaw / 20) * 10) / 10}pt`;
      }
    }
  }

  const shdNode = findOrderedChild(children, 'w:shd');
  if (shdNode) {
    const fill = resolveAttrColor(
      getOrderedAttrs(shdNode),
      'w:fill',
      'w:themeFill',
      'w:themeFillTint',
      'w:themeFillShade',
      themeColors,
    );
    if (fill) pStyle.background = fill;
  }

  const pBdrNode = findOrderedChild(children, 'w:pBdr');
  if (pBdrNode) {
    const bChildren = getOrderedChildren(pBdrNode, 'w:pBdr');
    const top = parseBorderSpec(findOrderedChild(bChildren, 'w:top'), themeColors);
    const bottom = parseBorderSpec(findOrderedChild(bChildren, 'w:bottom'), themeColors);
    const left = parseBorderSpec(findOrderedChild(bChildren, 'w:left'), themeColors);
    const right = parseBorderSpec(findOrderedChild(bChildren, 'w:right'), themeColors);
    if (top || bottom || left || right) {
      pStyle.borders = { top, bottom, left, right };
    }
  }

  const outlineNode = findOrderedChild(children, 'w:outlineLvl');
  let outlineLvl: number | undefined;
  if (outlineNode) {
    const lvl = Number(getAttr(getOrderedAttrs(outlineNode), 'w:val'));
    if (Number.isFinite(lvl) && lvl >= 0 && lvl <= 5) {
      outlineLvl = lvl + 1;
    }
  }

  const numPrNode = findOrderedChild(children, 'w:numPr');
  let numId: string | undefined;
  let ilvl: number | undefined;
  if (numPrNode) {
    const nChildren = getOrderedChildren(numPrNode, 'w:numPr');
    const numIdNode = findOrderedChild(nChildren, 'w:numId');
    const ilvlNode = findOrderedChild(nChildren, 'w:ilvl');
    numId = numIdNode ? getAttr(getOrderedAttrs(numIdNode), 'w:val') : undefined;
    const ilvlVal = ilvlNode ? Number(getAttr(getOrderedAttrs(ilvlNode), 'w:val')) : 0;
    ilvl = Number.isFinite(ilvlVal) && ilvlVal >= 0 ? Math.min(8, ilvlVal) : 0;
  }

  const pageBreakBefore = parseBoolFlag(findOrderedChild(children, 'w:pageBreakBefore'));

  return { pStyle, pStyleId, outlineLvl, numId, ilvl, pageBreakBefore };
}

function parseWordStyles(
  entries: Record<string, Uint8Array>,
  themeColors: Record<string, string>,
): ParsedStyles {
  const result: ParsedStyles = {
    docDefaultP: {},
    docDefaultR: {},
    byId: new Map(),
  };
  const stylesBytes = findEntryCaseInsensitive(entries, 'word/styles.xml');
  if (!stylesBytes) return result;

  try {
    const ordered = orderedXmlParser.parse(safeDecodeUtf8(stylesBytes)) as OrderedNode[];
    const root = findOrderedChild(ordered, 'w:styles');
    if (!root) return result;
    const rootChildren = getOrderedChildren(root, 'w:styles');

    const docDefaults = findOrderedChild(rootChildren, 'w:docDefaults');
    if (docDefaults) {
      const ddChildren = getOrderedChildren(docDefaults, 'w:docDefaults');
      const rPrDefault = findOrderedChild(ddChildren, 'w:rPrDefault');
      if (rPrDefault) {
        const rPr = findOrderedChild(getOrderedChildren(rPrDefault, 'w:rPrDefault'), 'w:rPr');
        result.docDefaultR = parseRunPropsNode(rPr, themeColors);
      }
      const pPrDefault = findOrderedChild(ddChildren, 'w:pPrDefault');
      if (pPrDefault) {
        const pPr = findOrderedChild(getOrderedChildren(pPrDefault, 'w:pPrDefault'), 'w:pPr');
        result.docDefaultP = parseParagraphPropsNode(pPr, themeColors).pStyle;
      }
    }

    for (const styleNode of findOrderedChildren(rootChildren, 'w:style')) {
      const attrs = getOrderedAttrs(styleNode);
      const styleId = getAttr(attrs, 'w:styleId');
      if (!styleId) continue;
      const children = getOrderedChildren(styleNode, 'w:style');
      const nameNode = findOrderedChild(children, 'w:name');
      const basedOnNode = findOrderedChild(children, 'w:basedOn');
      const pPrNode = findOrderedChild(children, 'w:pPr');
      const rPrNode = findOrderedChild(children, 'w:rPr');
      const pParsed = parseParagraphPropsNode(pPrNode, themeColors);

      result.byId.set(styleId, {
        styleId,
        type: getAttr(attrs, 'w:type'),
        name: nameNode ? getAttr(getOrderedAttrs(nameNode), 'w:val') : undefined,
        basedOn: basedOnNode ? getAttr(getOrderedAttrs(basedOnNode), 'w:val') : undefined,
        pStyle: pParsed.pStyle,
        rStyle: parseRunPropsNode(rPrNode, themeColors),
        outlineLvl: pParsed.outlineLvl,
        numId: pParsed.numId,
        ilvl: pParsed.ilvl,
        pageBreakBefore: pParsed.pageBreakBefore,
      });
    }
  } catch {
    // Graceful fallback if styles.xml is malformed
  }

  return result;
}

function resolveStyleChain(
  styles: ParsedStyles,
  styleId: string | undefined,
): {
  pStyle: WordParagraphStyle;
  rStyle: WordRunStyle;
  headingLevel?: number;
  numId?: string;
  ilvl?: number;
  pageBreakBefore?: boolean;
  isQuote?: boolean;
} {
  const chain: ParsedStyleDef[] = [];
  const visited = new Set<string>();
  let currId = styleId;
  while (currId && !visited.has(currId)) {
    visited.add(currId);
    const def = styles.byId.get(currId);
    if (!def) break;
    chain.unshift(def);
    currId = def.basedOn;
  }

  const pStyle: WordParagraphStyle = { ...styles.docDefaultP };
  const rStyle: WordRunStyle = { ...styles.docDefaultR };
  let headingLevel: number | undefined;
  let numId: string | undefined;
  let ilvl: number | undefined;
  let pageBreakBefore: boolean | undefined;
  let isQuote = false;

  for (const def of chain) {
    Object.assign(pStyle, def.pStyle);
    if (def.pStyle.borders) {
      pStyle.borders = { ...pStyle.borders, ...def.pStyle.borders };
    }
    Object.assign(rStyle, def.rStyle);
    if (def.outlineLvl !== undefined) headingLevel = def.outlineLvl;
    if (def.numId !== undefined) numId = def.numId;
    if (def.ilvl !== undefined) ilvl = def.ilvl;
    if (def.pageBreakBefore !== undefined) pageBreakBefore = def.pageBreakBefore;

    const label = `${def.styleId} ${def.name ?? ''}`.toLowerCase();
    const hMatch = /\bheading\s*([1-6])\b/.exec(label);
    if (hMatch) {
      headingLevel = Number(hMatch[1]);
    } else if (/^title\b|\btitle$/.test(def.styleId.toLowerCase()) || def.name?.toLowerCase() === 'title') {
      headingLevel = 1;
    } else if (/^subtitle\b/.test(def.styleId.toLowerCase()) || def.name?.toLowerCase() === 'subtitle') {
      headingLevel = 2;
    }
    if (label.includes('quote')) {
      isQuote = true;
    }
  }

  if (isQuote) pStyle.isQuote = true;

  return { pStyle, rStyle, headingLevel, numId, ilvl, pageBreakBefore, isQuote };
}

// --- Numbering ---

interface NumberingLevel {
  numFmt: string;
  lvlText: string;
  start: number;
  indentPx: number;
}

interface NumberingMap {
  nums: Map<string, Map<number, NumberingLevel>>;
}

function parseNumbering(entries: Record<string, Uint8Array>): NumberingMap {
  const nums = new Map<string, Map<number, NumberingLevel>>();
  const numBytes = findEntryCaseInsensitive(entries, 'word/numbering.xml');
  if (!numBytes) return { nums };

  try {
    const ordered = orderedXmlParser.parse(safeDecodeUtf8(numBytes)) as OrderedNode[];
    const root = findOrderedChild(ordered, 'w:numbering');
    if (!root) return { nums };
    const rootChildren = getOrderedChildren(root, 'w:numbering');

    const abstractMap = new Map<string, Map<number, NumberingLevel>>();
    for (const absNode of findOrderedChildren(rootChildren, 'w:abstractNum')) {
      const absId = getAttr(getOrderedAttrs(absNode), 'w:abstractNumId');
      if (!absId) continue;
      const lvls = new Map<number, NumberingLevel>();
      for (const lvlNode of findOrderedChildren(
        getOrderedChildren(absNode, 'w:abstractNum'),
        'w:lvl',
      )) {
        const ilvl = Number(getAttr(getOrderedAttrs(lvlNode), 'w:ilvl') ?? '0');
        if (!Number.isFinite(ilvl)) continue;
        const lChildren = getOrderedChildren(lvlNode, 'w:lvl');
        const fmtNode = findOrderedChild(lChildren, 'w:numFmt');
        const txtNode = findOrderedChild(lChildren, 'w:lvlText');
        const startNode = findOrderedChild(lChildren, 'w:start');
        const pPrNode = findOrderedChild(lChildren, 'w:pPr');
        let indentPx = (ilvl + 1) * 24;
        if (pPrNode) {
          const indNode = findOrderedChild(getOrderedChildren(pPrNode, 'w:pPr'), 'w:ind');
          if (indNode) {
            const left = twipsToPx(getAttr(getOrderedAttrs(indNode), 'w:left'));
            if (left !== undefined && left > 0) indentPx = left;
          }
        }
        lvls.set(ilvl, {
          numFmt: (fmtNode ? getAttr(getOrderedAttrs(fmtNode), 'w:val') : undefined) ?? 'bullet',
          lvlText: (txtNode ? getAttr(getOrderedAttrs(txtNode), 'w:val') : undefined) ?? '•',
          start: Math.max(0, Number(startNode ? getAttr(getOrderedAttrs(startNode), 'w:val') : '1') || 1),
          indentPx,
        });
      }
      abstractMap.set(absId, lvls);
    }

    for (const numNode of findOrderedChildren(rootChildren, 'w:num')) {
      const numId = getAttr(getOrderedAttrs(numNode), 'w:numId');
      if (!numId) continue;
      const nChildren = getOrderedChildren(numNode, 'w:num');
      const absRef = findOrderedChild(nChildren, 'w:abstractNumId');
      const absId = absRef ? getAttr(getOrderedAttrs(absRef), 'w:val') : undefined;
      const baseLvls = absId ? abstractMap.get(absId) : undefined;
      const cloned = new Map<number, NumberingLevel>();
      if (baseLvls) {
        for (const [k, v] of baseLvls.entries()) {
          cloned.set(k, { ...v });
        }
      }
      for (const ov of findOrderedChildren(nChildren, 'w:lvlOverride')) {
        const ilvl = Number(getAttr(getOrderedAttrs(ov), 'w:ilvl') ?? '0');
        const ovChildren = getOrderedChildren(ov, 'w:lvlOverride');
        const startOv = findOrderedChild(ovChildren, 'w:startOverride');
        const existing = cloned.get(ilvl);
        if (existing && startOv) {
          const sv = Number(getAttr(getOrderedAttrs(startOv), 'w:val'));
          if (Number.isFinite(sv)) existing.start = sv;
        }
      }
      nums.set(numId, cloned);
    }
  } catch {
    // Graceful fallback
  }

  return { nums };
}

function toRoman(num: number, upper: boolean): string {
  if (num <= 0 || num >= 4000) return String(num);
  const table: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
    [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
    [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let rem = num;
  let out = '';
  for (const [val, sym] of table) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return upper ? out.toUpperCase() : out;
}

function toAlpha(num: number, upper: boolean): string {
  if (num <= 0) return String(num);
  let n = num;
  let out = '';
  while (n > 0) {
    n--;
    out = String.fromCharCode((upper ? 65 : 97) + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

function toArabicIndic(num: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

function formatNumberValue(num: number, fmt: string): string {
  switch (fmt) {
    case 'lowerLetter':
      return toAlpha(num, false);
    case 'upperLetter':
      return toAlpha(num, true);
    case 'lowerRoman':
      return toRoman(num, false);
    case 'upperRoman':
      return toRoman(num, true);
    case 'arabicIndic':
    case 'hindiNumbers':
      return toArabicIndic(num);
    default:
      return String(num);
  }
}

function normalizeBulletGlyph(raw: string, ilvl: number): string {
  if (!raw || raw.charCodeAt(0) >= 0xf000) {
    if (raw === '\uF0A7') return '▪';
    if (raw === '\uF0D8') return '➢';
    if (raw === '\uF0FC') return '✓';
    return ilvl === 0 ? '•' : ilvl === 1 ? '◦' : '▪';
  }
  if (raw === 'o') return '◦';
  return raw;
}

class ListCounterTracker {
  private counters = new Map<string, number[]>();

  next(numId: string, ilvl: number, numbering: NumberingMap): WordListInfo {
    const lvlDef = numbering.nums.get(numId)?.get(ilvl);
    const numFmt = lvlDef?.numFmt ?? 'bullet';
    const indentPx = lvlDef?.indentPx ?? (ilvl + 1) * 24;

    if (numFmt === 'bullet' || numFmt === 'none') {
      const marker =
        numFmt === 'none'
          ? ''
          : normalizeBulletGlyph(lvlDef?.lvlText ?? '•', ilvl);
      return { numId, level: ilvl, ordered: false, marker, indentPx };
    }

    let arr = this.counters.get(numId);
    if (!arr) {
      arr = [];
      this.counters.set(numId, arr);
    }
    const start = lvlDef?.start ?? 1;
    arr[ilvl] = arr[ilvl] === undefined ? start : arr[ilvl] + 1;
    for (let i = ilvl + 1; i < arr.length; i++) {
      arr[i] = undefined as unknown as number;
    }

    let label = lvlDef?.lvlText ?? `%${ilvl + 1}.`;
    label = label.replace(/%([1-9])/g, (_, idxStr: string) => {
      const idx = Number(idxStr) - 1;
      const val = arr?.[idx] ?? 1;
      const fmt = numbering.nums.get(numId)?.get(idx)?.numFmt ?? numFmt;
      return formatNumberValue(val, fmt);
    });

    return { numId, level: ilvl, ordered: true, marker: label, indentPx };
  }
}

// --- Relationships & Images ---

interface RelEntry {
  id: string;
  target: string;
  type: string;
  external: boolean;
}

function parseRels(entries: Record<string, Uint8Array>, relsPath: string): Map<string, RelEntry> {
  const map = new Map<string, RelEntry>();
  const bytes = findEntryCaseInsensitive(entries, relsPath);
  if (!bytes) return map;
  try {
    const parsed = xmlParser.parse(safeDecodeUtf8(bytes)) as Record<string, unknown>;
    const root = parsed.Relationships as Record<string, unknown> | undefined;
    for (const rel of asArray(root?.Relationship as Record<string, unknown>[])) {
      const id = rel['@_Id'] as string | undefined;
      const target = rel['@_Target'] as string | undefined;
      const type = (rel['@_Type'] as string | undefined) ?? '';
      const mode = (rel['@_TargetMode'] as string | undefined) ?? '';
      if (id && target) {
        map.set(id, {
          id,
          target,
          type,
          external: mode.toLowerCase() === 'external',
        });
      }
    }
  } catch {
    // Ignore malformed rels
  }
  return map;
}

function resolveWordZipTarget(baseDir: string, target: string): string {
  const decoded = decodeURIComponent(target).replace(/\\/g, '/');
  if (decoded.startsWith('/')) {
    return decoded.replace(/^\/+/, '');
  }
  const parts = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const seg of decoded.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

class ImageBudgetCache {
  private usedBytes = 0;
  private cache = new Map<string, string>();

  getDataUri(
    entries: Record<string, Uint8Array>,
    zipPath: string,
  ): { uri?: string; unsupportedExt?: string } {
    const lower = zipPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    const cached = this.cache.get(lower);
    if (cached) return { uri: cached };

    const dot = lower.lastIndexOf('.');
    const ext = dot >= 0 ? lower.slice(dot) : '';
    const mime = IMAGE_MIME_BY_EXT[ext];
    if (!mime) {
      return { unsupportedExt: ext || 'image' };
    }

    const bytes = findEntryCaseInsensitive(entries, lower);
    if (!bytes) return { unsupportedExt: 'missing image' };
    if (bytes.byteLength > MAX_SINGLE_IMAGE_BYTES) {
      return { unsupportedExt: 'oversized image' };
    }
    if (this.usedBytes + bytes.byteLength > MAX_DECODED_IMAGE_BYTES) {
      return { unsupportedExt: 'image budget exceeded' };
    }
    this.usedBytes += bytes.byteLength;
    const uri = `data:${mime};base64,${bytesToBase64(bytes)}`;
    this.cache.set(lower, uri);
    return { uri };
  }
}

// --- OMML Math extraction ---

function extractOmmlText(node: OrderedNode): string {
  const tag = getOrderedTagName(node);
  if (!tag) return typeof node['#text'] === 'string' ? node['#text'] : '';
  const children = getOrderedChildren(node, tag);

  if (tag === 'm:t' || tag === 'w:t') {
    return children.map(extractOmmlText).join('');
  }
  if (tag === 'm:f') {
    const num = findOrderedChild(children, 'm:num');
    const den = findOrderedChild(children, 'm:den');
    return `(${num ? extractOmmlText(num) : ''})/(${den ? extractOmmlText(den) : ''})`;
  }
  if (tag === 'm:sSup') {
    const e = findOrderedChild(children, 'm:e');
    const sup = findOrderedChild(children, 'm:sup');
    return `${e ? extractOmmlText(e) : ''}^(${sup ? extractOmmlText(sup) : ''})`;
  }
  if (tag === 'm:sSub') {
    const e = findOrderedChild(children, 'm:e');
    const sub = findOrderedChild(children, 'm:sub');
    return `${e ? extractOmmlText(e) : ''}_(${sub ? extractOmmlText(sub) : ''})`;
  }
  if (tag === 'm:sSubSup') {
    const e = findOrderedChild(children, 'm:e');
    const sub = findOrderedChild(children, 'm:sub');
    const sup = findOrderedChild(children, 'm:sup');
    return `${e ? extractOmmlText(e) : ''}_(${sub ? extractOmmlText(sub) : ''})^(${sup ? extractOmmlText(sup) : ''})`;
  }
  if (tag === 'm:rad') {
    const deg = findOrderedChild(children, 'm:deg');
    const e = findOrderedChild(children, 'm:e');
    const degTxt = deg ? extractOmmlText(deg).trim() : '';
    return degTxt ? `${degTxt}√(${e ? extractOmmlText(e) : ''})` : `√(${e ? extractOmmlText(e) : ''})`;
  }
  if (tag === 'm:d') {
    const dPr = findOrderedChild(children, 'm:dPr');
    let beg = '(';
    let end = ')';
    if (dPr) {
      const prC = getOrderedChildren(dPr, 'm:dPr');
      const bc = findOrderedChild(prC, 'm:begChr');
      const ec = findOrderedChild(prC, 'm:endChr');
      if (bc) beg = getAttr(getOrderedAttrs(bc), 'm:val') ?? '(';
      if (ec) end = getAttr(getOrderedAttrs(ec), 'm:val') ?? ')';
    }
    const inner = findOrderedChildren(children, 'm:e').map(extractOmmlText).join(', ');
    return `${beg}${inner}${end}`;
  }

  return children
    .filter((c) => getOrderedTagName(c) !== null)
    .map(extractOmmlText)
    .join('');
}

// --- OOXML Paragraph & Table parsing ---

interface DocxParseContext {
  entries: Record<string, Uint8Array>;
  themeColors: Record<string, string>;
  styles: ParsedStyles;
  numbering: NumberingMap;
  rels: Map<string, RelEntry>;
  imageCache: ImageBudgetCache;
  listTracker: ListCounterTracker;
  headings: WordHeading[];
  headingCounter: number;
}

function findBlipEmbedId(node: OrderedNode): {
  rId?: string;
  alt?: string;
  widthPx?: number;
  heightPx?: number;
} {
  let rId: string | undefined;
  let alt: string | undefined;
  let widthPx: number | undefined;
  let heightPx: number | undefined;

  const walk = (n: OrderedNode) => {
    const tag = getOrderedTagName(n);
    if (!tag) return;
    const attrs = getOrderedAttrs(n);
    if (tag === 'a:blip') {
      rId = rId ?? getAttr(attrs, 'r:embed') ?? getAttr(attrs, 'r:link');
    } else if (tag === 'v:imagedata') {
      rId = rId ?? getAttr(attrs, 'r:id') ?? getAttr(attrs, 'o:relid');
    } else if (tag === 'wp:docPr') {
      alt = alt ?? getAttr(attrs, 'descr') ?? getAttr(attrs, 'name');
    } else if (tag === 'wp:extent') {
      const cx = Number(getAttr(attrs, 'cx'));
      const cy = Number(getAttr(attrs, 'cy'));
      if (Number.isFinite(cx) && cx > 0) widthPx = Math.round(cx / 9525);
      if (Number.isFinite(cy) && cy > 0) heightPx = Math.round(cy / 9525);
    }
    for (const child of getOrderedChildren(n, tag)) {
      walk(child);
    }
  };

  walk(node);
  return { rId, alt, widthPx, heightPx };
}

function parseRunChildren(
  runNode: OrderedNode,
  inheritedStyle: WordRunStyle,
  ctx: DocxParseContext,
  inlinesOut: WordInline[],
  pageBreaksOut: { hasPageBreak: boolean },
) {
  const children = getOrderedChildren(runNode, 'w:r');
  const rPrNode = findOrderedChild(children, 'w:rPr');
  const ownStyle = parseRunPropsNode(rPrNode, ctx.themeColors);
  const mergedStyle: WordRunStyle = { ...inheritedStyle, ...ownStyle };

  for (const child of children) {
    const tag = getOrderedTagName(child);
    if (!tag || tag === 'w:rPr') continue;

    if (tag === 'w:t' || tag === 'w:delText') {
      const txt = extractOrderedText(child);
      if (txt) {
        inlinesOut.push({ type: 'text', text: txt, style: mergedStyle });
      }
    } else if (tag === 'w:tab') {
      inlinesOut.push({ type: 'tab' });
    } else if (tag === 'w:br' || tag === 'w:cr') {
      const brType = getAttr(getOrderedAttrs(child), 'w:type');
      if (brType === 'page') {
        pageBreaksOut.hasPageBreak = true;
      } else {
        inlinesOut.push({ type: 'break' });
      }
    } else if (tag === 'w:sym') {
      const ch = getAttr(getOrderedAttrs(child), 'w:char');
      if (ch) {
        const code = parseInt(ch, 16);
        if (Number.isFinite(code)) {
          inlinesOut.push({
            type: 'text',
            text: String.fromCodePoint(code),
            style: mergedStyle,
          });
        }
      }
    } else if (tag === 'w:drawing' || tag === 'w:pict') {
      const info = findBlipEmbedId(child);
      if (info.rId) {
        const rel = ctx.rels.get(info.rId);
        if (rel && !rel.external) {
          const zipPath = resolveWordZipTarget('word', rel.target);
          const resolved = ctx.imageCache.getDataUri(ctx.entries, zipPath);
          if (resolved.uri) {
            inlinesOut.push({
              type: 'image',
              uri: resolved.uri,
              alt: info.alt,
              widthPx: info.widthPx,
              heightPx: info.heightPx,
            });
          } else {
            inlinesOut.push({
              type: 'imagePlaceholder',
              label: `[Unsupported image: ${resolved.unsupportedExt ?? 'embedded'}]`,
            });
          }
        }
      }
    } else if (tag === 'w:footnoteReference') {
      const id = getAttr(getOrderedAttrs(child), 'w:id');
      if (id && Number(id) > 0) {
        inlinesOut.push({ type: 'noteRef', kind: 'footnote', id });
      }
    } else if (tag === 'w:endnoteReference') {
      const id = getAttr(getOrderedAttrs(child), 'w:id');
      if (id && Number(id) > 0) {
        inlinesOut.push({ type: 'noteRef', kind: 'endnote', id });
      }
    } else if (tag === 'mc:AlternateContent') {
      const acChildren = getOrderedChildren(child, 'mc:AlternateContent');
      const choice =
        findOrderedChild(acChildren, 'mc:Choice') ??
        findOrderedChild(acChildren, 'mc:Fallback');
      if (choice) {
        const choiceTag = getOrderedTagName(choice)!;
        for (const sub of getOrderedChildren(choice, choiceTag)) {
          const fakeRun: OrderedNode = { 'w:r': [sub] };
          parseRunChildren(fakeRun, mergedStyle, ctx, inlinesOut, pageBreaksOut);
        }
      }
    }
  }
}

function collectParagraphInlines(
  nodes: OrderedNode[],
  baseRunStyle: WordRunStyle,
  ctx: DocxParseContext,
  inlinesOut: WordInline[],
  pageBreaksOut: { hasPageBreak: boolean },
) {
  for (const node of nodes) {
    const tag = getOrderedTagName(node);
    if (!tag || tag === 'w:pPr' || tag === 'w:del') continue;

    if (tag === 'w:r') {
      parseRunChildren(node, baseRunStyle, ctx, inlinesOut, pageBreaksOut);
    } else if (tag === 'w:hyperlink') {
      const attrs = getOrderedAttrs(node);
      const rId = getAttr(attrs, 'r:id');
      const anchor = getAttr(attrs, 'w:anchor');
      let rawHref: string | undefined;
      if (rId) {
        const rel = ctx.rels.get(rId);
        if (rel?.external) rawHref = rel.target;
      } else if (anchor) {
        rawHref = `#${anchor}`;
      }
      const safeHref = sanitizeHref(rawHref);
      const linkInlines: WordInline[] = [];
      collectParagraphInlines(
        getOrderedChildren(node, 'w:hyperlink'),
        baseRunStyle,
        ctx,
        linkInlines,
        pageBreaksOut,
      );
      if (safeHref && linkInlines.length > 0) {
        inlinesOut.push({ type: 'link', href: safeHref, children: linkInlines });
      } else {
        inlinesOut.push(...linkInlines);
      }
    } else if (tag === 'm:oMath' || tag === 'm:oMathPara') {
      const mathTxt = extractOmmlText(node).trim();
      if (mathTxt) {
        inlinesOut.push({ type: 'math', text: mathTxt });
      }
    } else if (tag === 'w:sdt') {
      const sdtContent = findOrderedChild(
        getOrderedChildren(node, 'w:sdt'),
        'w:sdtContent',
      );
      if (sdtContent) {
        collectParagraphInlines(
          getOrderedChildren(sdtContent, 'w:sdtContent'),
          baseRunStyle,
          ctx,
          inlinesOut,
          pageBreaksOut,
        );
      }
    } else if (tag === 'w:ins' || tag === 'w:smartTag') {
      collectParagraphInlines(
        getOrderedChildren(node, tag),
        baseRunStyle,
        ctx,
        inlinesOut,
        pageBreaksOut,
      );
    } else if (tag === 'mc:AlternateContent') {
      const acChildren = getOrderedChildren(node, 'mc:AlternateContent');
      const branch =
        findOrderedChild(acChildren, 'mc:Choice') ??
        findOrderedChild(acChildren, 'mc:Fallback');
      if (branch) {
        const bTag = getOrderedTagName(branch)!;
        collectParagraphInlines(
          getOrderedChildren(branch, bTag),
          baseRunStyle,
          ctx,
          inlinesOut,
          pageBreaksOut,
        );
      }
    }
  }
}

function inlinesPlainText(inlines: WordInline[]): string {
  let out = '';
  for (const item of inlines) {
    if (item.type === 'text' || item.type === 'math') out += item.text;
    else if (item.type === 'link') out += inlinesPlainText(item.children);
    else if (item.type === 'tab') out += ' ';
  }
  return out;
}

function inferBuiltInHeadingLevel(styleId?: string): number | undefined {
  if (!styleId) return undefined;
  const clean = styleId.trim().toLowerCase();
  if (clean === 'title') return 1;
  if (clean === 'subtitle') return 2;
  const match = /^heading\s*([1-6])$/.exec(clean);
  return match ? Number(match[1]) : undefined;
}

function parseParagraphNode(
  pNode: OrderedNode,
  ctx: DocxParseContext,
  collectHeadings: boolean,
): WordBlock[] {
  const children = getOrderedChildren(pNode, 'w:p');
  const pPrNode = findOrderedChild(children, 'w:pPr');
  const direct = parseParagraphPropsNode(pPrNode, ctx.themeColors);
  const inherited = resolveStyleChain(ctx.styles, direct.pStyleId);

  const mergedPStyle: WordParagraphStyle = {
    ...inherited.pStyle,
    ...direct.pStyle,
  };
  if (inherited.pStyle.borders || direct.pStyle.borders) {
    mergedPStyle.borders = {
      ...inherited.pStyle.borders,
      ...direct.pStyle.borders,
    };
  }

  const inlines: WordInline[] = [];
  const pageBreaksOut = { hasPageBreak: false };
  collectParagraphInlines(children, inherited.rStyle, ctx, inlines, pageBreaksOut);

  const plainText = inlinesPlainText(inlines).trim();
  if (mergedPStyle.rtl === undefined && RTL_CHAR_RE.test(plainText)) {
    mergedPStyle.rtl = true;
  }

  const out: WordBlock[] = [];
  if (direct.pageBreakBefore ?? inherited.pageBreakBefore) {
    out.push({ type: 'pageBreak' });
  }

  const numId = direct.numId ?? inherited.numId;
  const ilvl = direct.ilvl ?? inherited.ilvl ?? 0;
  let listInfo: WordListInfo | undefined;
  if (numId && numId !== '0') {
    listInfo = ctx.listTracker.next(numId, ilvl, ctx.numbering);
  }

  const headingLevel =
    direct.outlineLvl ??
    inherited.headingLevel ??
    inferBuiltInHeadingLevel(direct.pStyleId);
  let headingId: string | undefined;
  if (collectHeadings && headingLevel && headingLevel >= 1 && headingLevel <= 6 && plainText) {
    ctx.headingCounter += 1;
    headingId = `heading-${ctx.headingCounter}`;
    ctx.headings.push({
      id: headingId,
      level: headingLevel,
      text: plainText,
    });
  }

  out.push({
    type: 'paragraph',
    headingId,
    headingLevel,
    style: mergedPStyle,
    list: listInfo,
    inlines,
  });

  if (pageBreaksOut.hasPageBreak) {
    out.push({ type: 'pageBreak' });
  }
  return out;
}

function parseBlockNodes(
  nodes: OrderedNode[],
  ctx: DocxParseContext,
  collectHeadings: boolean,
): WordBlock[] {
  const blocks: WordBlock[] = [];
  for (const node of nodes) {
    const tag = getOrderedTagName(node);
    if (!tag) continue;
    if (tag === 'w:p') {
      blocks.push(...parseParagraphNode(node, ctx, collectHeadings));
    } else if (tag === 'w:tbl') {
      blocks.push(parseTableNode(node, ctx));
    } else if (tag === 'w:sdt') {
      const sdtContent = findOrderedChild(
        getOrderedChildren(node, 'w:sdt'),
        'w:sdtContent',
      );
      if (sdtContent) {
        blocks.push(
          ...parseBlockNodes(
            getOrderedChildren(sdtContent, 'w:sdtContent'),
            ctx,
            collectHeadings,
          ),
        );
      }
    }
  }
  return blocks;
}

function parseTableNode(tblNode: OrderedNode, ctx: DocxParseContext): WordTableRow extends never ? never : WordBlock {
  const children = getOrderedChildren(tblNode, 'w:tbl');
  const tblPr = findOrderedChild(children, 'w:tblPr');
  let defaultBorders: WordTableCell['borders'];
  let rtl = false;
  if (tblPr) {
    const prC = getOrderedChildren(tblPr, 'w:tblPr');
    if (parseBoolFlag(findOrderedChild(prC, 'w:bidiVisual'))) rtl = true;
    const bdrNode = findOrderedChild(prC, 'w:tblBorders');
    if (bdrNode) {
      const bC = getOrderedChildren(bdrNode, 'w:tblBorders');
      defaultBorders = {
        top: parseBorderSpec(findOrderedChild(bC, 'w:top'), ctx.themeColors),
        bottom: parseBorderSpec(findOrderedChild(bC, 'w:bottom'), ctx.themeColors),
        left: parseBorderSpec(findOrderedChild(bC, 'w:left'), ctx.themeColors),
        right: parseBorderSpec(findOrderedChild(bC, 'w:right'), ctx.themeColors),
      };
    }
  }

  let colWidthsPct: number[] | undefined;
  const tblGrid = findOrderedChild(children, 'w:tblGrid');
  if (tblGrid) {
    const rawCols = findOrderedChildren(
      getOrderedChildren(tblGrid, 'w:tblGrid'),
      'w:gridCol',
    ).map((c) => Number(getAttr(getOrderedAttrs(c), 'w:w') ?? '0'));
    const totalW = rawCols.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    if (totalW > 0) {
      colWidthsPct = rawCols.map((w) => Math.round(((w / totalW) * 100) * 10) / 10);
    }
  }

  const rows: WordTableRow[] = [];
  // Track active vMerge anchor cells by logical column index
  const activeVMerge = new Map<number, WordTableCell>();

  for (const trNode of findOrderedChildren(children, 'w:tr')) {
    const trChildren = getOrderedChildren(trNode, 'w:tr');
    const trPr = findOrderedChild(trChildren, 'w:trPr');
    const isHeader = Boolean(
      trPr && findOrderedChild(getOrderedChildren(trPr, 'w:trPr'), 'w:tblHeader'),
    );

    const rowCells: WordTableCell[] = [];
    let colIdx = 0;

    for (const tcNode of findOrderedChildren(trChildren, 'w:tc')) {
      const tcChildren = getOrderedChildren(tcNode, 'w:tc');
      const tcPr = findOrderedChild(tcChildren, 'w:tcPr');

      let colspan = 1;
      let vMergeMode: 'restart' | 'continue' | undefined;
      let vAlign: WordTableCell['vAlign'];
      let background: string | undefined;
      let borders = defaultBorders;

      if (tcPr) {
        const prC = getOrderedChildren(tcPr, 'w:tcPr');
        const gsNode = findOrderedChild(prC, 'w:gridSpan');
        if (gsNode) {
          const gs = Number(getAttr(getOrderedAttrs(gsNode), 'w:val'));
          if (Number.isFinite(gs) && gs > 1) colspan = gs;
        }
        const vmNode = findOrderedChild(prC, 'w:vMerge');
        if (vmNode) {
          const val = getAttr(getOrderedAttrs(vmNode), 'w:val');
          vMergeMode = val === 'restart' ? 'restart' : 'continue';
        }
        const vaNode = findOrderedChild(prC, 'w:vAlign');
        if (vaNode) {
          const val = getAttr(getOrderedAttrs(vaNode), 'w:val');
          if (val === 'center') vAlign = 'middle';
          else if (val === 'bottom') vAlign = 'bottom';
          else if (val === 'top') vAlign = 'top';
        }
        const shdNode = findOrderedChild(prC, 'w:shd');
        if (shdNode) {
          background = resolveAttrColor(
            getOrderedAttrs(shdNode),
            'w:fill',
            'w:themeFill',
            'w:themeFillTint',
            'w:themeFillShade',
            ctx.themeColors,
          );
        }
        const tcBdrNode = findOrderedChild(prC, 'w:tcBorders');
        if (tcBdrNode) {
          const bC = getOrderedChildren(tcBdrNode, 'w:tcBorders');
          borders = {
            top: parseBorderSpec(findOrderedChild(bC, 'w:top'), ctx.themeColors) ?? defaultBorders?.top,
            bottom: parseBorderSpec(findOrderedChild(bC, 'w:bottom'), ctx.themeColors) ?? defaultBorders?.bottom,
            left: parseBorderSpec(findOrderedChild(bC, 'w:left'), ctx.themeColors) ?? defaultBorders?.left,
            right: parseBorderSpec(findOrderedChild(bC, 'w:right'), ctx.themeColors) ?? defaultBorders?.right,
          };
        }
      }

      if (vMergeMode === 'continue') {
        const anchor = activeVMerge.get(colIdx);
        if (anchor) {
          anchor.rowspan += 1;
          colIdx += colspan;
          continue;
        }
      }

      const cellBlocks = parseBlockNodes(tcChildren, ctx, false);
      const cell: WordTableCell = {
        blocks: cellBlocks,
        colspan,
        rowspan: 1,
        vAlign,
        background,
        borders,
      };
      rowCells.push(cell);

      if (vMergeMode === 'restart') {
        activeVMerge.set(colIdx, cell);
      } else {
        activeVMerge.delete(colIdx);
      }
      colIdx += colspan;
    }

    rows.push({ isHeader, cells: rowCells });
  }

  return { type: 'table', colWidthsPct, rows, rtl };
}

function parseNotesXml(
  entries: Record<string, Uint8Array>,
  path: string,
  rootTag: 'w:footnotes' | 'w:endnotes',
  itemTag: 'w:footnote' | 'w:endnote',
  ctx: DocxParseContext,
): WordNote[] {
  const bytes = findEntryCaseInsensitive(entries, path);
  if (!bytes) return [];
  const notes: WordNote[] = [];
  try {
    const ordered = orderedXmlParser.parse(safeDecodeUtf8(bytes)) as OrderedNode[];
    const root = findOrderedChild(ordered, rootTag);
    if (!root) return [];
    for (const item of findOrderedChildren(getOrderedChildren(root, rootTag), itemTag)) {
      const attrs = getOrderedAttrs(item);
      const id = getAttr(attrs, 'w:id');
      const noteType = getAttr(attrs, 'w:type');
      if (!id || Number(id) <= 0 || noteType === 'separator' || noteType === 'continuationSeparator') {
        continue;
      }
      const blocks = parseBlockNodes(getOrderedChildren(item, itemTag), ctx, false);
      if (blocks.length > 0) {
        notes.push({ id, blocks });
      }
    }
  } catch {
    // Ignore malformed notes
  }
  return notes;
}

function parseDocxDocument(
  entries: Record<string, Uint8Array>,
  title: string,
): WordDocument {
  const docBytes = findEntryCaseInsensitive(entries, 'word/document.xml');
  if (!docBytes) {
    throw new Error('Document is missing word/document.xml.');
  }

  const themeColors = parseThemeColors(entries);
  const styles = parseWordStyles(entries, themeColors);
  const numbering = parseNumbering(entries);
  const rels = parseRels(entries, 'word/_rels/document.xml.rels');
  const imageCache = new ImageBudgetCache();

  const ctx: DocxParseContext = {
    entries,
    themeColors,
    styles,
    numbering,
    rels,
    imageCache,
    listTracker: new ListCounterTracker(),
    headings: [],
    headingCounter: 0,
  };

  const ordered = orderedXmlParser.parse(safeDecodeUtf8(docBytes)) as OrderedNode[];
  const docRoot = findOrderedChild(ordered, 'w:document');
  const bodyNode = docRoot
    ? findOrderedChild(getOrderedChildren(docRoot, 'w:document'), 'w:body')
    : undefined;

  if (!bodyNode) {
    throw new Error('Unable to locate document body in word/document.xml.');
  }

  const blocks = parseBlockNodes(getOrderedChildren(bodyNode, 'w:body'), ctx, true);

  const fnRels = parseRels(entries, 'word/_rels/footnotes.xml.rels');
  const footnotes = parseNotesXml(
    entries,
    'word/footnotes.xml',
    'w:footnotes',
    'w:footnote',
    { ...ctx, rels: fnRels.size > 0 ? fnRels : rels },
  );
  const enRels = parseRels(entries, 'word/_rels/endnotes.xml.rels');
  const endnotes = parseNotesXml(
    entries,
    'word/endnotes.xml',
    'w:endnotes',
    'w:endnote',
    { ...ctx, rels: enRels.size > 0 ? enRels : rels },
  );

  return {
    title,
    format: 'docx',
    headings: ctx.headings,
    blocks,
    footnotes: footnotes.length > 0 ? footnotes : undefined,
    endnotes: endnotes.length > 0 ? endnotes : undefined,
  };
}

// --- ODT Parser ---

interface OdtStyleInfo {
  pStyle: WordParagraphStyle;
  rStyle: WordRunStyle;
}

function parseOdtStyles(orderedXml: OrderedNode[]): Map<string, OdtStyleInfo> {
  const map = new Map<string, OdtStyleInfo>();
  const collectFrom = (parent: OrderedNode) => {
    const tag = getOrderedTagName(parent);
    if (!tag) return;
    for (const child of getOrderedChildren(parent, tag)) {
      const cTag = getOrderedTagName(child);
      if (cTag === 'style:style') {
        const attrs = getOrderedAttrs(child);
        const name = getAttr(attrs, 'style:name');
        if (!name) continue;
        const info: OdtStyleInfo = { pStyle: {}, rStyle: {} };
        for (const prop of getOrderedChildren(child, 'style:style')) {
          const pTag = getOrderedTagName(prop);
          const pAttrs = getOrderedAttrs(prop);
          if (pTag === 'style:text-properties') {
            const fw = getAttr(pAttrs, 'fo:font-weight');
            if (fw === 'bold') info.rStyle.bold = true;
            const fs = getAttr(pAttrs, 'fo:font-style');
            if (fs === 'italic') info.rStyle.italic = true;
            const ul = getAttr(pAttrs, 'style:text-underline-style');
            if (ul && ul !== 'none') info.rStyle.underline = true;
            const col = normalizeHexColor(getAttr(pAttrs, 'fo:color'));
            if (col) info.rStyle.color = col;
            const fsz = getAttr(pAttrs, 'fo:font-size');
            if (fsz && fsz.endsWith('pt')) {
              const n = parseFloat(fsz);
              if (Number.isFinite(n)) info.rStyle.fontSizePt = n;
            }
          } else if (pTag === 'style:paragraph-properties') {
            const align = getAttr(pAttrs, 'fo:text-align');
            if (align === 'center') info.pStyle.align = 'center';
            else if (align === 'end' || align === 'right') info.pStyle.align = 'right';
            else if (align === 'justify') info.pStyle.align = 'justify';
            else if (align === 'start' || align === 'left') info.pStyle.align = 'left';
            const wm = getAttr(pAttrs, 'style:writing-mode');
            if (wm && wm.startsWith('rl')) info.pStyle.rtl = true;
          }
        }
        map.set(name, info);
      } else if (
        cTag === 'office:automatic-styles' ||
        cTag === 'office:styles'
      ) {
        collectFrom(child);
      }
    }
  };

  for (const node of orderedXml) {
    collectFrom(node);
  }
  return map;
}

function parseOdtInlines(
  nodes: OrderedNode[],
  styleMap: Map<string, OdtStyleInfo>,
  inheritedRun: WordRunStyle,
  entries: Record<string, Uint8Array>,
  imageCache: ImageBudgetCache,
): WordInline[] {
  const inlines: WordInline[] = [];
  for (const node of nodes) {
    const tag = getOrderedTagName(node);
    if (!tag) {
      const txt = node['#text'];
      if (typeof txt === 'string' && txt.length > 0) {
        inlines.push({ type: 'text', text: txt, style: inheritedRun });
      }
      continue;
    }
    const children = getOrderedChildren(node, tag);
    const attrs = getOrderedAttrs(node);

    if (tag === 'text:span') {
      const sName = getAttr(attrs, 'text:style-name');
      const sInfo = sName ? styleMap.get(sName) : undefined;
      const merged = sInfo ? { ...inheritedRun, ...sInfo.rStyle } : inheritedRun;
      inlines.push(...parseOdtInlines(children, styleMap, merged, entries, imageCache));
    } else if (tag === 'text:a') {
      const safe = sanitizeHref(getAttr(attrs, 'xlink:href'));
      const sub = parseOdtInlines(children, styleMap, inheritedRun, entries, imageCache);
      if (safe && sub.length > 0) {
        inlines.push({ type: 'link', href: safe, children: sub });
      } else {
        inlines.push(...sub);
      }
    } else if (tag === 'text:s') {
      const count = Math.max(1, Math.min(32, Number(getAttr(attrs, 'text:c') ?? '1') || 1));
      inlines.push({ type: 'text', text: ' '.repeat(count), style: inheritedRun });
    } else if (tag === 'text:tab') {
      inlines.push({ type: 'tab' });
    } else if (tag === 'text:line-break') {
      inlines.push({ type: 'break' });
    } else if (tag === 'draw:frame') {
      const imgNode = findOrderedChild(children, 'draw:image');
      if (imgNode) {
        const href = getAttr(getOrderedAttrs(imgNode), 'xlink:href');
        if (href) {
          const resolved = imageCache.getDataUri(entries, href);
          if (resolved.uri) {
            inlines.push({ type: 'image', uri: resolved.uri, alt: getAttr(attrs, 'draw:name') });
          } else {
            inlines.push({
              type: 'imagePlaceholder',
              label: `[Unsupported image: ${resolved.unsupportedExt ?? 'embedded'}]`,
            });
          }
        }
      }
    } else {
      inlines.push(...parseOdtInlines(children, styleMap, inheritedRun, entries, imageCache));
    }
  }
  return inlines;
}

function parseOdtDocument(
  entries: Record<string, Uint8Array>,
  title: string,
): WordDocument {
  const manifestBytes = findEntryCaseInsensitive(entries, 'META-INF/manifest.xml');
  if (manifestBytes) {
    const manifestText = safeDecodeUtf8(manifestBytes);
    if (/encryption-data/i.test(manifestText)) {
      throw new Error('This ODT document is encrypted and cannot be opened in-app.');
    }
  }

  const contentBytes = findEntryCaseInsensitive(entries, 'content.xml');
  if (!contentBytes) {
    throw new Error('ODT document is missing content.xml.');
  }

  const styleMap = new Map<string, OdtStyleInfo>();
  const stylesBytes = findEntryCaseInsensitive(entries, 'styles.xml');
  if (stylesBytes) {
    try {
      const sOrdered = orderedXmlParser.parse(safeDecodeUtf8(stylesBytes)) as OrderedNode[];
      for (const [k, v] of parseOdtStyles(sOrdered)) styleMap.set(k, v);
    } catch {
      // Optional
    }
  }

  const ordered = orderedXmlParser.parse(safeDecodeUtf8(contentBytes)) as OrderedNode[];
  for (const [k, v] of parseOdtStyles(ordered)) styleMap.set(k, v);

  const docContent = findOrderedChild(ordered, 'office:document-content');
  const body = docContent
    ? findOrderedChild(getOrderedChildren(docContent, 'office:document-content'), 'office:body')
    : undefined;
  const textRoot = body
    ? findOrderedChild(getOrderedChildren(body, 'office:body'), 'office:text')
    : undefined;
  if (!textRoot) {
    throw new Error('Unable to locate office:text in ODT content.xml.');
  }

  const imageCache = new ImageBudgetCache();
  const headings: WordHeading[] = [];
  let headingCounter = 0;

  const parseOdtBlocks = (nodes: OrderedNode[], listDepth = -1): WordBlock[] => {
    const out: WordBlock[] = [];
    for (const node of nodes) {
      const tag = getOrderedTagName(node);
      if (!tag) continue;
      const children = getOrderedChildren(node, tag);
      const attrs = getOrderedAttrs(node);

      if (tag === 'text:h' || tag === 'text:p') {
        const sName = getAttr(attrs, 'text:style-name');
        const sInfo = sName ? styleMap.get(sName) : undefined;
        const pStyle: WordParagraphStyle = { ...sInfo?.pStyle };
        const inlines = parseOdtInlines(
          children,
          styleMap,
          sInfo?.rStyle ?? {},
          entries,
          imageCache,
        );
        const plain = inlinesPlainText(inlines).trim();
        if (pStyle.rtl === undefined && RTL_CHAR_RE.test(plain)) {
          pStyle.rtl = true;
        }
        let headingLevel: number | undefined;
        let headingId: string | undefined;
        if (tag === 'text:h') {
          const lvl = Number(getAttr(attrs, 'text:outline-level') ?? '1');
          headingLevel = Math.max(1, Math.min(6, Number.isFinite(lvl) ? lvl : 1));
          if (plain) {
            headingCounter += 1;
            headingId = `heading-${headingCounter}`;
            headings.push({ id: headingId, level: headingLevel, text: plain });
          }
        }
        out.push({
          type: 'paragraph',
          headingId,
          headingLevel,
          style: pStyle,
          list:
            listDepth >= 0
              ? {
                  numId: 'odt',
                  level: listDepth,
                  ordered: false,
                  marker: listDepth === 0 ? '•' : '◦',
                  indentPx: (listDepth + 1) * 24,
                }
              : undefined,
          inlines,
        });
      } else if (tag === 'text:list') {
        for (const item of findOrderedChildren(children, 'text:list-item')) {
          out.push(
            ...parseOdtBlocks(
              getOrderedChildren(item, 'text:list-item'),
              listDepth + 1,
            ),
          );
        }
      } else if (tag === 'table:table') {
        const rows: WordTableRow[] = [];
        for (const tr of findOrderedChildren(children, 'table:table-row')) {
          const cells: WordTableCell[] = [];
          for (const tc of getOrderedChildren(tr, 'table:table-row')) {
            const tcTag = getOrderedTagName(tc);
            if (tcTag !== 'table:table-cell') continue;
            const tcAttrs = getOrderedAttrs(tc);
            const colspan = Math.max(
              1,
              Number(getAttr(tcAttrs, 'table:number-columns-spanned') ?? '1') || 1,
            );
            const rowspan = Math.max(
              1,
              Number(getAttr(tcAttrs, 'table:number-rows-spanned') ?? '1') || 1,
            );
            cells.push({
              blocks: parseOdtBlocks(getOrderedChildren(tc, 'table:table-cell')),
              colspan,
              rowspan,
            });
          }
          rows.push({ cells });
        }
        out.push({ type: 'table', rows });
      }
    }
    return out;
  };

  const blocks = parseOdtBlocks(getOrderedChildren(textRoot, 'office:text'));
  return { title, format: 'odt', headings, blocks };
}

// --- RTF State Machine Parser ---

function decodeRtfHexByte(byteVal: number, useArabic: boolean): string {
  if (byteVal < 0x80) return String.fromCharCode(byteVal);
  if (useArabic) {
    return WIN1256_HIGH[byteVal - 0x80] ?? String.fromCharCode(byteVal);
  }
  if (byteVal <= 0x9f) {
    return WIN1252_80_9F[byteVal - 0x80] ?? String.fromCharCode(byteVal);
  }
  return String.fromCharCode(byteVal);
}

interface RtfState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  fontSizePt?: number;
  align?: WordParagraphStyle['align'];
  rtl: boolean;
  uc: number;
  skipGroup: boolean;
}

const RTF_SKIP_DESTS = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object',
  'header', 'footer', 'headerl', 'headerr', 'headerf',
  'footerl', 'footerr', 'footerf', 'fldinst', 'themedata',
  'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl',
]);

function parseRtfDocument(bytes: Uint8Array, title: string): WordDocument {
  // RTF is 7-bit ASCII control stream
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += String.fromCharCode(bytes[i]);
  }

  let useArabic = /\\ansicpg1256\b|\\fcharset178\b|\\lang1025\b/.test(raw);
  const stack: RtfState[] = [];
  let state: RtfState = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    rtl: false,
    uc: 1,
    skipGroup: false,
  };

  const blocks: WordBlock[] = [];
  let currentInlines: WordInline[] = [];
  let currentPStyle: WordParagraphStyle = {};

  const pushText = (txt: string) => {
    if (!txt || state.skipGroup) return;
    const style: WordRunStyle = {};
    if (state.bold) style.bold = true;
    if (state.italic) style.italic = true;
    if (state.underline) style.underline = true;
    if (state.strike) style.strike = true;
    if (state.fontSizePt) style.fontSizePt = state.fontSizePt;
    currentInlines.push({ type: 'text', text: txt, style });
  };

  const flushParagraph = () => {
    const plain = inlinesPlainText(currentInlines).trim();
    if (currentPStyle.rtl === undefined && (state.rtl || RTL_CHAR_RE.test(plain))) {
      currentPStyle.rtl = true;
    }
    blocks.push({
      type: 'paragraph',
      style: currentPStyle,
      inlines: currentInlines,
    });
    currentInlines = [];
    currentPStyle = { align: state.align, rtl: state.rtl || undefined };
  };

  let i = 0;
  let skipFallbackChars = 0;
  const len = raw.length;

  while (i < len) {
    const ch = raw[i];
    if (ch === '{') {
      stack.push({ ...state });
      i++;
      continue;
    }
    if (ch === '}') {
      state = stack.pop() ?? state;
      skipFallbackChars = 0;
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = raw[i];
      if (next === '\\' || next === '{' || next === '}') {
        if (skipFallbackChars > 0) skipFallbackChars--;
        else pushText(next);
        i++;
        continue;
      }
      if (next === '*') {
        state.skipGroup = true;
        i++;
        continue;
      }
      if (next === '~') {
        pushText('\u00A0');
        i++;
        continue;
      }
      if (next === '_') {
        pushText('-');
        i++;
        continue;
      }
      if (next === "'") {
        const hex = raw.slice(i + 1, i + 3);
        i += 3;
        if (skipFallbackChars > 0) {
          skipFallbackChars--;
        } else if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          pushText(decodeRtfHexByte(parseInt(hex, 16), useArabic));
        }
        continue;
      }

      // Control word
      const wordMatch = /^([a-zA-Z]+)(-?\d+)? ?/.exec(raw.slice(i));
      if (!wordMatch) {
        i++;
        continue;
      }
      const word = wordMatch[1];
      const param = wordMatch[2] !== undefined ? Number(wordMatch[2]) : undefined;
      i += wordMatch[0].length;

      if (RTF_SKIP_DESTS.has(word)) {
        state.skipGroup = true;
        continue;
      }
      if (state.skipGroup) continue;

      switch (word) {
        case 'ansicpg':
          if (param === 1256) useArabic = true;
          break;
        case 'uc':
          if (param !== undefined) state.uc = Math.max(0, param);
          break;
        case 'u':
          if (param !== undefined) {
            const code = param < 0 ? param + 65536 : param;
            pushText(String.fromCodePoint(code));
            skipFallbackChars = state.uc;
          }
          break;
        case 'par':
          flushParagraph();
          break;
        case 'line':
          currentInlines.push({ type: 'break' });
          break;
        case 'tab':
          currentInlines.push({ type: 'tab' });
          break;
        case 'page':
          flushParagraph();
          blocks.push({ type: 'pageBreak' });
          break;
        case 'b':
          state.bold = param !== 0;
          break;
        case 'i':
          state.italic = param !== 0;
          break;
        case 'ul':
          state.underline = param !== 0;
          break;
        case 'ulnone':
          state.underline = false;
          break;
        case 'strike':
          state.strike = param !== 0;
          break;
        case 'fs':
          if (param && param > 0) state.fontSizePt = param / 2;
          break;
        case 'ql':
          state.align = 'left';
          currentPStyle.align = 'left';
          break;
        case 'qc':
          state.align = 'center';
          currentPStyle.align = 'center';
          break;
        case 'qr':
          state.align = 'right';
          currentPStyle.align = 'right';
          break;
        case 'qj':
          state.align = 'justify';
          currentPStyle.align = 'justify';
          break;
        case 'rtlpar':
          state.rtl = true;
          currentPStyle.rtl = true;
          break;
        case 'ltrpar':
          state.rtl = false;
          currentPStyle.rtl = false;
          break;
        case 'emdash':
          pushText('—');
          break;
        case 'endash':
          pushText('–');
          break;
        case 'lquote':
          pushText('‘');
          break;
        case 'rquote':
          pushText('’');
          break;
        case 'ldblquote':
          pushText('“');
          break;
        case 'rdblquote':
          pushText('”');
          break;
        case 'bullet':
          pushText('•');
          break;
        default:
          break;
      }
      continue;
    }

    if (skipFallbackChars > 0) {
      skipFallbackChars--;
      i++;
      continue;
    }

    // Read plain text run
    let end = i + 1;
    while (
      end < len &&
      raw[end] !== '\\' &&
      raw[end] !== '{' &&
      raw[end] !== '}' &&
      raw[end] !== '\r' &&
      raw[end] !== '\n'
    ) {
      end++;
    }
    pushText(raw.slice(i, end));
    i = end;
  }

  if (currentInlines.length > 0 || blocks.length === 0) {
    flushParagraph();
  }

  return { title, format: 'rtf', headings: [], blocks };
}

// --- Sanitized HTML-as-.doc Parser ---

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const n = Number(dec);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

function parseHtmlAsWordDocument(bytes: Uint8Array, title: string): WordDocument {
  const raw = safeDecodeUtf8(bytes);
  // Strip dangerous blocks completely before extracting text blocks
  const cleaned = raw
    .replace(/<(script|style|svg|iframe|object|embed|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const headings: WordHeading[] = [];
  const blocks: WordBlock[] = [];
  let headingCounter = 0;

  const blockRe = /<(h[1-6]|p|li|blockquote|pre|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(cleaned)) !== null) {
    const tag = match[1].toLowerCase();
    const innerText = decodeHtmlEntities(
      match[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''),
    ).trim();
    if (!innerText) continue;

    const rtl = RTL_CHAR_RE.test(innerText) ? true : undefined;
    if (tag.startsWith('h')) {
      const level = Number(tag[1]);
      headingCounter += 1;
      const id = `heading-${headingCounter}`;
      headings.push({ id, level, text: innerText });
      blocks.push({
        type: 'paragraph',
        headingId: id,
        headingLevel: level,
        style: { rtl },
        inlines: [{ type: 'text', text: innerText }],
      });
    } else if (tag === 'li') {
      blocks.push({
        type: 'paragraph',
        style: { rtl },
        list: {
          numId: 'html',
          level: 0,
          ordered: false,
          marker: '•',
          indentPx: 24,
        },
        inlines: [{ type: 'text', text: innerText }],
      });
    } else {
      blocks.push({
        type: 'paragraph',
        style: { rtl, isQuote: tag === 'blockquote' },
        inlines: [{ type: 'text', text: innerText }],
      });
    }
  }

  if (blocks.length === 0) {
    const fallback = decodeHtmlEntities(cleaned.replace(/<[^>]+>/g, ' ')).trim();
    if (fallback) {
      blocks.push({
        type: 'paragraph',
        style: { rtl: RTL_CHAR_RE.test(fallback) ? true : undefined },
        inlines: [{ type: 'text', text: fallback }],
      });
    }
  }

  return { title, format: 'html', headings, blocks };
}

// --- Public Entry Point ---

export function parseWordBuffer(
  bytes: Uint8Array,
  fileName: string,
  extension?: string,
): WordDocument {
  if (!bytes || bytes.length === 0) {
    throw new Error('This document file is empty.');
  }

  const title = stripTitleExtension(fileName, extension);

  if (isOle2Binary(bytes)) {
    throw new Error('Legacy .doc binary format requires an external Word viewer.');
  }

  if (hasPkzipEncryptionFlag(bytes)) {
    throw new Error(
      'This document is password-protected or encrypted and cannot be opened in-app.',
    );
  }

  if (isPkzipHeader(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipWordEntries(bytes);
    } catch (err) {
      if (err instanceof ZipLimitError) throw err;
      throw new Error('Unable to read this document archive. The file may be corrupted.');
    }

    if (
      findEntryCaseInsensitive(entries, 'EncryptionInfo') ||
      findEntryCaseInsensitive(entries, 'EncryptedPackage')
    ) {
      throw new Error(
        'This document is password-protected or encrypted and cannot be opened in-app.',
      );
    }

    const mimetypeBytes = findEntryCaseInsensitive(entries, 'mimetype');
    const mimetype = mimetypeBytes ? safeDecodeUtf8(mimetypeBytes).trim().toLowerCase() : '';
    if (
      mimetype.includes('opendocument.text') ||
      findEntryCaseInsensitive(entries, 'content.xml')
    ) {
      return parseOdtDocument(entries, title);
    }

    if (findEntryCaseInsensitive(entries, 'word/document.xml')) {
      return parseDocxDocument(entries, title);
    }

    throw new Error('Unsupported document archive format.');
  }

  // Sniff text-based formats (RTF or misnamed HTML .doc)
  const head = safeDecodeUtf8(bytes.subarray(0, Math.min(512, bytes.length)))
    .replace(/^\uFEFF/, '')
    .trimStart();
  const headLower = head.toLowerCase();

  if (head.startsWith('{\\rtf')) {
    return parseRtfDocument(bytes, title);
  }

  if (
    headLower.startsWith('<!doctype html') ||
    headLower.startsWith('<html') ||
    (headLower.startsWith('<?xml') && /<html\b/i.test(head))
  ) {
    return parseHtmlAsWordDocument(bytes, title);
  }

  throw new Error('Unrecognized or corrupted Word document format.');
}

// --- HTML Builder & Search Highlighter ---

function renderRunStyleAttr(style: WordRunStyle | undefined, paperMode: boolean): string {
  if (!style) return '';
  const css: string[] = [];
  if (style.bold) css.push('font-weight:700');
  if (style.italic) css.push('font-style:italic');
  if (style.underline && style.strike) css.push('text-decoration:underline line-through');
  else if (style.underline) css.push('text-decoration:underline');
  else if (style.strike) css.push('text-decoration:line-through');
  if (style.color && paperMode) css.push(`color:${style.color}`);
  if (style.highlight) css.push(`background-color:${style.highlight}`);
  if (style.fontSizePt) css.push(`font-size:${style.fontSizePt}pt`);
  if (style.fontFamily) css.push(`font-family:'${escapeHtml(style.fontFamily)}',sans-serif`);
  if (css.length === 0) return '';
  return ` style="${css.join(';')}"`;
}

function renderInlineHtml(inline: WordInline, paperMode: boolean): string {
  switch (inline.type) {
    case 'text': {
      const escaped = escapeHtml(inline.text);
      const styleAttr = renderRunStyleAttr(inline.style, paperMode);
      const inner = styleAttr ? `<span${styleAttr}>${escaped}</span>` : escaped;
      if (inline.style?.vertAlign === 'superscript') return `<sup>${inner}</sup>`;
      if (inline.style?.vertAlign === 'subscript') return `<sub>${inner}</sub>`;
      return inner;
    }
    case 'break':
      return '<br />';
    case 'tab':
      return '<span class="w-tab">&emsp;</span>';
    case 'link': {
      const inner = inline.children.map((c) => renderInlineHtml(c, paperMode)).join('');
      return `<a href="${escapeHtml(inline.href)}" rel="noopener noreferrer">${inner}</a>`;
    }
    case 'image': {
      const dims: string[] = [];
      if (inline.widthPx) dims.push(`max-width:min(100%,${inline.widthPx}px)`);
      const styleAttr = dims.length ? ` style="${dims.join(';')}"` : '';
      return `<img class="w-img" src="${escapeHtml(inline.uri)}" alt="${escapeHtml(inline.alt ?? 'Embedded image')}"${styleAttr} />`;
    }
    case 'imagePlaceholder':
      return `<span class="w-img-placeholder">${escapeHtml(inline.label)}</span>`;
    case 'math':
      return `<span class="w-math">${escapeHtml(inline.text)}</span>`;
    case 'noteRef':
      return `<sup class="w-noteref">[${escapeHtml(inline.id)}]</sup>`;
  }
}

function renderParagraphStyleAttr(
  style: WordParagraphStyle | undefined,
  list: WordListInfo | undefined,
  paperMode: boolean,
): string {
  const css: string[] = [];
  if (style?.align) css.push(`text-align:${style.align}`);
  const left = list ? list.indentPx : style?.indentLeftPx;
  if (left) css.push(`padding-inline-start:${left}px`);
  if (style?.indentRightPx) css.push(`padding-inline-end:${style.indentRightPx}px`);
  if (style?.firstLinePx && !list) css.push(`text-indent:${style.firstLinePx}px`);
  if (style?.spaceBeforePt !== undefined) css.push(`margin-top:${style.spaceBeforePt}pt`);
  if (style?.spaceAfterPt !== undefined) css.push(`margin-bottom:${style.spaceAfterPt}pt`);
  if (style?.lineHeight) css.push(`line-height:${style.lineHeight}`);
  if (style?.background && paperMode) css.push(`background-color:${style.background}`);
  if (style?.borders) {
    if (style.borders.top) css.push(`border-top:${style.borders.top}`);
    if (style.borders.bottom) css.push(`border-bottom:${style.borders.bottom}`);
    if (style.borders.left) css.push(`border-left:${style.borders.left}`);
    if (style.borders.right) css.push(`border-right:${style.borders.right}`);
  }
  return css.length > 0 ? ` style="${css.join(';')}"` : '';
}

function renderBlockHtml(
  block: WordBlock,
  paperMode: boolean,
  anchorId?: string,
): string {
  if (block.type === 'pageBreak') {
    return '<div class="w-page-break" aria-hidden="true"><span>Page Break</span></div>';
  }

  if (block.type === 'table') {
    const dirAttr = block.rtl ? ' dir="rtl"' : '';
    const colgroup = block.colWidthsPct
      ? `<colgroup>${block.colWidthsPct.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>`
      : '';
    const rowsHtml = block.rows
      .map((row) => {
        const cellTag = row.isHeader ? 'th' : 'td';
        const cellsHtml = row.cells
          .map((cell) => {
            const attrs: string[] = [];
            if (cell.colspan > 1) attrs.push(`colspan="${cell.colspan}"`);
            if (cell.rowspan > 1) attrs.push(`rowspan="${cell.rowspan}"`);
            const css: string[] = [];
            if (cell.vAlign) css.push(`vertical-align:${cell.vAlign}`);
            if (cell.background && paperMode) css.push(`background-color:${cell.background}`);
            if (cell.borders?.top) css.push(`border-top:${cell.borders.top}`);
            if (cell.borders?.bottom) css.push(`border-bottom:${cell.borders.bottom}`);
            if (cell.borders?.left) css.push(`border-left:${cell.borders.left}`);
            if (cell.borders?.right) css.push(`border-right:${cell.borders.right}`);
            if (css.length > 0) attrs.push(`style="${css.join(';')}"`);
            const inner =
              cell.blocks.map((b) => renderBlockHtml(b, paperMode)).join('') || '&nbsp;';
            return `<${cellTag}${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner}</${cellTag}>`;
          })
          .join('');
        return `<tr>${cellsHtml}</tr>`;
      })
      .join('');
    return `<div class="w-table-wrap"><table class="w-table"${dirAttr}>${colgroup}<tbody>${rowsHtml}</tbody></table></div>`;
  }

  const inner = block.inlines.map((i) => renderInlineHtml(i, paperMode)).join('') || '&nbsp;';
  const dirAttr = block.style?.rtl ? ' dir="rtl"' : ' dir="auto"';
  const styleAttr = renderParagraphStyleAttr(block.style, block.list, paperMode);

  if (block.headingLevel && block.headingLevel >= 1 && block.headingLevel <= 6) {
    const tag = `h${block.headingLevel}`;
    const idAttr = block.headingId ? ` id="${escapeHtml(block.headingId)}"` : '';
    const isTarget = Boolean(anchorId && block.headingId === anchorId);
    const clsAttr = isTarget ? ' class="anchor-target"' : '';
    return `<${tag}${idAttr}${clsAttr}${dirAttr}${styleAttr}>${inner}</${tag}>`;
  }

  if (block.list) {
    const marker = block.list.marker
      ? `<span class="w-list-marker">${escapeHtml(block.list.marker)}</span>`
      : '';
    return `<div class="w-list-item"${dirAttr}${styleAttr}>${marker}<div class="w-list-body">${inner}</div></div>`;
  }

  if (block.style?.isQuote) {
    return `<blockquote class="w-quote"${dirAttr}${styleAttr}>${inner}</blockquote>`;
  }

  return `<p${dirAttr}${styleAttr}>${inner}</p>`;
}

function highlightHtmlTextNodes(
  html: string,
  query: string,
): { html: string; matchCount: number } {
  const needle = query.trim();
  if (!needle) return { html, matchCount: 0 };

  const escapedNeedle = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escapedNeedle, 'gi');
  let matchCount = 0;

  // Split around HTML tags so we never touch tag names or attributes
  const parts = html.split(/(<[^>]+>)/g);
  const out = parts
    .map((part) => {
      if (part.startsWith('<')) return part;
      return part.replace(re, (m) => {
        matchCount += 1;
        return `<mark class="find-hit">${m}</mark>`;
      });
    })
    .join('');

  return { html: out, matchCount };
}

export function buildWordDocumentHtml(
  doc: WordDocument,
  theme: Theme,
  options: BuildWordHtmlOptions,
): { html: string; matchCount: number } {
  const { paperMode, zoom, searchQuery, anchorId } = options;
  const clampedZoom = Math.max(0.5, Math.min(2.5, zoom || 1));
  const baseFontPx = Math.round(15 * clampedZoom * 10) / 10;

  const themeVars = themeToCssVars(theme);
  const varsCss = Object.entries(themeVars)
    .map(([k, v]) => `${k}:${v};`)
    .join('');

  const bodyBlocksHtml = doc.blocks
    .map((b) => renderBlockHtml(b, paperMode, anchorId))
    .join('\n');

  const renderNotesSection = (label: string, notes?: WordNote[]) => {
    if (!notes || notes.length === 0) return '';
    const items = notes
      .map(
        (n) =>
          `<div class="w-note-item"><span class="w-note-id">[${escapeHtml(n.id)}]</span><div class="w-note-body">${n.blocks.map((b) => renderBlockHtml(b, paperMode)).join('')}</div></div>`,
      )
      .join('');
    return `<section class="w-notes-section"><h3>${escapeHtml(label)}</h3>${items}</section>`;
  };

  const rawContent =
    bodyBlocksHtml +
    renderNotesSection('Footnotes', doc.footnotes) +
    renderNotesSection('Endnotes', doc.endnotes);

  const highlighted = searchQuery
    ? highlightHtmlTextNodes(rawContent, searchQuery)
    : { html: rawContent, matchCount: 0 };

  const paletteCss = paperMode
    ? `
      body { background: #eef0f4; color: #1a1d23; }
      .doc-page {
        background: #ffffff;
        color: #1a1d23;
        box-shadow: 0 2px 14px rgba(15, 23, 42, 0.10);
        border: 1px solid #e2e8f0;
      }
      a { color: #2563eb; }
      .w-table th, .w-table td { border: 1px solid #cbd5e1; }
      .w-table th { background: #f8fafc; }
      .w-quote { border-inline-start: 3px solid #94a3b8; background: #f8fafc; }
      .w-page-break { border-top: 1px dashed #cbd5e1; color: #64748b; }
      .w-page-break span { background: #ffffff; }
      .w-math { background: #f1f5f9; border-color: #cbd5e1; }
    `
    : `
      body { background: var(--bg); color: var(--text); }
      .doc-page {
        background: var(--surface);
        color: var(--text);
        border: 1px solid var(--border);
      }
      h1 { color: var(--h1); }
      h2 { color: var(--h2); }
      h3 { color: var(--h3); }
      h4, h5, h6 { color: var(--h4); }
      a { color: var(--accent); }
      .w-table th, .w-table td { border: 1px solid var(--border); }
      .w-table th { background: var(--panel); }
      .w-quote { border-inline-start: 3px solid var(--accent); background: var(--callout); }
      .w-page-break { border-top: 1px dashed var(--border-strong); color: var(--muted); }
      .w-page-break span { background: var(--surface); }
      .w-math { background: var(--panel2); border-color: var(--border); }
    `;

  const anchorScript = anchorId
    ? `<script>
        (function(){
          var el = document.getElementById(${JSON.stringify(anchorId).replace(/</g, '\\u003c')});
          if (el && el.scrollIntoView) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        })();
      </script>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(doc.title)}</title>
<style>
  :root { ${varsCss} }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Arabic", Arial, sans-serif;
    font-size: ${baseFontPx}px;
    line-height: 1.6;
    -webkit-text-size-adjust: 100%;
  }
  .doc-outer {
    padding: 16px 12px 36px;
  }
  .doc-page {
    max-width: 820px;
    margin: 0 auto;
    padding: 36px 32px;
    border-radius: 6px;
    overflow-wrap: break-word;
    word-wrap: break-word;
  }
  @media (max-width: 560px) {
    .doc-outer { padding: 10px 6px 28px; }
    .doc-page { padding: 20px 16px; }
  }
  h1, h2, h3, h4, h5, h6 {
    margin: 1.1em 0 0.45em;
    line-height: 1.3;
    font-weight: 700;
  }
  h1 { font-size: 1.65em; }
  h2 { font-size: 1.35em; }
  h3 { font-size: 1.15em; }
  h4, h5, h6 { font-size: 1.02em; }
  p { margin: 0 0 0.7em; }
  .w-list-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 0.4em;
  }
  .w-list-marker {
    flex-shrink: 0;
    min-width: 18px;
    font-weight: 600;
  }
  .w-list-body { flex: 1; min-width: 0; }
  .w-quote {
    margin: 0.8em 0;
    padding: 10px 14px;
    border-radius: 4px;
    font-style: italic;
  }
  .w-table-wrap {
    width: 100%;
    overflow-x: auto;
    margin: 1em 0;
  }
  .w-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.94em;
  }
  .w-table th, .w-table td {
    padding: 6px 10px;
    vertical-align: top;
    text-align: start;
  }
  .w-table p:last-child { margin-bottom: 0; }
  .w-img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 8px 0;
    border-radius: 4px;
  }
  .w-img-placeholder {
    display: inline-block;
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 0.85em;
    opacity: 0.75;
    border: 1px dashed currentColor;
  }
  .w-math {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 4px;
    border: 1px solid;
    font-family: "Cambria Math", "Times New Roman", serif;
    font-size: 0.95em;
  }
  .w-page-break {
    position: relative;
    margin: 24px 0;
    text-align: center;
    font-size: 0.75em;
  }
  .w-page-break span {
    position: relative;
    top: -0.75em;
    padding: 0 10px;
  }
  .w-notes-section {
    margin-top: 28px;
    padding-top: 14px;
    border-top: 1px solid #cbd5e1;
    font-size: 0.9em;
  }
  .w-note-item {
    display: flex;
    gap: 8px;
    margin-bottom: 6px;
  }
  .w-note-id { font-weight: 700; flex-shrink: 0; }
  .w-note-body { flex: 1; min-width: 0; }
  mark.find-hit {
    background: #fde047;
    color: #111827;
    padding: 0 2px;
    border-radius: 2px;
  }
  .anchor-target {
    outline: 2px solid #f59e0b;
    outline-offset: 4px;
    border-radius: 4px;
  }
  ${paletteCss}
</style>
</head>
<body>
  <main class="doc-outer">
    <article class="doc-page">
      ${highlighted.html}
    </article>
  </main>
  ${anchorScript}
</body>
</html>`;

  return { html, matchCount: highlighted.matchCount };
}
