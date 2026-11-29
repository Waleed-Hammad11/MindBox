# MindBox — Implementation Plan: Dev 5 (Highlights & Final Testing)

> **Project:** MindBox (Offline Notes App)
> **Stack:** TypeScript + Expo (React Native)
> **Scope:** Dev 5 — Highlights, Comments & Final QA (`FR-50` to `FR-56`, plus `site_features_en.md` enhancements)
> **Owned Folders:** `src/highlights/`, `src/reader/highlight-script.ts`

---

## Goal

Deliver persistent 4-color text highlights and Markdown/LaTeX comments inside both Markdown View and HTML View (`FR-50`–`FR-56`), anchored reliably via `exact` + `prefix` + `suffix` context, plus the slide-in Notes panel, multi-mode comment editor, and full end-to-end verification across all milestones (`M0`–`M6`).

---

## Dependencies & Team Agreements

| Integration Point | Owner | How Dev 5 Connects |
|---|---|---|
| `bridge.ts` (`SELECTION`, `HIGHLIGHT_TAPPED`, `SET_HIGHLIGHTS`, `SCROLL_TO_HIGHLIGHT`) | Dev 4 & Dev 5 | Typed app ↔ WebView JSON message contract |
| `getHighlights`, `createHighlight`, `updateHighlight`, `deleteHighlight` | Dev 1 | SQLite & FakeDB persistence (`FR-55`) |
| `renderCommentToHtml`, `renderNoteBody` | Dev 4 | Safe Markdown + offline LaTeX `$...$`/`$$...$$` rendering for comments & hover tooltips |
| `buildExportMarkdown`, `buildNotesSummaryMarkdown` | Dev 3 | Embeds `==highlights==` and `[^c1]` footnotes in exported `.md` |

---

# Phase 1: Pure Highlight Matching & WebView Selection Script (Days 4–7)

> **Goal:** Implement deterministic `exact` + `prefix` + `suffix` matching (`Section 6 & 10`) and DOM text selection + `<mark>` wrapping inside the Reader WebView (`FR-50`, `FR-56`).

### Tasks

#### 1.1 — Pure Context Matcher ([src/highlights/matcher.ts](file:///d:/projects/MindBox/src/highlights/matcher.ts))
- `findHighlightRange(plainText, { exact, prefix, suffix })`:
  - Finds all occurrences of `exact` in `plainText`.
  - Disambiguates repeated occurrences by scoring character-by-character match with `prefix` (up to 30 chars before) and `suffix` (up to 30 chars after).
  - Returns `null` if the note was edited and `exact` no longer exists.
- `matchHighlights(plainText, highlights)`:
  - Sorts found highlights by document offset (`start` ascending).
  - Keeps unmatched highlights (`found: false`) at the end so they appear in the Notes panel with `"Not found in text"` instead of being deleted (`Section 6`).

#### 1.2 — DOM Highlight & Selection Script ([src/reader/highlight-script.ts](file:///d:/projects/MindBox/src/reader/highlight-script.ts))
- Runs inside `#note-body` for **both Markdown and HTML notes** (`FR-56`).
- Uses `TreeWalker(NodeFilter.SHOW_TEXT)` + `range.toString()` so text extraction matches DOM wrapping identically across block elements.
- Wraps each matched range in `<mark class="hl" data-highlight-id="..." data-color="...">`.
- Adds `.has-comment` (dotted underline) and `data-comment-html` for hover tooltip rendering (`FR-51`, `Section 3`).
- Listens to `selectionchange` / `mouseup` / `touchend` → emits `SELECTION` (`exact`, `prefix`, `suffix`, `rect`).
- Listens to clicks on `mark.hl` (when selection is collapsed) → emits `HIGHLIGHT_TAPPED`.
- Implements `SCROLL_TO_HIGHLIGHT` with smooth scrolling and `.hl-flash` animation (`FR-54`).

---

# Phase 2: Selection Toolbar & Quick Highlight Popup (Days 8–10)

> **Goal:** Give users instant 1-tap highlighting, comment creation, selection copying, and tap-to-edit highlight popups (`FR-50`, `FR-51`, `FR-52`).

### Tasks

