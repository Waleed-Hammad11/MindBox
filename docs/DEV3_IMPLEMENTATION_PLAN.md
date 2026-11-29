# MindBox — Implementation Plan: Dev 3 (Editor & Export)

> **Project:** MindBox (Offline Notes App)
> **Stack:** TypeScript + Expo (React Native)
> **Scope:** Dev 3 — Editor & Export (`FR-10` to `FR-17`, `FR-70`, `FR-71`)
> **Owned Folders:** `app/note/[id]/edit.tsx`, `src/editor/`

---

## Goal

Build the full note editing and Markdown export experience on top of Dev 1's `useNoteStore` (autosave) and `useSettingsStore` (theme, font size, direction). Dev 3 delivers a responsive multiline editor for both Markdown and HTML notes, a keyboard-attached formatting toolbar, smart list continuation, an Edit/Preview toggle sharing Dev 4's renderer contract, and offline Copy/Export `.md` actions.

> [!NOTE]
> **Out of Scope (`FR-72` — LATER):** Exporting as HTML or PDF (`expo-print`) is marked **LATER** in `MINDBOX_REQUIREMENTS`. Do not build it in these phases unless all **MUST** requirements across the team are finished.

---

## Dependencies & Team Agreements

| Integration Point | Owner | How Dev 3 Uses It |
|---|---|---|
| `useNoteStore` (`loadNote`, `updateTitle`, `updateContent`, `save`, `cleanup`) | Dev 1 | Powers title/content editing and `FR-11` autosave (already implemented in [note-store.ts](file:///d:/projects/MindBox/src/state/note-store.ts)) |
| `useSettingsStore` (`theme`, `fontSize`, `direction`) & `useTheme()` | Dev 1 | Supplies active theme colors and text direction (`auto` / `rtl` / `ltr`) |
| `renderNoteToHTML(note, theme, options)` | Dev 4 | Used by the editor **Preview** (`FR-15`). Dev 3 keeps a local fallback renderer in Phase 3 so Dev 3 is never blocked waiting for Dev 4 |
| `copyNoteAsMarkdown` & `exportNoteAsMarkdown` | Dev 3 | Exported from `src/editor/export.ts` so Dev 4's Reader top bar (`app/note/[id]/index.tsx`) can also call them during Phase 3 (Connect) |

---

## Open Questions

> [!WARNING]
> 1. **Undo/Redo granularity (`FR-12`):** Should undo/redo snapshot every word/pause (~400 ms idle) or every keystroke? The plan uses **coalesced snapshots** (push on 400 ms typing pause or immediately before any toolbar action / list continuation) capped at 100 entries so undo feels natural instead of stepping one character at a time.
> 2. **Preview script safety (`FR-15`, `FR-21`):** In Preview mode, `WebView` must never run user HTML scripts. Set `javaScriptEnabled={false}` (or keep only sanitized HTML with no scripts) while using Dev 4's renderer.
> 3. **HTML note toolbar (`FR-17`):** HTML notes show raw HTML in monospace. Should Markdown formatting buttons be hidden in HTML mode? The plan hides Markdown-only buttons (Heading, Bold, Italic, etc.) when `note.format === 'html'` and keeps **Undo / Redo** visible.

---

# Phase 1: Core Editor, Direction & Undo/Redo Stack (Days 4–6)

> **Goal:** Upgrade the placeholder [edit.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/edit.tsx) into a solid editor supporting title + body editing, autosave feedback, Arabic/English direction (`FR-16`), raw monospace HTML editing (`FR-17`), selection tracking, and an undo/redo history stack.

### Tasks

#### 1.1 — Text Direction Detection & Resolution (`FR-16`)

```
src/editor/
  direction.ts         # Pure direction helpers (unit-tested per Section 10)
```

**`src/editor/direction.ts`** — Detects first strong directional character for `'auto'`, or honors `'rtl'` / `'ltr'` directly:
```typescript
import type { Direction } from '../data/types';

export type ResolvedDirection = 'rtl' | 'ltr';

// Arabic, Hebrew, Syriac, Thaana, N'Ko strong RTL ranges
const RTL_CHAR_RE = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LTR_CHAR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;

/**
 * Determines paragraph/note direction from its first strong directional character.
 */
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
```

#### 1.2 — Undo / Redo History Stack (`FR-12`)

```
src/editor/
  history.ts           # Pure immutable HistoryState + push/undo/redo helpers
```

```typescript
export interface TextSelection {
  start: number;
  end: number;
}

export interface EditorSnapshot {
  content: string;
  selection: TextSelection;
}

export interface HistoryState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
}

const MAX_HISTORY = 100;

export function createHistory(initialContent: string): HistoryState {
  return {
    past: [],
    present: { content: initialContent, selection: { start: 0, end: 0 } },
    future: [],
  };
}

export function pushSnapshot(
  state: HistoryState,
  next: EditorSnapshot,
): HistoryState {
  if (next.content === state.present.content) {
    return { ...state, present: next };
  }
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}
```

#### 1.3 — Upgrade Editor Screen Shell (`FR-10`, `FR-11`, `FR-16`, `FR-17`)

Update [app/note/[id]/edit.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/edit.tsx):
- Wrap in `KeyboardAvoidingView` (`behavior={Platform.OS === 'ios' ? 'padding' : 'height'}`) with safe area insets so the toolbar stays above the keyboard.
- Title `TextInput`: single-line or wrapping title (`FR-10`), respects resolved RTL/LTR alignment (`textAlign: dir === 'rtl' ? 'right' : 'left'`, `writingDirection: dir`).
- Body `TextInput`: multiline, `onSelectionChange` tracking `{ start, end }`, monospace font (`Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })`) when `note.format === 'html'` (`FR-17`).
- Save status badge (`Saving...` / `Saved`) in header + `cleanup()` on unmount (`FR-11`).

### Deliverables (End of Phase 1)
- [x] `src/editor/direction.ts` and `src/editor/history.ts` implemented
- [x] Editor supports title, multiline body, RTL/LTR/Auto direction, and monospace HTML mode
- [x] Selection state tracked accurately for toolbar insertion
- [x] `npx tsc --noEmit` passes

---

# Phase 2: Formatting Transforms, List Continuation & Toolbar (Days 7–10)

> **Goal:** Implement all 11 toolbar actions (`FR-12`), cursor/selection wrapping (`FR-13`), smart Enter list continuation (`FR-14`), and unit tests for all pure editor transforms.

### Tasks

#### 2.1 — Pure Text Transform Functions (`FR-12`, `FR-13`)

```
src/editor/
  transforms.ts        # Pure transforms returning { content, selection }
```

**Supported actions (`FR-12`):**

| Action | Behavior on Selection (`start !== end`) | Behavior at Cursor (`start === end`) |
|---|---|---|
| **Heading** | Cycles current line prefix: none → `# ` → `## ` → `### ` → none | Same (operates on current line) |
| **Bold** | Wraps selection in `**...**` | Inserts `**bold**` and selects `bold` |
| **Italic** | Wraps selection in `*...*` | Inserts `*italic*` and selects `italic` |
| **Inline Code** | Wraps selection in `` `...` `` | Inserts `` `code` `` and selects `code` |
| **Quote** | Toggles `> ` at start of selected line(s) | Toggles `> ` on current line |
| **Bullet List** | Toggles `- ` on selected line(s) | Toggles `- ` on current line |
| **Numbered List** | Prefixes selected lines `1. `, `2. `, ... (or removes if all numbered) | Toggles `1. ` on current line |
| **Checkbox** | Toggles `- [ ] ` on selected line(s) | Toggles `- [ ] ` on current line |
| **Link** | Wraps selection as `[selection](url)` and selects `url` | Inserts `[text](url)` and selects `text` |

```typescript
export interface TransformResult {
  content: string;
  selection: TextSelection;
}

export function wrapSelection(
  content: string,
  selection: TextSelection,
  before: string,
  after: string,
  placeholder: string,
): TransformResult {
  const { start, end } = selection;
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
```

#### 2.2 — Smart List Continuation on Enter (`FR-14`)

Because React Native `TextInput` fires `onChangeText(nextText)` reliably across Android and iOS (unlike `onKeyPress` for Enter on some Android IMEs), implement list continuation as a pure diff function comparing `prevContent` and `nextContent` when a single `\n` is inserted:

```
src/editor/
  list-continuation.ts # Pure handleListContinuation(prev, next, prevSel)
```

**Rules (`FR-14`):**
1. Detect that `nextContent` differs from `prevContent` by a single `\n` inserted at `newlinePos`.
2. Inspect the line immediately before `\n`:
   - Checkbox: `/^(\s*)-\s\[(?: |x|X)\]\s(.*)$/` → if body is empty, remove prefix from that line; else insert `\n$1- [ ] ` (always unchecked for new item).
   - Bullet: `/^(\s*)([-*])\s(.*)$/` → if body is empty, remove prefix; else insert `\n$1$2 `.
   - Numbered: `/^(\s*)(\d+)\.\s(.*)$/` → if body is empty, remove prefix; else insert `\n$1${num + 1}. `.
   - Quote: optional — if not needed, keep focus strictly on lists per `FR-14`.
3. Return `{ content, selection }` cleanly.

#### 2.3 — Keyboard Toolbar Component (`FR-12`, `FR-17`)

```
src/editor/
  EditorToolbar.tsx    # Scrollable horizontal bar above keyboard
```

- Renders inside `KeyboardAvoidingView` right below the body `TextInput` (above keyboard).
- Touch targets at least **44×44** (per Section 9 Design rules).
- Theme-aware (`theme.panel`, `theme.border`, `theme.text`, `theme.muted`).
- `Undo` / `Redo` buttons disabled visually when `past.length === 0` / `future.length === 0`.
- When `format === 'html'`, displays only `Undo` / `Redo` (plus a subtle `HTML` badge) so Markdown syntax isn't accidentally injected into HTML notes.

#### 2.4 — Unit Tests (`Section 10`)

```
src/editor/__tests__/
  transforms.test.ts       # wrapSelection, toggleLinePrefix, cycleHeading, link, list continuation
  direction.test.ts        # Arabic, English, mixed, empty text
  history.test.ts          # push, undo, redo, max cap
```

### Deliverables (End of Phase 2)
- [x] All 11 toolbar buttons functional (`FR-12`, `FR-13`)
- [x] List continuation works for bullets, numbered lists, and checkboxes (`FR-14`)
- [x] Unit tests pass for transforms, list continuation, direction detection, and undo/redo (`npx jest src/editor/`)

---

# Phase 3: Edit / Preview Toggle & Reader Contract (Days 11–13)

> **Goal:** Let users switch seamlessly between Edit and Preview inside the editor (`FR-15`, `FR-17`), sharing Dev 4's renderer without being blocked by Dev 4's timeline.

### Tasks

#### 3.1 — Preview Renderer Bridge (`FR-15`)

```
src/editor/
  preview-fallback.ts  # Lightweight offline MD/HTML-to-HTML fallback (using markdown-it + sanitize-html)
  EditorPreview.tsx    # WebView component rendering the generated HTML page
```

- **Contract with Dev 4:** Agree on `renderNoteToHTML(note: Note, theme: Theme, options?: { fontSize?: number; direction?: Direction }): string`.
- **Fallback until Dev 4 merges:** `preview-fallback.ts` uses `markdown-it` (for Markdown) and `sanitize-html` (stripping `<script>`, `<iframe>`, `<form>`, `on*` attributes, and `javascript:` links per Section 10 Safety rules) styled with `theme` colors. Once Dev 4 merges `src/reader/`, swap the single import in `EditorPreview.tsx` to Dev 4's `renderNoteToHTML`.
- **WebView safety (`FR-21`, Section 10):**
  - `originWhitelist={['about:blank']}`
  - `javaScriptEnabled={false}` (no scripts run in Preview)
  - No remote images/network calls

#### 3.2 — Edit / Preview Header Toggle (`FR-15`, `FR-17`)

Update [app/note/[id]/edit.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/edit.tsx):
- Add a clean segmented toggle **`Edit | Preview`** in the header (touch target ≥ 44 px height).
- Switching to `Preview`:
  - Immediately calls `save()` so no unsaved edits are lost.
  - Dismisses keyboard (`Keyboard.dismiss()`).
  - Shows `<EditorPreview note={note} />`.
- Switching back to `Edit`:
  - Restores the `TextInput` + `EditorToolbar` with current `note.title` and `note.content`.
- Works identically for both `markdown` and `html` notes (`FR-17`).

### Deliverables (End of Phase 3)
- [x] `Edit | Preview` toggle works for both Markdown and HTML notes (`FR-15`, `FR-17`)
- [x] Preview renders safely with no script execution
- [x] Zero duplication once wired to Dev 4's `renderNoteToHTML`

---

# Phase 4: Copy Markdown, Export `.md` & Polish (Days 14–16)

> **Goal:** Implement `FR-70` and `FR-71` using Expo SDK 58 APIs, expose them for Dev 4's Reader top bar, and test everything on a real phone (including Arabic).

### Tasks

#### 4.1 — Export Utilities (`FR-70`, `FR-71`)

```
src/editor/
  export.ts            # copyNoteAsMarkdown, exportNoteAsMarkdown, sanitizeFilename
  index.ts             # Public exports for edit screen and Dev 4 Reader
```

**`src/editor/export.ts`** (verified against installed `expo-clipboard` and `expo-file-system` v58 `File`/`Paths` APIs):
```typescript
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Note } from '../data/types';

export function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'untitled';
}

export async function copyNoteAsMarkdown(note: Pick<Note, 'content'>): Promise<boolean> {
  return Clipboard.setStringAsync(note.content);
}

export async function exportNoteAsMarkdown(
  note: Pick<Note, 'title' | 'content'>,
): Promise<void> {
  const filename = `${sanitizeFilename(note.title)}.md`;
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(note.content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/markdown',
    dialogTitle: filename,
    UTI: 'net.daringfireball.markdown',
  });
}
```

#### 4.2 — Wire Export Actions into Editor Header & Overflow Menu

- Add an overflow (`⋯`) or action button in [app/note/[id]/edit.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/edit.tsx) with:
  - **Copy MD** → calls `copyNoteAsMarkdown(note)` and shows brief confirmation (`Alert` or subtle status text `"Copied!"`) (`FR-70`).
  - **Export `.md`** → calls `exportNoteAsMarkdown(note)` to save `.md` and open the phone share sheet (`FR-71`).
- Also add unit tests for `sanitizeFilename` in `src/editor/__tests__/export.test.ts`.

### Deliverables (End of Phase 4)
- [x] `Copy as Markdown` copies full source text (Arabic & English) to clipboard (`FR-70`)
- [x] `Export as Markdown` writes `.md` file and opens share sheet (`FR-71`)
- [x] `src/editor/index.ts` exports utilities ready for Dev 4's Reader top bar
- [x] `npx tsc --noEmit` and `npx jest` pass cleanly

---

## Timeline & Integration Flow

```mermaid
gantt
    title Dev 3 (Editor & Export) — Phased Timeline
    dateFormat  YYYY-MM-DD
    axisFormat  %b %d

    section Dev 3 (Editor & Export)
    P1 - Core Editor, Direction & History    :d3p1, 2026-12-03, 3d
    P2 - Toolbar, Transforms & List Cont.    :d3p2, after d3p1, 4d
    P3 - Edit/Preview Toggle & Fallback      :d3p3, after d3p2, 3d
    P4 - Copy MD, Export .md & Phone QA      :d3p4, after d3p3, 3d

    section Integration
    Swap preview fallback to Dev 4 renderer  :milestone, 2026-12-14, 0d
```

---

## Requirements Traceability

| Requirement | Description | Phase | Files |
|---|---|---|---|
| **FR-10** | Multiline editor with title field | P1 | `app/note/[id]/edit.tsx` |
| **FR-11** | Autosave (~1s idle + on leave) | P1 | `app/note/[id]/edit.tsx`, `src/state/note-store.ts` |
| **FR-12** | Toolbar above keyboard (11 actions) | P2 | `src/editor/EditorToolbar.tsx`, `src/editor/history.ts` |
| **FR-13** | Wrap selection or insert at cursor | P2 | `src/editor/transforms.ts` |
| **FR-14** | List continuation on Enter + end on empty | P2 | `src/editor/list-continuation.ts` |
| **FR-15** | Edit / Preview toggle (shared renderer) | P3 | `src/editor/EditorPreview.tsx`, `app/note/[id]/edit.tsx` |
| **FR-16** | Arabic & English typing + direction setting | P1 | `src/editor/direction.ts`, `app/note/[id]/edit.tsx` |
| **FR-17** | HTML notes in monospace + Preview toggle | P1 + P3 | `app/note/[id]/edit.tsx`, `src/editor/EditorPreview.tsx` |
| **FR-70** | Copy as Markdown to clipboard | P4 | `src/editor/export.ts` |
| **FR-71** | Export `.md` file + share sheet | P4 | `src/editor/export.ts` |

---

## Verification Plan

### Automated Tests

```bash
# TypeScript strict check
npx tsc --noEmit

# Pure editor unit tests (transforms, list continuation, direction, history, filename)
npx jest src/editor/ --verbose
```

### Manual Verification (Real Phone — Android & iOS)

| Check | Phase | How |
|---|---|---|
| Autosave on typing & back navigation | P1 | Type title + body, wait 2s or press back immediately, reopen note and confirm changes persist |
| Mixed Arabic & English typing | P1 | Switch direction setting (`Auto` / `RTL` / `LTR`), type Arabic + English paragraph, verify alignment |
| HTML monospace & Preview | P1 + P3 | Open `HTML Basics` sample note in Edit → confirm monospace font; switch to Preview → confirm rendered without running scripts |
| Toolbar wrapping & insertion | P2 | Select a word → tap Bold/Italic/Code/Link; tap at cursor → verify placeholder selected; test Heading/Quote/Lists/Undo/Redo |
| List continuation (`FR-14`) | P2 | Type `- item`, press Enter → creates `- `; press Enter on empty `- ` → exits list; verify `1. ` increments to `2. ` and `- [x] ` continues as `- [ ] ` |
| Copy & Export `.md` | P4 | Tap Copy MD → paste in another app; tap Export `.md` → save/share file and verify UTF-8 Arabic + English content |
