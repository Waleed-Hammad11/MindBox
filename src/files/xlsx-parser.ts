import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { Theme } from '../theme';
import { themeToCssVars } from '../reader/template';

export interface XlsxMergeRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface XlsxSheet {
  name: string;
  rows: string[][];
  numericCells?: boolean[][];
  merges: XlsxMergeRange[];
  rowCount: number;
  colCount: number;
  truncatedRows?: boolean;
  truncatedCols?: boolean;
}

export interface XlsxWorkbook {
  title: string;
  sheets: XlsxSheet[];
}

export interface RenderXlsxSheetOptions {
  filterQuery?: string;
  page?: number;
  pageSize?: number;
}

export interface XlsxSheetRenderResult {
  html: string;
  matchingRows: number;
  totalRows: number;
}

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const DEFAULT_PAGE_SIZE = 500;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_EXCEL_COL_INDEX = 16383; // XFD
const MAX_EXCEL_ROW_INDEX = 1048575; // 1048576 - 1
const MAX_PARSED_ROWS = 5000;
const MAX_PARSED_COLS = 256;

type CellFormatKind = 'date' | 'datetime' | 'time' | 'duration' | 'percent';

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
  // Local file header PK\x03\x04: general purpose bit flag at offset 6-7, bit 0 = encrypted
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04 &&
    (bytes[6] & 0x01) !== 0
  );
}

function isAllowedSpreadsheetZipEntry(name: string): boolean {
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
  if (/^xl\/_rels\/[^/]+\.rels$/.test(lower)) return true;
  if (/^xl\/[^/]+\.xml$/.test(lower)) return true;
  if (/^xl\/worksheets\/.*\.xml$/.test(lower)) return true;
  if (/^worksheets\/.*\.xml$/.test(lower)) return true;
  return false;
}

function unzipSpreadsheetEntries(bytes: Uint8Array): Record<string, Uint8Array> {
  let totalEstimated = 0;
  const entries = unzipSync(bytes, {
    filter: (file) => {
      if (!isAllowedSpreadsheetZipEntry(file.name)) {
        return false;
      }
      if (file.originalSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
        throw new ZipLimitError(
          'Spreadsheet contains an entry larger than 15 MB and cannot be previewed safely.',
        );
      }
      totalEstimated += file.originalSize;
      if (totalEstimated > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new ZipLimitError(
          'Spreadsheet uncompressed size exceeds 50 MB limit and cannot be previewed safely.',
        );
      }
      return true;
    },
  });

  // Verify actual inflated sizes against spoofed ZIP headers
  let totalActual = 0;
  for (const data of Object.values(entries)) {
    if (data.byteLength > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      throw new ZipLimitError(
        'Spreadsheet contains an entry larger than 15 MB and cannot be previewed safely.',
      );
    }
    totalActual += data.byteLength;
    if (totalActual > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new ZipLimitError(
        'Spreadsheet uncompressed size exceeds 50 MB limit and cannot be previewed safely.',
      );
    }
  }
  return entries;
}

function parseXmlSafe(raw: Uint8Array, label: string): Record<string, unknown> {
  try {
    const parsed = xmlParser.parse(strFromU8(raw));
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`Invalid ${label} XML.`);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof ZipLimitError) throw err;
    throw new Error(`Unable to parse ${label} XML (file may be corrupt).`);
  }
}

function getAttr(node: unknown, key: string): string | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const val = (node as Record<string, unknown>)[key];
  return typeof val === 'string' || typeof val === 'number' ? String(val) : undefined;
}

function extractTextScalar(node: unknown): string {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextScalar).join('');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('#text' in obj) {
      return extractTextScalar(obj['#text']);
    }
  }
  return '';
}

function extractRichText(container: unknown): string {
  if (container === undefined || container === null) return '';
  if (typeof container !== 'object') {
    const scalar = extractTextScalar(container);
    return scalar.trim() === '' ? '' : scalar;
  }
  const obj = container as Record<string, unknown>;
  let text = '';
  if ('t' in obj) {
    text = extractTextScalar(obj['t']);
  } else if ('r' in obj) {
    text = asArray(obj['r'])
      .map((run) =>
        run && typeof run === 'object'
          ? extractTextScalar((run as Record<string, unknown>)['t'])
          : '',
      )
      .join('');
  }
  return text.trim() === '' ? '' : text;
}

export function colLettersToIndex(letters: string): number {
  let col = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    const code = upper.charCodeAt(i);
    if (code < 65 || code > 90) continue;
    col = col * 26 + (code - 64);
  }
  return Math.max(0, col - 1);
}

export function colIndexToLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.trim().match(/^([A-Za-z]{1,3})(\d+)$/);
  if (!m) return null;
  const col = colLettersToIndex(m[1]);
  const row = Number(m[2]) - 1;
  if (col < 0 || col > MAX_EXCEL_COL_INDEX) return null;
  if (!Number.isFinite(row) || row < 0 || row > MAX_EXCEL_ROW_INDEX) return null;
  return { row, col };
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