#### 2.1 — Selection Toolbar ([src/highlights/SelectionToolbar.tsx](file:///d:/projects/MindBox/src/highlights/SelectionToolbar.tsx))
- Bottom-center floating pill (`#111111` popover surface) appearing whenever text is selected in Rendered mode.
- **4 color dots** (`yellow`, `green`, `blue`, `pink` — 44 px touch targets). Tapping saves the highlight immediately (`FR-51`).
- **Comment (`💬`)** button creates the highlight (default yellow) and opens the comment editor (`FR-51`).
- **`MD`** button copies the selected text directly (`site_features_en.md`).

#### 2.2 — Highlight Popup ([src/highlights/HighlightPopup.tsx](file:///d:/projects/MindBox/src/highlights/HighlightPopup.tsx))
- Opens on `HIGHLIGHT_TAPPED` (`FR-52`):
  - Switch between the 4 colors instantaneously.
  - Edit or clear comment inline (16 px font prevents iOS auto-zoom).
  - Expand (`⤢`) into full Comment Editor.
  - Delete highlight (`trash-2`).

---

# Phase 3: Notes Panel & Multi-Mode Comment Editor (Days 11–13)

> **Goal:** Build the slide-in Notes panel (`FR-53`, `FR-54`) and the Markdown + LaTeX comment editor (`site_features_en.md`).

### Tasks

#### 3.1 — Notes Panel ([src/highlights/NotesPanel.tsx](file:///d:/projects/MindBox/src/highlights/NotesPanel.tsx))
- Triggered from the Reader top bar (`Notes` button with badge showing highlight count — `FR-53`).
- Lists highlights in document order with color bar, quoted text, comment, and `"Not found in text"` indicator for orphaned highlights.
- Actions per item: **Go to** (scroll + flash — `FR-54`), **Edit**, **Open (`⤢`)**, **Delete**.
- **Copy all** button copies formatted highlights & comments as Markdown.

#### 3.2 — Comment Editor ([src/highlights/CommentEditorModal.tsx](file:///d:/projects/MindBox/src/highlights/CommentEditorModal.tsx))
- Modes: `Full` / `Split` / `Mini` + tabs `Edit | Both | Preview`.
- Live preview renders escaped HTML + Markdown + `==highlight==` + offline LaTeX math (`$...$` / `$$...$$`).
- Autosaves existing comments (~600 ms debounce); `Save` / `Ctrl+Enter` commits new comments.

---

# Phase 4: Persistence Wiring & Final Testing (Days 14–16)

> **Goal:** Verify persistence across restarts (`FR-55`), fix integration race conditions, and complete automated + manual QA across all milestones (`M0`–`M6`).

### Tasks
- Wire `getDB().getHighlights / createHighlight / updateHighlight / deleteHighlight` into [app/note/[id]/index.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/index.tsx).
- Fix `useNoteStore` cleanup/load race so navigating `Edit` → Back → `Reader` always loads the flushed save.
- Automated test suites:
  - `src/highlights/__tests__/matcher.test.ts` (context disambiguation & orphan preservation)
  - `src/highlights/__tests__/highlights-flow.test.ts` (DB CRUD persistence & cascading delete)
  - `src/state/__tests__/note-store.test.ts` (autosave debounce & cleanup flush)
  - Full team suite (`src/data/`, `src/editor/`, `src/domain/markdown/`, `src/highlights/`, `src/state/`)

---

## Verification Plan

```bash
# 1. TypeScript strict check
npx tsc --noEmit

# 2. All unit & integration tests
npx jest --verbose

# 3. Expo Metro web bundle check
npx expo export --platform web --output-dir .tmp-web-check
```

### Final Real-Phone QA Checklist (`M0`–`M6`)
- [x] **M0–M1:** Create nested folders, Markdown/HTML notes, rename, move (prevent circular), delete with accurate subfolder/note/highlight counts, search (EN + AR), survive restart.
- [x] **M2–M4:** Markdown + sanitized HTML render with zero script execution; 6 themes, font size `70%–220%`, `Auto/RTL/LTR` update without reload; Tree Index with Depth 1–3, collapse/expand, copy section; scroll memory & progress bar.
- [x] **M3 Editor:** 11 toolbar buttons, list continuation (`-`, `1.`, `- [ ]`), Arabic/English direction, HTML monospace, Edit/Preview toggle, autosave.
- [x] **M5 Highlights:** Select text in Markdown & HTML views, 4 colors, comments (inline + full Markdown/LaTeX editor), Notes panel jump + flash, `"Not found in text"` preservation, survive restart.
- [x] **M6 Export:** Copy MD (`==highlight==` + `[^c1]`), Export `.md`, `.html`, `.pdf`.
