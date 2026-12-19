import type { Direction } from '../data/types';

export type ResolvedDirection = 'rtl' | 'ltr';

// Strong RTL Unicode ranges (Arabic, Hebrew, Syriac, Thaana, presentation forms)
const RTL_CHAR_RE = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
// Strong LTR Latin, Greek, Cyrillic ranges
const LTR_CHAR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;

export function detectTextDirection(text: string): ResolvedDirection {
  for (const ch of text) {
    if (RTL_CHAR_RE.test(ch)) return 'rtl';
    if (LTR_CHAR_RE.test(ch)) return 'ltr';
  }
  return 'ltr';
}

export function resolveEditorDirection(
  setting: Direction,
  text: string,
): ResolvedDirection {
  if (setting === 'rtl' || setting === 'ltr') return setting;
  return detectTextDirection(text);
}