function getRelsPathForPart(partPath: string): { relsPath: string; baseDir: string } {
  const idx = partPath.lastIndexOf('/');
  const baseDir = idx >= 0 ? partPath.slice(0, idx) : '';
  const fileName = idx >= 0 ? partPath.slice(idx + 1) : partPath;
  const relsPath = baseDir ? `${baseDir}/_rels/${fileName}.rels` : `_rels/${fileName}.rels`;
  return { relsPath, baseDir };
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
  if (matched && entries[matched]) return { key: matched, bytes: entries[matched] };
  return null;
}

interface RelTarget {
  target: string;
  type: string;
}

function parseRelsMap(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  relsPath: string,
  baseDir: string,
): Map<string, RelTarget> {
  const map = new Map<string, RelTarget>();
  const found = getEntryBytes(entries, lookup, relsPath);
  if (!found) return map;
  try {
    const doc = xmlParser.parse(strFromU8(found.bytes)) as Record<string, unknown>;
    const root = doc['Relationships'] as Record<string, unknown> | undefined;
    for (const rel of asArray(root?.['Relationship'])) {
      const id = getAttr(rel, '@_Id');
      const target = getAttr(rel, '@_Target');
      const targetMode = getAttr(rel, '@_TargetMode');
      const type = getAttr(rel, '@_Type') ?? '';
      if (targetMode?.toLowerCase() === 'external') continue;
      if (id && target) {
        map.set(id, { target: resolveZipPath(baseDir, target), type });
      }
    }
  } catch {
    // Ignore malformed rels
  }
  return map;
}

function parseSharedStrings(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  path: string,
): string[] {
  const found = getEntryBytes(entries, lookup, path);
  if (!found) return [];
  try {
    const doc = xmlParser.parse(strFromU8(found.bytes)) as Record<string, unknown>;
    const sst = doc['sst'] as Record<string, unknown> | undefined;
    return asArray(sst?.['si']).map(extractRichText);
  } catch {
    return [];
  }
}

function classifyFormatCode(code: string): CellFormatKind | null {
  const noQuotes = code.replace(/"[^"]*"/g, '').replace(/\\./g, '');
  if (/\[(?:h+|m+|s+)\]/i.test(noQuotes)) {
    return 'duration';
  }
  const stripped = noQuotes.replace(/\[[^\]]*\]/g, '').replace(/\b(?:am\/pm|a\/p)\b/gi, '');
  const hasDateToken =
    /(?:y+|d+)/i.test(stripped) ||
    (/(?:^|[^a-z])m{1,5}(?:[^a-z]|$)/i.test(stripped) && !/(?:h|s)/i.test(stripped));
  const hasTimeToken = /(?:h|s)/i.test(stripped);
  if (hasDateToken && hasTimeToken) return 'datetime';
  if (hasDateToken) return 'date';
  if (hasTimeToken) return 'time';
  if (/%/.test(stripped)) return 'percent';
  return null;
}

function isDateFormatCode(code: string): boolean {
  const kind = classifyFormatCode(code);
  return kind === 'date' || kind === 'datetime';
}

