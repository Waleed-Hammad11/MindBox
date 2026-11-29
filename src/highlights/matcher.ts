import type { Highlight } from '../data/types';

export interface MatchedHighlight {
  highlight: Highlight;
  start: number;
  end: number;
  found: boolean;
}

/**
 * Locates `highlight.exact` inside `plainText` using `prefix` and `suffix`
 * context to disambiguate repeated phrases. Returns null if `exact` cannot be found.
 */
export function findHighlightRange(
  plainText: string,
  highlight: Pick<Highlight, 'exact' | 'prefix' | 'suffix'>,
): { start: number; end: number } | null {
  const { exact, prefix, suffix } = highlight;
  if (!exact) return null;

  const candidates: number[] = [];
  let searchFrom = 0;
  while (searchFrom <= plainText.length - exact.length) {
    const idx = plainText.indexOf(exact, searchFrom);
    if (idx === -1) break;
    candidates.push(idx);
    searchFrom = idx + 1;
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) {
    return { start: candidates[0], end: candidates[0] + exact.length };
  }

  let bestIdx = candidates[0];
  let bestScore = -1;

  for (const idx of candidates) {
    let score = 0;
    if (prefix) {
      const before = plainText.slice(Math.max(0, idx - prefix.length), idx);
      let k = 0;
      while (
        k < before.length &&
        k < prefix.length &&
        before[before.length - 1 - k] === prefix[prefix.length - 1 - k]
      ) {
        score++;
        k++;
      }
    }
    if (suffix) {
      const after = plainText.slice(
        idx + exact.length,
        idx + exact.length + suffix.length,
      );
      let k = 0;
      while (
        k < after.length &&
        k < suffix.length &&
        after[k] === suffix[k]
      ) {
        score++;
        k++;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return { start: bestIdx, end: bestIdx + exact.length };
}

/**
 * Matches all highlights against plain text in document order.
 * Unmatched highlights are kept with `found: false` so they remain visible in the Notes panel.
 */
export function matchHighlights(
  plainText: string,
  highlights: Highlight[],
): MatchedHighlight[] {
  const results = highlights.map((highlight) => {
    const range = findHighlightRange(plainText, highlight);
    if (!range) {
      return { highlight, start: -1, end: -1, found: false };
    }
    return {
      highlight,
      start: range.start,
      end: range.end,
      found: true,
    };
  });

  // Sort found highlights in document order; unmatched at the end by createdAt
  return results.sort((a, b) => {
    if (a.found && b.found) return a.start - b.start;
    if (a.found) return -1;
    if (b.found) return 1;
    return a.highlight.createdAt - b.highlight.createdAt;
  });
}
