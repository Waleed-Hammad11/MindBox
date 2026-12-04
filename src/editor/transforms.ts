import type { TextSelection, ToolbarAction, TransformResult } from './types';

function normalizeSelection(content: string, selection: TextSelection): TextSelection {
  const len = content.length;
  const start = Math.max(0, Math.min(selection.start, len));
  const end = Math.max(start, Math.min(selection.end, len));
  return { start, end };
}

/**
 * Wraps the selected text with `before` and `after`, or inserts `placeholder`
 * at the cursor and selects the placeholder so the user can type over it.
 */
export function wrapSelection(
  content: string,
  selection: TextSelection,
  before: string,
  after: string,
  placeholder: string,
): TransformResult {
  const { start, end } = normalizeSelection(content, selection);
  const selected = content.slice(start, end);
  const inner = selected.length > 0 ? selected : placeholder;
  const nextContent =
    content.slice(0, start) + before + inner + after + content.slice(end);

  const cursorStart = start + before.length;
  const cursorEnd = cursorStart + inner.length;
  return {
    content: nextContent,
    selection: { start: cursorStart, end: cursorEnd },
  };
}

/**
 * Finds the start and end character indices of the line(s) covered by selection.
 */
function getSelectedLineRange(
  content: string,
  selection: TextSelection,
): { blockStart: number; blockEnd: number } {
  const { start, end } = normalizeSelection(content, selection);
  const blockStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  // If selection ends exactly at the start of a new line (and start !== end),
  // avoid including that trailing line unless it's a collapsed cursor.
  const searchFrom = end > start && content[end - 1] === '\n' ? end - 1 : end;
  const nextNewline = content.indexOf('\n', searchFrom);
  const blockEnd = nextNewline === -1 ? content.length : nextNewline;
  return { blockStart, blockEnd };
}

/**
 * Cycles the current line's heading level: none -> # -> ## -> ### -> none.
 */