function parseCellStyleFormats(
  entries: Record<string, Uint8Array>,
  lookup: Map<string, string>,
  path: string,
): Map<number, CellFormatKind> {
  const formats = new Map<number, CellFormatKind>();
  const found = getEntryBytes(entries, lookup, path);
  if (!found) return formats;
  try {
    const doc = xmlParser.parse(strFromU8(found.bytes)) as Record<string, unknown>;
    const styleSheet = doc['styleSheet'] as Record<string, unknown> | undefined;

    const customFormats = new Map<number, string>();
    const numFmts = styleSheet?.['numFmts'] as Record<string, unknown> | undefined;
    for (const nf of asArray(numFmts?.['numFmt'])) {
      const id = Number(getAttr(nf, '@_numFmtId'));
      const code = getAttr(nf, '@_formatCode') ?? '';
      if (Number.isFinite(id)) {
        customFormats.set(id, code);
      }
    }

    const cellXfs = styleSheet?.['cellXfs'] as Record<string, unknown> | undefined;
    const xfs = asArray(cellXfs?.['xf']);
    xfs.forEach((xf, idx) => {
      const numFmtId = Number(getAttr(xf, '@_numFmtId'));
      if (!Number.isFinite(numFmtId)) return;
      if (numFmtId === 9 || numFmtId === 10) {
        formats.set(idx, 'percent');
        return;
      }
      if (numFmtId >= 14 && numFmtId <= 17) {
        formats.set(idx, 'date');
        return;
      }
      if (numFmtId >= 18 && numFmtId <= 21) {
        formats.set(idx, 'time');
        return;
      }
      if (numFmtId === 22) {
        formats.set(idx, 'datetime');
        return;
      }
      if (numFmtId >= 45 && numFmtId <= 47) {
        formats.set(idx, 'duration');
        return;
      }
      const code = customFormats.get(numFmtId);
      if (!code) return;
      const kind = classifyFormatCode(code);
      if (kind) {
        formats.set(idx, kind);
      } else if (isDateFormatCode(code)) {
        formats.set(idx, 'date');
      }
    });
  } catch {
    // Ignore malformed styles
  }
  return formats;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatTimeFraction(frac: number): { text: string; dayOverflow: number } {
  const totalSecRaw = Math.round((((frac % 1) + 1) % 1) * 86400);
  const dayOverflow = totalSecRaw >= 86400 ? 1 : 0;
  const totalSec = totalSecRaw % 86400;
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  const text = ss > 0 ? `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` : `${pad2(hh)}:${pad2(mm)}`;
  return { text, dayOverflow };
}

function formatDurationDays(serial: number): string {
  const totalSec = Math.round(serial * 86400);
  const sign = totalSec < 0 ? '-' : '';
  const abs = Math.abs(totalSec);
  const hh = Math.floor(abs / 3600);
  const mm = Math.floor((abs % 3600) / 60);
  const ss = abs % 60;
  return ss > 0
    ? `${sign}${hh}:${pad2(mm)}:${pad2(ss)}`
    : `${sign}${hh}:${pad2(mm)}`;
}

function cleanGeneralNumber(rawV: string, numVal: number): string {
  if (/\.\d{10,}/.test(rawV) || /[eE]/.test(rawV)) {
    const cleaned = Number(numVal.toPrecision(12));
    if (Number.isFinite(cleaned)) return String(cleaned);
  }
  return rawV;
}

export function excelSerialToIsoDate(serial: number, date1904: boolean = false): string {
  const wholeDays = Math.floor(serial);
  // Excel 1900 date system includes non-existent 1900-02-29 (serial 60).
  // Excel 1904 date system starts at 1904-01-01 (serial 0, Unix day -24107).
  const offsetDays = date1904 ? 24107 : wholeDays >= 61 ? 25569 : 25568;
  const ms = (wholeDays - offsetDays) * 86400 * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(serial);
  return d.toISOString().slice(0, 10);
}

function formatNumericCell(
  rawV: string,
  numVal: number,
  formatKind: CellFormatKind | undefined,
  date1904: boolean,
): { value: string; isNumeric: boolean } {
  const minSerial = date1904 ? 0 : 1;
  const maxSerial = 2958466;

  if (formatKind === 'duration') {
    return { value: formatDurationDays(numVal), isNumeric: false };
  }
  if (formatKind === 'percent') {
    const pct = Math.round(numVal * 100 * 1e6) / 1e6;
    return { value: `${pct}%`, isNumeric: true };
  }
  if (formatKind === 'time') {
    return { value: formatTimeFraction(numVal).text, isNumeric: false };
  }
  if (formatKind === 'datetime') {
    if (numVal >= minSerial && numVal < maxSerial) {
      const { text: timeText, dayOverflow } = formatTimeFraction(numVal);
      const dateText = excelSerialToIsoDate(Math.floor(numVal) + dayOverflow, date1904);
      const frac = numVal - Math.floor(numVal);
      return {
        value: frac > 1e-6 || dayOverflow > 0 ? `${dateText} ${timeText}` : dateText,
        isNumeric: false,
      };
    }
    if (numVal >= 0 && numVal < 1) {
      return { value: formatTimeFraction(numVal).text, isNumeric: false };
    }
  }
  if (formatKind === 'date' && numVal >= minSerial && numVal < maxSerial) {
    return { value: excelSerialToIsoDate(numVal, date1904), isNumeric: false };
  }

  return { value: cleanGeneralNumber(rawV, numVal), isNumeric: true };
}

function parseWorksheet(
  xmlBytes: Uint8Array,
  name: string,
  sharedStrings: string[],
  styleFormats: Map<number, CellFormatKind>,
  date1904: boolean,
): XlsxSheet {
  const doc = parseXmlSafe(xmlBytes, `worksheet "${name}"`);
  const ws = doc['worksheet'] as Record<string, unknown> | undefined;
  const sheetData = ws?.['sheetData'] as Record<string, unknown> | undefined;

  const rowMap = new Map<number, string[]>();
  const numMap = new Map<number, boolean[]>();
  let maxRow = -1;
  let maxCol = -1;
  let seqRow = 0;
  let truncatedRows = false;
  let truncatedCols = false;

  for (const rowNode of asArray(sheetData?.['row'])) {
    if (!rowNode || typeof rowNode !== 'object') continue;
    const rowObj = rowNode as Record<string, unknown>;
    const rowAttr = Number(getAttr(rowObj, '@_r'));
    const rowIdx = Number.isFinite(rowAttr) && rowAttr > 0 ? rowAttr - 1 : seqRow;
    seqRow = rowIdx + 1;

    let cells = rowMap.get(rowIdx);
    let nums = numMap.get(rowIdx);
    let seqCol = 0;

    for (const cNode of asArray(rowObj['c'])) {
      if (!cNode || typeof cNode !== 'object') continue;
      const cObj = cNode as Record<string, unknown>;
      const ref = getAttr(cObj, '@_r');
      const parsedRef = ref ? parseCellRef(ref) : null;
      const colIdx = parsedRef ? parsedRef.col : seqCol;
      seqCol = colIdx + 1;

      const cellType = getAttr(cObj, '@_t');
      const styleIdx = Number(getAttr(cObj, '@_s'));
      const rawV = extractTextScalar(cObj['v']);
      const hasFormula = cObj['f'] !== undefined;

      let value = '';
      let isNumeric = false;

      if (cellType === 's') {
        if (rawV !== '') {
          const ssIdx = Number(rawV);
          value =
            Number.isInteger(ssIdx) && ssIdx >= 0 ? (sharedStrings[ssIdx] ?? '') : '';
        }
      } else if (cellType === 'inlineStr') {
        value = extractRichText(cObj['is']);
      } else if (cellType === 'str') {
        value = rawV;
      } else if (cellType === 'e') {
        value = rawV || '#ERROR!';
      } else if (cellType === 'd') {
        value = rawV.trim();
      } else if (cellType === 'b') {
        if (rawV !== '') {
          value = rawV === '1' || rawV.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
        }
      } else if (rawV !== '') {
        const numVal = Number(rawV);
        if (Number.isFinite(numVal)) {
          const fmtKind = Number.isFinite(styleIdx)
            ? styleFormats.get(styleIdx)
            : undefined;
          const formatted = formatNumericCell(rawV, numVal, fmtKind, date1904);
          value = formatted.value;
          isNumeric = formatted.isNumeric;
        } else {
          value = rawV;
        }
      }

      if (value === '' && hasFormula) {
        const formulaText = extractTextScalar(cObj['f']).trim();
        value = formulaText ? `=${formulaText}` : '=[formula]';
      }

      // Skip empty styling-only cells so formatting at XFD1048576 does not inflate dimensions
      if (value === '' && !hasFormula) {
        continue;
      }

      if (rowIdx >= MAX_PARSED_ROWS) {
        truncatedRows = true;
        continue;
      }
      if (colIdx >= MAX_PARSED_COLS) {
        truncatedCols = true;
        continue;
      }

      if (!cells) {
        cells = [];
        rowMap.set(rowIdx, cells);
      }
      if (!nums) {
        nums = [];
        numMap.set(rowIdx, nums);
      }
      cells[colIdx] = value;
      if (isNumeric) nums[colIdx] = true;
      if (rowIdx > maxRow) maxRow = rowIdx;
      if (colIdx > maxCol) maxCol = colIdx;
    }
  }

  const merges: XlsxMergeRange[] = [];
  const mergeCells = ws?.['mergeCells'] as Record<string, unknown> | undefined;
  for (const mc of asArray(mergeCells?.['mergeCell'])) {
    const ref = getAttr(mc, '@_ref');
    if (!ref) continue;
    const [startStr, endStr] = ref.split(':');
    if (!startStr || !endStr) continue;
    const start = parseCellRef(startStr);
    const end = parseCellRef(endStr);
    if (!start || !end) continue;

    const startRow = Math.min(start.row, end.row);
    const startCol = Math.min(start.col, end.col);
    const rawEndRow = Math.max(start.row, end.row);
    const rawEndCol = Math.max(start.col, end.col);

    if (startRow >= MAX_PARSED_ROWS || startCol >= MAX_PARSED_COLS) continue;
    const endRow = Math.min(rawEndRow, MAX_PARSED_ROWS - 1);
    const endCol = Math.min(rawEndCol, MAX_PARSED_COLS - 1);

    merges.push({ startRow, startCol, endRow, endCol });
    if (maxRow >= 0 && endRow > maxRow) maxRow = endRow;
    if (maxCol >= 0 && endCol > maxCol) maxCol = endCol;
  }

  const rowCount = maxRow + 1;
  const colCount = maxCol + 1;
  const rows: string[][] = [];
  const numericCells: boolean[][] = [];

  for (let r = 0; r < rowCount; r++) {
    const srcRow = rowMap.get(r);
    const srcNum = numMap.get(r);
    const outRow = new Array<string>(colCount).fill('');
    const outNum = new Array<boolean>(colCount).fill(false);
    if (srcRow) {
      for (let c = 0; c < Math.min(colCount, srcRow.length); c++) {
        outRow[c] = srcRow[c] ?? '';
        outNum[c] = Boolean(srcNum?.[c]);
      }
    }
    rows.push(outRow);
    numericCells.push(outNum);
  }

  return {
    name,
    rows,
    numericCells,
    merges,
    rowCount,
    colCount,
    ...(truncatedRows ? { truncatedRows: true } : {}),
    ...(truncatedCols ? { truncatedCols: true } : {}),
  };
}

function parseOoxmlWorkbook(
  entries: Record<string, Uint8Array>,
  title: string,
): XlsxWorkbook {
  const lookup = buildEntryLookup(entries);
  const rootRels = parseRelsMap(entries, lookup, '_rels/.rels', '');

  let workbookPath = 'xl/workbook.xml';
  for (const rel of rootRels.values()) {
    if (
      rel.type.endsWith('/officeDocument') ||
      rel.target.toLowerCase().endsWith('workbook.xml')
    ) {
      if (getEntryBytes(entries, lookup, rel.target)) {
        workbookPath = rel.target;
        break;
      }
    }
  }

  const { relsPath, baseDir } = getRelsPathForPart(workbookPath);
  const rels = parseRelsMap(entries, lookup, relsPath, baseDir);

  let sharedStringsPath = 'xl/sharedStrings.xml';
  let stylesPath = 'xl/styles.xml';
  for (const rel of rels.values()) {
    if (rel.type.endsWith('/sharedStrings')) {
      sharedStringsPath = rel.target;
    } else if (rel.type.endsWith('/styles')) {
      stylesPath = rel.target;
    }
  }

  const sharedStrings = parseSharedStrings(entries, lookup, sharedStringsPath);
  const styleFormats = parseCellStyleFormats(entries, lookup, stylesPath);

  const sheetDefs: { name: string; bytes: Uint8Array }[] = [];
  let date1904 = false;

  const wbEntry = getEntryBytes(entries, lookup, workbookPath);
  if (wbEntry) {
    const doc = parseXmlSafe(wbEntry.bytes, 'workbook');
    const wb = doc['workbook'] as Record<string, unknown> | undefined;
    const wbPr = wb?.['workbookPr'] as Record<string, unknown> | undefined;
    const d1904 = getAttr(wbPr, '@_date1904');
    date1904 = d1904 === '1' || d1904?.toLowerCase() === 'true';

    const sheetsNode = wb?.['sheets'] as Record<string, unknown> | undefined;
    for (const s of asArray(sheetsNode?.['sheet'])) {
      const name = getAttr(s, '@_name') ?? 'Sheet';
      const rId = getAttr(s, '@_r:id');
      const rel = rId ? rels.get(rId) : undefined;
      const found = rel ? getEntryBytes(entries, lookup, rel.target) : null;
      if (found) {
        sheetDefs.push({ name, bytes: found.bytes });
      }
    }
  }

  if (sheetDefs.length === 0) {
    const fallback = Object.keys(entries)
      .map((path) => {
        const m = path.match(/(?:^|\/)worksheets\/sheet(\d+)\.xml$/i);
        return m ? { name: `Sheet ${m[1]}`, path, num: Number(m[1]) } : null;
      })
      .filter((item): item is { name: string; path: string; num: number } => item !== null)
      .sort((a, b) => a.num - b.num);
    for (const item of fallback) {
      sheetDefs.push({ name: item.name, bytes: entries[item.path] });
    }
  }

  if (sheetDefs.length === 0) {
    throw new Error('No worksheets found in this Excel file.');
  }

  const sheets = sheetDefs.map((def) =>
    parseWorksheet(def.bytes, def.name, sharedStrings, styleFormats, date1904),
  );

  return { title, sheets };
}

type OrderedNode = Record<string, unknown>;

function getOrderedAttr(node: OrderedNode, key: string): string | undefined {
  const attrs = node[':@'] as Record<string, unknown> | undefined;
  if (!attrs) return undefined;
  const val = attrs[key];
  return typeof val === 'string' || typeof val === 'number' ? String(val) : undefined;
}

function collectOrderedInlineText(nodes: OrderedNode[]): string {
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
        parts.push('\t');
      } else if (key === 'text:line-break') {
        parts.push('\n');
      } else {
        const children = node[key];
        if (Array.isArray(children)) {
          parts.push(collectOrderedInlineText(children as OrderedNode[]));
        }
      }
    }
  }
  return parts.join('');
}

