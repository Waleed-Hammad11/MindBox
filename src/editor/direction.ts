import type { Direction } from '../data/types';

export type ResolvedDirection = 'rtl' | 'ltr';

// Strong RTL Unicode ranges (Arabic, Hebrew, Syriac, Thaana, presentation forms)
const RTL_CHAR_RE = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
// Strong LTR Latin, Greek, Cyrillic ranges
const LTR_CHAR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;

/**
 * Detects text direction from the first strong directional character.
 * Defaults to 'ltr' when no strong directional letters are found.
 */
export function detectTextDirection(text: string): ResolvedDirection {
  for (const ch of text) {
    if (RTL_CHAR_RE.test(ch)) return 'rtl';
    if (LTR_CHAR_RE.test(ch)) return 'ltr';
  }
  return 'ltr';
}

/**
 * Resolves the effective editor direction given the user's setting and text.
 */
export function resolveEditorDirection(
  setting: Direction,
  text: string,
): ResolvedDirection {
  if (setting === 'rtl' || setting === 'ltr') return setting;
  return detectTextDirection(text);
}