export function cycleHeading(
  content: string,
  selection: TextSelection,
): TransformResult {
  const { start, end } = normalizeSelection(content, selection);
  const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nextNl = content.indexOf('\n', lineStart);
  const lineEnd = nextNl === -1 ? content.length : nextNl;
  const line = content.slice(lineStart, lineEnd);

  const match = line.match(/^(#{1,3})\s/);
  let nextLine: string;
  let delta: number;

  if (!match) {
    nextLine = `# ${line}`;
    delta = 2;
  } else if (match[1].length < 3) {
    nextLine = `#${line}`;
    delta = 1;
  } else {
    nextLine = line.slice(match[0].length);
    delta = -match[0].length;
  }

  const nextContent =
    content.slice(0, lineStart) + nextLine + content.slice(lineEnd);
  return {
    content: nextContent,
    selection: {
      start: Math.max(lineStart, start + delta),
      end: Math.max(lineStart, end + delta),
    },
  };
}

/**
 * Toggles a line prefix (e.g. `> `, `- `, `- [ ] `) across all lines in the selection.
 */
export function toggleLinePrefix(
  content: string,
  selection: TextSelection,
  prefix: string,
): TransformResult {
  const { blockStart, blockEnd } = getSelectedLineRange(content, selection);
  const block = content.slice(blockStart, blockEnd);
  const lines = block.split('\n');

  const allHavePrefix = lines.every((line) => line.startsWith(prefix));
  const updatedLines = lines.map((line) =>
    allHavePrefix
      ? line.slice(prefix.length)
      : line.startsWith(prefix)
        ? line
        : `${prefix}${line}`,
  );

  const nextBlock = updatedLines.join('\n');
  const nextContent =
    content.slice(0, blockStart) + nextBlock + content.slice(blockEnd);

  if (lines.length === 1) {
    const delta = nextBlock.length - block.length;
    const { start, end } = normalizeSelection(content, selection);
    return {
      content: nextContent,
      selection: {
        start: Math.max(blockStart, start + delta),
        end: Math.max(blockStart, end + delta),
      },
    };
  }

  return {
    content: nextContent,
    selection: { start: blockStart, end: blockStart + nextBlock.length },
  };
}

/**
 * Toggles sequential numbered list prefixes (`1. `, `2. `, ...) on selected lines.
 */
export function toggleNumberedList(
  content: string,
  selection: TextSelection,
): TransformResult {
  const { blockStart, blockEnd } = getSelectedLineRange(content, selection);
  const block = content.slice(blockStart, blockEnd);
  const lines = block.split('\n');
  const numberedRe = /^\d+\.\s/;

  const allNumbered = lines.every((line) => numberedRe.test(line));
  const updatedLines = lines.map((line, index) =>
    allNumbered
      ? line.replace(numberedRe, '')
      : numberedRe.test(line)
        ? line
        : `${index + 1}. ${line}`,
  );

  const nextBlock = updatedLines.join('\n');
  const nextContent =
    content.slice(0, blockStart) + nextBlock + content.slice(blockEnd);

  if (lines.length === 1) {
    const delta = nextBlock.length - block.length;
    const { start, end } = normalizeSelection(content, selection);
    return {
      content: nextContent,
      selection: {
        start: Math.max(blockStart, start + delta),
        end: Math.max(blockStart, end + delta),
      },
    };
  }

  return {
    content: nextContent,
    selection: { start: blockStart, end: blockStart + nextBlock.length },
  };
}

/**
 * Inserts or wraps a Markdown link `[text](url)`.
 */
export function insertLink(
  content: string,
  selection: TextSelection,
): TransformResult {
  const { start, end } = normalizeSelection(content, selection);
  const selected = content.slice(start, end);

  if (/^https?:\/\/\S+$/i.test(selected)) {
    const label = 'link text';
    const inserted = `[${label}](${selected})`;
    return {
      content: content.slice(0, start) + inserted + content.slice(end),
      selection: { start: start + 1, end: start + 1 + label.length },
    };
  }

  if (selected.length > 0) {
    const urlPlaceholder = 'https://';
    const inserted = `[${selected}](${urlPlaceholder})`;
    const urlStart = start + selected.length + 3;
    return {
      content: content.slice(0, start) + inserted + content.slice(end),
      selection: { start: urlStart, end: urlStart + urlPlaceholder.length },
    };
  }

  const label = 'link text';
  const inserted = `[${label}](https://)`;
  return {
    content: content.slice(0, start) + inserted + content.slice(end),
    selection: { start: start + 1, end: start + 1 + label.length },
  };
}

/**
 * Inserts a Markdown image `![alt](imageUrl)` cleanly on its own line when
 * surrounded by non-empty lines, or inline on an empty line.
 */
export function insertImage(
  content: string,
  selection: TextSelection,
  imageUrl: string,
  altText?: string,
): TransformResult {
  const { start, end } = normalizeSelection(content, selection);
  const before = content.slice(0, start);
  const after = content.slice(end);
  const selected = content.slice(start, end);

  const alt = altText?.trim() || selected.trim() || 'image description';
  const url = imageUrl.trim() || 'https://';
  const isTemplateUrl = !imageUrl.trim() || url === 'https://';

  const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
  const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
  const inserted = `![${alt}](${url})`;
  const nextContent = before + prefix + inserted + suffix + after;

  if (isTemplateUrl) {
    const altStart = start + prefix.length + 2;
    return {
      content: nextContent,
      selection: { start: altStart, end: altStart + alt.length },
    };
  }

  const cursorAfter = start + prefix.length + inserted.length;
  return {
    content: nextContent,
    selection: { start: cursorAfter, end: cursorAfter },
  };
}

const WRAP_CONFIG: Record<
  'bold' | 'italic' | 'code',
  { before: string; after: string; placeholder: string }
> = {
  bold: { before: '**', after: '**', placeholder: 'bold' },
  italic: { before: '*', after: '*', placeholder: 'italic' },
  code: { before: '`', after: '`', placeholder: 'code' },
};

const LINE_PREFIX_CONFIG: Record<'quote' | 'bullet' | 'checkbox', string> = {
  quote: '> ',
  bullet: '- ',
  checkbox: '- [ ] ',
};

export function applyToolbarAction(
  action: ToolbarAction,
  content: string,
  selection: TextSelection,
): TransformResult {
  if (action === 'heading') return cycleHeading(content, selection);
  if (action === 'numbered') return toggleNumberedList(content, selection);
  if (action === 'link') return insertLink(content, selection);
  if (action === 'image') return insertImage(content, selection, 'https://');

  if (action === 'bold' || action === 'italic' || action === 'code') {
    const cfg = WRAP_CONFIG[action];
    return wrapSelection(content, selection, cfg.before, cfg.after, cfg.placeholder);
  }

  return toggleLinePrefix(content, selection, LINE_PREFIX_CONFIG[action]);
}

/**
 * Toggles the N-th Markdown task list checkbox (`- [ ]`, `* [ ]`, `1. [ ]`, `1) [ ]`,
 * including inside blockquotes `> - [ ]`) in `content`,
 * skipping fenced code blocks (``` or ~~~). Returns updated Markdown content.
 */
export function toggleMarkdownTask(
  content: string,
  taskIndex: number,
  checked: boolean,
): string {
  if (taskIndex < 0) return content;

  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let currentTask = 0;
  let updated = false;

  const nextLines = lines.map((line) => {
    const fenceMatch = line.match(/^(?:\s*>\s*)*\s*(```+|~~~+)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (fenceChar === marker) {
        inFence = false;
        fenceChar = '';
      }
      return line;
    }

    if (inFence || updated) return line;

    const taskMatch = line.match(
      /^((?:\s*>\s*)*\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](\s|$)/,
    );
    if (!taskMatch) return line;

    if (currentTask === taskIndex) {
      updated = true;
      const mark = checked ? 'x' : ' ';
      return `${taskMatch[1]}[${mark}]${line.slice(taskMatch[1].length + 3)}`;
    }

    currentTask++;
    return line;
  });

  return updated ? nextLines.join('\n') : content;
}