function extractOdsCellTextOrdered(cellChildren: OrderedNode[], cellNode: OrderedNode): string {
  const paras: string[] = [];
  for (const child of cellChildren) {
    if ('text:p' in child && Array.isArray(child['text:p'])) {
      const txt = collectOrderedInlineText(child['text:p'] as OrderedNode[]);
      if (txt) paras.push(txt);
    } else if ('text:h' in child && Array.isArray(child['text:h'])) {
      const txt = collectOrderedInlineText(child['text:h'] as OrderedNode[]);
      if (txt) paras.push(txt);
    }
  }
  const combined = paras.join(' ');
  if (combined.trim()) return combined;

  const dateVal = getOrderedAttr(cellNode, '@_office:date-value');
  if (dateVal) return dateVal;
  const timeVal = getOrderedAttr(cellNode, '@_office:time-value');
  if (timeVal) return timeVal;
  const strVal = getOrderedAttr(cellNode, '@_office:string-value');
  if (strVal) return strVal;
  return getOrderedAttr(cellNode, '@_office:value') ?? '';
}

function findOrderedChildArrays(nodes: OrderedNode[], tagName: string): OrderedNode[][] {
  const out: OrderedNode[][] = [];
  for (const node of nodes) {
    if (tagName in node && Array.isArray(node[tagName])) {
      out.push(node[tagName] as OrderedNode[]);
    }
  }
  return out;
}

