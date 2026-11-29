import type { TransformResult } from './types';

const CHECKBOX_RE = /^(\s*)-\s\[(?: |x|X)\]\s(.*)$/;
const BULLET_RE = /^(\s*)([-*])\s(.*)$/;
const NUMBERED_RE = /^(\s*)(\d+)\.\s(.*)$/;

interface ListMatch {
  nextPrefix: string;
  body: string;
}

function matchListLine(line: string): ListMatch | null {
  const checkbox = line.match(CHECKBOX_RE);
  if (checkbox) {
    return { nextPrefix: `${checkbox[1]}- [ ] `, body: checkbox[2] };
  }

  const bullet = line.match(BULLET_RE);
  if (bullet) {
    return { nextPrefix: `${bullet[1]}${bullet[2]} `, body: bullet[3] };
  }

  const numbered = line.match(NUMBERED_RE);
  if (numbered) {
    const nextNum = parseInt(numbered[2], 10) + 1;
    return { nextPrefix: `${numbered[1]}${nextNum}. `, body: numbered[3] };
  }

  return null;
}

/**
 * Finds the index where a single newline was inserted between `prev` and `next`.
 * Returns -1 if the edit was not a single newline insertion.
 */
function findInsertedNewlineIndex(prev: string, next: string): number {
  if (next.length !== prev.length + 1) return -1;

  let diffIndex = 0;
  while (diffIndex < prev.length && prev[diffIndex] === next[diffIndex]) {
    diffIndex++;
  }

  if (next[diffIndex] !== '\n') return -1;
  if (prev.slice(diffIndex) !== next.slice(diffIndex + 1)) return -1;

  return diffIndex;
}

/**
 * Handles FR-14 list continuation when the user presses Enter in a list.
 * Returns `null` when the change was not a list Enter event.
 */
export function continueListOnEnter(
  prevContent: string,
  nextContent: string,
): TransformResult | null {
  const nlIndex = findInsertedNewlineIndex(prevContent, nextContent);
  if (nlIndex === -1) return null;

  const lineStart = prevContent.lastIndexOf('\n', Math.max(0, nlIndex - 1)) + 1;
  const previousLine = prevContent.slice(lineStart, nlIndex);

  const match = matchListLine(previousLine);
  if (!match) return null;

  // Empty list item -> remove the empty prefix and end the list
  if (match.body.trim().length === 0) {
    const afterNewline = nextContent.slice(nlIndex + 1);
    const updated = prevContent.slice(0, lineStart) + afterNewline;
    return {
      content: updated,
      selection: { start: lineStart, end: lineStart },
    };
  }

  // Non-empty list item -> insert continuation marker after the newline
  const updated =
    nextContent.slice(0, nlIndex + 1) +
    match.nextPrefix +
    nextContent.slice(nlIndex + 1);
  const cursor = nlIndex + 1 + match.nextPrefix.length;

  return {
    content: updated,
    selection: { start: cursor, end: cursor },
  };
}