function parseOdsWorkbook(
  entries: Record<string, Uint8Array>,
  title: string,
): XlsxWorkbook {
  const lookup = buildEntryLookup(entries);
  const contentEntry = getEntryBytes(entries, lookup, 'content.xml');
  if (!contentEntry) {
    throw new Error('No spreadsheet content found in this ODS file.');
  }

  let docNodes: OrderedNode[];
  try {
    docNodes = orderedXmlParser.parse(strFromU8(contentEntry.bytes)) as OrderedNode[];
  } catch {
    throw new Error('Unable to parse ODS spreadsheet XML (file may be corrupt).');
  }

  const rootArr = findOrderedChildArrays(docNodes, 'office:document-content')[0];
  const bodyArr = rootArr ? findOrderedChildArrays(rootArr, 'office:body')[0] : undefined;
  const spreadsheetArr = bodyArr
    ? findOrderedChildArrays(bodyArr, 'office:spreadsheet')[0]
    : undefined;

  const tableNodes = (spreadsheetArr ?? []).filter((n) => 'table:table' in n);
  if (tableNodes.length === 0) {
    throw new Error('No sheets found in this ODS file.');
  }

  const sheets: XlsxSheet[] = tableNodes.map((tblNode, idx) => {
    const name = getOrderedAttr(tblNode, '@_table:name') ?? `Sheet ${idx + 1}`;
    const tblChildren = (tblNode['table:table'] as OrderedNode[]) ?? [];
    const rawRows: string[][] = [];
    const rawNums: boolean[][] = [];
    let maxCol = 0;
    let truncatedRows = false;
    let truncatedCols = false;

    for (const rowNode of tblChildren) {
      if (!('table:table-row' in rowNode) || !Array.isArray(rowNode['table:table-row'])) {
        continue;
      }
      const rawRowRepeat = Math.max(
        1,
        Number(getOrderedAttr(rowNode, '@_table:number-rows-repeated')) || 1,
      );
      const rowRepeat = Math.min(50, rawRowRepeat);
      const rowChildren = rowNode['table:table-row'] as OrderedNode[];

      const row: string[] = [];
      const nums: boolean[] = [];
      let pendingEmpty = 0;

      for (const cellNode of rowChildren) {
        const isCell = 'table:table-cell' in cellNode;
        const isCovered = 'table:covered-table-cell' in cellNode;
        if (!isCell && !isCovered) continue;

        const cellChildren = (
          isCell ? cellNode['table:table-cell'] : cellNode['table:covered-table-cell']
        ) as OrderedNode[];
        const colRepeat = Math.max(
          1,
          Number(getOrderedAttr(cellNode, '@_table:number-columns-repeated')) || 1,
        );

        const val = isCell && Array.isArray(cellChildren)
          ? extractOdsCellTextOrdered(cellChildren, cellNode)
          : '';
        const valueType = getOrderedAttr(cellNode, '@_office:value-type');
        const isNum =
          valueType === 'float' ||
          valueType === 'currency' ||
          valueType === 'percentage';

        if (val === '') {
          // Defer empty repeats so middle-row gaps are kept if followed by non-empty cells,
          // while trailing empty repeats are naturally discarded.
          pendingEmpty += colRepeat;
          continue;
        }

        if (pendingEmpty > 0) {
          const emptyToPush = Math.min(pendingEmpty, MAX_PARSED_COLS - row.length);
          if (row.length + pendingEmpty > MAX_PARSED_COLS) {
            truncatedCols = true;
          }
          for (let i = 0; i < emptyToPush; i++) {
            row.push('');
            nums.push(false);
          }
          pendingEmpty = 0;
        }

        const valsToPush = Math.min(colRepeat, MAX_PARSED_COLS - row.length);
        if (row.length + colRepeat > MAX_PARSED_COLS) {
          truncatedCols = true;
        }
        for (let r = 0; r < valsToPush; r++) {
          row.push(val);
          nums.push(isNum);
        }
      }

      if (row.some((c) => c !== '')) {
        for (let r = 0; r < rowRepeat; r++) {
          if (rawRows.length >= MAX_PARSED_ROWS) {
            truncatedRows = true;
            break;
          }
          rawRows.push([...row]);
          rawNums.push([...nums]);
        }
        if (row.length > maxCol) maxCol = row.length;
      }
    }

    const colCount = Math.min(MAX_PARSED_COLS, maxCol);
    const rows = rawRows.map((r) => {
      const padded = new Array<string>(colCount).fill('');
      for (let c = 0; c < Math.min(colCount, r.length); c++) {
        padded[c] = r[c];
      }
      return padded;
    });
    const numericCells = rawNums.map((r) => {
      const padded = new Array<boolean>(colCount).fill(false);
      for (let c = 0; c < Math.min(colCount, r.length); c++) {
        padded[c] = r[c];
      }
      return padded;
    });

    return {
      name,
      rows,
      numericCells,
      merges: [],
      rowCount: rows.length,
      colCount,
      ...(truncatedRows ? { truncatedRows: true } : {}),
      ...(truncatedCols ? { truncatedCols: true } : {}),
    };
  });

  return { title, sheets };
}

/**
 * Parses an offline Excel (.xlsx, .xlsm) or OpenDocument Spreadsheet (.ods)
 * byte buffer into sheets, cells, dates, and merged cell ranges.
 */
export function parseXlsxBuffer(
  bytes: Uint8Array,
  fileName: string = 'Workbook',
  extension: string = '',
): XlsxWorkbook {
  const ext = extension.toLowerCase();
  if (ext === '.xls') {
    throw new Error('Legacy .xls binary format requires external viewer.');
  }
  if (isOle2Binary(bytes)) {
    throw new Error(
      'Password-protected or legacy binary Excel files require an external viewer.',
    );
  }
  if (hasPkzipEncryptionFlag(bytes)) {
    throw new Error(
      'Password-protected or encrypted Excel files require an external viewer.',
    );
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSpreadsheetEntries(bytes);
  } catch (err) {
    if (err instanceof ZipLimitError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt')) {
      throw new Error(
        'Password-protected or encrypted Excel files require an external viewer.',
      );
    }
    throw new Error('Unable to read Excel file (file may be corrupt or unsupported).');
  }

  const lookup = buildEntryLookup(entries);
  if (
    getEntryBytes(entries, lookup, 'EncryptionInfo') ||
    getEntryBytes(entries, lookup, 'EncryptedPackage')
  ) {
    throw new Error(
      'Password-protected or encrypted Excel files require an external viewer.',
    );
  }

  const manifestEntry = getEntryBytes(entries, lookup, 'META-INF/manifest.xml');
  if (manifestEntry && strFromU8(manifestEntry.bytes).includes('encryption-data')) {
    throw new Error(
      'Password-protected or encrypted ODS files require an external viewer.',
    );
  }

  if (
    ext === '.ods' ||
    (!getEntryBytes(entries, lookup, 'xl/workbook.xml') &&
      getEntryBytes(entries, lookup, 'content.xml'))
  ) {
    return parseOdsWorkbook(entries, fileName);
  }

  return parseOoxmlWorkbook(entries, fileName);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function looksNumeric(value: string): boolean {
  return /^-?\d+(?:[.,]\d+)?%?$/.test(value.trim());
}

/**
 * Builds themed offline HTML plus matching row counts in a single pass.
 */
export function buildXlsxSheetRender(
  sheet: XlsxSheet,
  theme: Theme,
  options: RenderXlsxSheetOptions = {},
): XlsxSheetRenderResult {
  const pageSize = Math.max(1, options.pageSize ?? DEFAULT_PAGE_SIZE);
  const page = Math.max(1, options.page ?? 1);
  const query = (options.filterQuery ?? '').trim().toLowerCase();

  const indexedRows: { origIndex: number; cells: string[] }[] = [];
  for (let r = 0; r < sheet.rows.length; r++) {
    const cells = sheet.rows[r];
    if (!query || cells.some((c) => c.toLowerCase().includes(query))) {
      indexedRows.push({ origIndex: r, cells });
    }
  }

  const matchingRows = indexedRows.length;
  const totalRows = sheet.rowCount;
  const start = (page - 1) * pageSize;
  const visibleRows = indexedRows.slice(start, start + pageSize);
  const colCount = Math.min(MAX_PARSED_COLS, Math.max(1, sheet.colCount));

  const vars = themeToCssVars(theme);
  const cssVars = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  const colHeaders = Array.from({ length: colCount }, (_, c) =>
    `<th>${colIndexToLetters(c)}</th>`,
  ).join('');

  // Precompute merge anchors and covered cells only when unfiltered, skipping overlaps
  const mergeAnchor = new Map<string, { rowspan: number; colspan: number }>();
  const mergeCovered = new Set<string>();
  if (!query && sheet.merges.length > 0 && visibleRows.length > 0) {
    const minVisibleRow = visibleRows[0].origIndex;
    const maxVisibleRow = visibleRows[visibleRows.length - 1].origIndex;
    for (const m of sheet.merges) {
      if (m.endRow < minVisibleRow || m.startRow > maxVisibleRow) continue;
      if (m.startCol >= colCount) continue;
      const clampedStartRow = Math.max(m.startRow, minVisibleRow);
      const clampedEndRow = Math.min(m.endRow, maxVisibleRow);
      const clampedEndCol = Math.min(m.endCol, colCount - 1);

      let overlaps = false;
      for (let r = clampedStartRow; r <= clampedEndRow && !overlaps; r++) {
        for (let c = m.startCol; c <= clampedEndCol; c++) {
          const k = `${r}:${c}`;
          if (mergeAnchor.has(k) || mergeCovered.has(k)) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) continue;

      const rowspan = clampedEndRow - clampedStartRow + 1;
      const colspan = clampedEndCol - m.startCol + 1;
      mergeAnchor.set(`${clampedStartRow}:${m.startCol}`, { rowspan, colspan });
      for (let r = clampedStartRow; r <= clampedEndRow; r++) {
        for (let c = m.startCol; c <= clampedEndCol; c++) {
          if (r === clampedStartRow && c === m.startCol) continue;
          mergeCovered.add(`${r}:${c}`);
        }
      }
    }
  }

  const tbody = visibleRows
    .map(({ origIndex, cells }) => {
      const tds: string[] = [];
      for (let c = 0; c < colCount; c++) {
        const key = `${origIndex}:${c}`;
        if (mergeCovered.has(key)) continue;
        const val = cells[c] ?? '';
        const isNum =
          Boolean(sheet.numericCells?.[origIndex]?.[c]) ||
          (val !== '' && looksNumeric(val));
        const span = mergeAnchor.get(key);
        const spanAttrs = span
          ? `${span.rowspan > 1 ? ` rowspan="${span.rowspan}"` : ''}${span.colspan > 1 ? ` colspan="${span.colspan}"` : ''}`
          : '';
        const cls = isNum ? ' class="num"' : '';
        tds.push(`<td dir="auto"${cls}${spanAttrs}>${escapeHtml(val)}</td>`);
      }
      return `<tr><th class="rn">${origIndex + 1}</th>${tds.join('')}</tr>`;
    })
    .join('');

  const truncNote =
    sheet.truncatedRows || sheet.truncatedCols
      ? ` · Preview capped at ${MAX_PARSED_ROWS} rows × ${MAX_PARSED_COLS} cols`
      : '';
  const metaText = query
    ? `${matchingRows} matching rows of ${sheet.rowCount} · ${sheet.colCount} columns${truncNote}`
    : `${sheet.rowCount} rows · ${sheet.colCount} columns${truncNote}`;

  const emptyMessage =
    sheet.rowCount === 0 || sheet.rows.length === 0
      ? 'Empty sheet.'
      : 'No matching cells found.';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <style>
    :root {
${cssVars}
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 10px 12px 24px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Tahoma, Arial, sans-serif;
      font-size: 13.5px;
    }
    .meta {
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .wrap {
      overflow: auto;
      max-height: calc(100vh - 54px);
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
    }
    table {
      border-collapse: separate;
      border-spacing: 0;
      width: max-content;
      min-width: 100%;
    }
    th, td {
      border-bottom: 1px solid var(--border);
      border-inline-end: 1px solid var(--border);
      padding: 7px 10px;
      text-align: start;
      white-space: nowrap;
      max-width: 340px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    thead th {
      background: var(--panel);
      color: var(--h4);
      font-weight: 700;
      text-align: center;
      position: sticky;
      top: 0;
      z-index: 2;
    }
    thead th.corner {
      left: 0;
      z-index: 3;
      min-width: 44px;
    }
    th.rn {
      background: var(--panel2);
      color: var(--muted);
      font-weight: 600;
      text-align: center;
      position: sticky;
      left: 0;
      z-index: 1;
      min-width: 44px;
    }
    td.num {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    tbody tr:nth-child(even) td {
      background: var(--panel3);
    }
    .empty {
      padding: 24px;
      text-align: center;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="meta">${escapeHtml(sheet.name)} · ${escapeHtml(metaText)}</div>
  ${
    visibleRows.length === 0
      ? `<div class="empty">${emptyMessage}</div>`
      : `<div class="wrap"><table><thead><tr><th class="corner">#</th>${colHeaders}</tr></thead><tbody>${tbody}</tbody></table></div>`
  }
</body>
</html>`;

  return { html, matchingRows, totalRows };
}

/**
 * Renders a single Excel/ODS worksheet into a themed, strict-CSP offline HTML table
 * with sticky column letters, sticky row numbers, search filtering, and pagination.
 */
export function renderXlsxSheetToHtml(
  sheet: XlsxSheet,
  theme: Theme,
  options: RenderXlsxSheetOptions = {},
): string {
  return buildXlsxSheetRender(sheet, theme, options).html;
}
