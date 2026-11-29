# MindBox — Implementation Plan: Dev 4 (Reader)

> **Project:** MindBox (Offline Notes App)
> **Stack:** TypeScript + Expo (React Native)
> **Scope:** Dev 4 — Reader (`FR-20` to `FR-31`, `FR-40` to `FR-43`)
> **Owned Folders:** `app/note/[id]/index.tsx`, `src/reader/`, `src/domain/markdown/`

---

## Goal

Build MindBox's WebView-based Reader (`app/note/[id]/index.tsx`), pure Markdown/HTML cleaning pipeline (`src/domain/markdown/`), and typed app ↔ WebView bridge (`src/reader/bridge.ts`). The Reader must match the reference document styling (dark theme by default, colored H1–H4 headings, centered 880 px column, callout boxes, horizontally scrollable tables), support mixed Arabic + English with Auto/RTL/LTR direction, update theme/font size/direction **instantly without reloading the WebView**, track reading progress & scroll position, and provide an interactive slide-in Table of Contents.

---

## Dependencies & Team Agreements

| Integration Point | Owner | How It Connects |
|---|---|---|
| `bridge.ts` message protocol | **Dev 4** (with Dev 5) | Defined in **Phase 1** so Dev 5 can build selection/highlights in parallel without waiting |
| `renderNoteToHTML(note, theme, options)` | **Dev 4** | Consumed by **Dev 3**'s [EditorPreview.tsx](file:///d:/projects/MindBox/src/editor/EditorPreview.tsx) (replacing `preview-fallback.ts`) |
| `copyNoteAsMarkdown`, `exportNoteAsMarkdown` | **Dev 3** | Reused in Reader's top bar / overflow (`⋯`) menu (`FR-70`, `FR-71`) |
| `useNoteStore`, `useSettingsStore`, `useTheme()` | **Dev 1** | Supplies note data plus persisted `theme`, `fontSize`, and `direction` |
| `src/reader/highlight-script.ts` hook point | **Dev 5** | Dev 4's WebView & `bridge.ts` expose `SET_HIGHLIGHTS`, `SCROLL_TO_HIGHLIGHT`, `SELECTION`, `HIGHLIGHT_TAPPED` |

---

## Open Questions

> [!WARNING]
> 1. **Per-note scroll position persistence (`FR-31`):** `settings` table in SQLite only stores `theme`, `font_size`, and `direction` (Section 6). Should scroll positions be stored in an in-memory map + lightweight `scroll_positions` JSON setting or `AsyncStorage`/file? Keeping a debounced JSON map under a dedicated `scroll_positions` helper in `src/reader/scroll-storage.ts` (backed by `File`/`Paths.document` on native and `localStorage` on web) avoids altering Dev 1's SQLite schema!
> 2. **Rendered / Source switch (`FR-23`):** In Source mode, display raw note text in a native `ScrollView` with monospace `<Text selectable>` so switching back to Rendered doesn't lose scroll or feel sluggish.
> 3. **CSP & No Network (`Section 10`):** Add `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">` inside the generated HTML and strip external `<img>` / `src` attributes during HTML cleaning so zero network requests can ever occur.

---

# Phase 1: Bridge Contract, Markdown Renderer, HTML Cleaner & TOC Extraction (Days 3–6)

> **Goal:** Establish the `bridge.ts` contract (unblocking Dev 5), implement and unit-test pure Markdown → HTML rendering, HTML sanitization (`FR-20`–`FR-22`, `FR-25`, `FR-26`), and `h1`–`h3` TOC extraction (`FR-40`).

### Tasks

#### 1.1 — Typed Bridge Contract (`src/reader/bridge.ts`)

Defines every Section 5 message once and shares it across React Native and the injected WebView script:

```typescript
import type { Direction, Highlight, HighlightColor, ThemeMode } from '../data/types';

export interface TocHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

export interface SelectionPayload {
  exact: string;
  prefix: string;
  suffix: string;
  rect: { top: number; left: number; width: number; height: number };
}

export type AppToReaderMessage =
  | { type: 'SET_THEME'; mode: ThemeMode; cssVars: Record<string, string> }
  | { type: 'SET_FONT_SIZE'; percent: number }
  | { type: 'SET_DIRECTION'; direction: Direction }
  | { type: 'SET_HIGHLIGHTS'; highlights: Highlight[] }
  | { type: 'SCROLL_TO_HEADING'; headingId: string }
  | { type: 'SCROLL_TO_HIGHLIGHT'; highlightId: string }
  | { type: 'RESTORE_SCROLL'; ratio: number };

export type ReaderToAppMessage =
  | { type: 'READY' }
  | { type: 'TOC'; headings: TocHeading[] }
  | { type: 'ACTIVE_HEADING'; headingId: string | null }
  | { type: 'SCROLL_PROGRESS'; progress: number } // 0..1 for FR-27 & FR-31
  | { type: 'SELECTION'; payload: SelectionPayload }
  | { type: 'HIGHLIGHT_TAPPED'; highlightId: string; color: HighlightColor }
  | { type: 'LINK_TAPPED'; url: string };
```

#### 1.2 — Pure HTML Cleaner (`src/domain/markdown/sanitize.ts`)

```
src/domain/markdown/
  sanitize.ts          # Strips unsafe tags/attributes/schemes & external media
  render-markdown.ts   # markdown-it pipeline + callouts + task lists + table wrappers
  toc.ts               # Extracts h1..h3 headings with deterministic slug IDs
  index.ts             # Re-exports
```

**Security & Cleaning Rules (`FR-21`, `FR-22`, Section 10):**
- Uses `sanitize-html` (already verified in Jest & Metro) allowing safe inline HTML (`<span>`, `<mark>`, `<div class="box">`, `<div class="gold">`, `<details>`, `<summary>`, `<table>`, `<input type="checkbox" disabled>`).
- Strips `<script>`, `<iframe>`, `<form>`, `<object>`, `<embed>`, `<svg>`, all `on*` event attributes, `javascript:` / `data:` links, and `<img>` (offline-only rule: *"Do not load images or files from the internet"*).

#### 1.3 — Markdown Pipeline, Callouts, Tables & TOC (`FR-20`, `FR-25`, `FR-26`, `FR-40`)

- **Markdown (`render-markdown.ts`):**
  - Configures `markdown-it` (`html: true`, `linkify: true`, `breaks: false`).
  - Converts blockquotes beginning with `[!note]` into `<div class="box">` and `[!gold]` into `<div class="gold">` (`FR-25`).
  - Converts task list items `- [ ] ` / `- [x] ` into disabled checkboxes (`FR-20`).
  - Wraps `<table>...</table>` inside `<div class="table-wrap">...</div>` so wide tables scroll horizontally inside their own container (`FR-26`).
  - Injects deterministic `id` attributes (`h-0`, `h-1`, ...) on `<h1>`–`<h3>` tags and `dir="auto"` on block elements (`p`, `li`, `blockquote`, `h1`–`h6`, `td`, `th`) for `Auto` mixed Arabic/English paragraphs (`FR-29`).
- **TOC Extraction (`toc.ts`):**
  - Pure function `extractTocFromHtml(html: string): TocHeading[]` extracting `h1`–`h3` IDs and plain text (`FR-40`).

#### 1.4 — Unit Tests (`Section 10`)

```
src/domain/markdown/__tests__/
  sanitize.test.ts     # Scripts, iframes, forms, onclick, javascript:, external img stripped; safe inline HTML preserved
  render.test.ts       # Headings, lists, task lists, callouts [!note]/[!gold], table wrapper, RTL/LTR
  toc.test.ts          # h1-h3 extraction, ignores h4-h6, handles Arabic + English headings
```

### Deliverables (End of Phase 1)
- [x] `src/reader/bridge.ts` locked and shared with Dev 5
- [x] `src/domain/markdown/` implemented with `renderNoteBody`, `cleanHtml`, and `extractTocFromHtml`
- [x] Unit tests pass via `npx jest src/domain/markdown/`

---

# Phase 2: HTML Page Template, Reader Script & WebView Shell (Days 7–10)

> **Goal:** Assemble the complete offline HTML document (`renderNoteToHTML`), build the WebView component, add the top reading progress bar (`FR-27`), and remember per-note scroll position (`FR-31`).

### Tasks

#### 2.1 — Theme CSS Variables & HTML Template (`src/reader/template.ts`)

- Defines `themeToCssVars(theme: Theme)` mapping every token from [colors.ts](file:///d:/projects/MindBox/src/theme/colors.ts) (`--bg`, `--text`, `--muted`, `--h1`, `--h2`, `--h3`, `--h4`, `--border`, `--panel`, `--callout`, `--gold-callout`, `--gold-border`).
- Exports `renderNoteToHTML(note: Pick<Note, 'title' | 'format' | 'content'>, theme: Theme, options?: { fontSize?: number; direction?: Direction; initialScrollRatio?: number }): string`:
  - Matches the contract used by Dev 3's `EditorPreview.tsx` (`FR-15`).
  - Uses CSS custom properties (`var(--bg)`, `var(--h1)`, etc.) so `SET_THEME`, `SET_FONT_SIZE`, and `SET_DIRECTION` update styling instantaneously in Phase 3 without reloading the page!
  - Layout matches Section 9: `font-size: 17px` base scaled by `fontSize%`, `line-height: 1.85`, centered column `max-width: 880px`, `16px` horizontal padding, Arabic-capable font stack.
  - Includes `.table-wrap { overflow-x: auto; }` and `body { overflow-x: hidden; }` (`FR-26`).

#### 2.2 — App-Only Injected Reader Script (`src/reader/reader-script.ts`)

Runs inside the WebView (the **only** script allowed; user HTML is sanitized first):
- On load: collects `h1`–`h3` elements, posts `{ type: 'TOC', headings }`, restores scroll ratio if provided, and posts `{ type: 'READY' }`.
- On scroll (throttled via `requestAnimationFrame`):
  - Computes `progress = scrollTop / maxScroll` (`0..1`) and posts `{ type: 'SCROLL_PROGRESS', progress }` (`FR-27`, `FR-31`).
  - Finds the active heading near the top of the viewport and posts `{ type: 'ACTIVE_HEADING', headingId }` (`FR-42`).
- Link click listener: intercepts `<a href="...">` clicks; allows `#anchor` internal jumps, and for external `http(s):` / `mailto:` links calls `event.preventDefault()` and posts `{ type: 'LINK_TAPPED', url }` (`Section 10`).
- Message listener (`window.addEventListener('message', ...)` & `document`): handles `SET_THEME`, `SET_FONT_SIZE`, `SET_DIRECTION`, `SCROLL_TO_HEADING`, and `RESTORE_SCROLL`.

#### 2.3 — WebView Wrapper & Scroll Memory (`src/reader/ReaderWebView.tsx`, `src/reader/scroll-storage.ts`)

- `ReaderWebView.tsx`: wraps `react-native-webview` (and `<iframe srcDoc>` fallback on `Platform.OS === 'web'` for web testing), exposes imperative `postMessage(msg: AppToReaderMessage)` via `injectJavaScript` + ref, and dispatches `ReaderToAppMessage` callbacks.
- `ProgressBar.tsx`: slim 3 px bar at top of Reader driven by `progress` (`0..1`) using `theme.h2` (`FR-27`).
- `scroll-storage.ts`: saves/restores per-note scroll ratio (`0..1`) debounced on scroll and flushed on unmount (`FR-31`).

### Deliverables (End of Phase 2)
- [x] `renderNoteToHTML` exported from `src/reader/index.ts` (Dev 3 can switch `EditorPreview.tsx` to use it)
- [x] Markdown and HTML notes render inside WebView with zero user scripts executing (`FR-20`, `FR-21`, `FR-22`)
- [x] Progress bar tracks scrolling (`FR-27`) and scroll position restores on reopen (`FR-31`)

---

# Phase 3: Instant Settings, Rendered/Source Toggle & External Links (Days 11–13)

> **Goal:** Wire instant Dark/Light theme, Font Size (`A−` / `A+` / reset, `70%–200%`), and Direction (`Auto → RTL → LTR`) updates without reloading the WebView (`FR-28`–`FR-30`), plus the Rendered/Source switch (`FR-23`) and external link confirmation.

### Tasks

#### 3.1 — Instant `postMessage` Updates (`FR-28`, `FR-29`, `FR-30`)

- Subscribe to `useSettingsStore` (`theme`, `fontSize`, `direction`, `setTheme`, `setFontSize`, `setDirection`) inside `app/note/[id]/index.tsx`.
- **No reload rule (Section 10 Performance):** Memoize the initial `html` string per `[note.id, note.updatedAt]` (using initial settings at load time), and send subsequent changes via `webViewRef.current?.postMessage(...)`:
  - `SET_THEME` updates CSS custom properties (`document.documentElement.style.setProperty(...)`) instantly.
  - `SET_FONT_SIZE` updates `document.documentElement.style.setProperty('--font-scale', ...)` (`70%` to `200%`, step `10%`, reset `100%`).
  - `SET_DIRECTION` updates `<html dir="rtl|ltr|auto">` and block-level `dir` attributes (`Auto` lets each paragraph follow its first strong letter).

#### 3.2 — Rendered / Source Switch (`FR-23`)

```
src/reader/
  SourceView.tsx       # Native ScrollView + monospace Text displaying raw note.content
```

- Segmented pill **`Rendered | Source`** below or inside the Reader bar.
- In `Source` mode: renders `note.content` in monospace with `selectable`, respecting `fontSize` and `direction`.

#### 3.3 — External Link Confirmation (`Section 10`)

- On `LINK_TAPPED`: show `ConfirmDialog` (reusing Dev 2's [ConfirmDialog](file:///d:/projects/MindBox/src/components/ConfirmDialog.tsx)):
  - *"Open external link?"* + URL preview → on Confirm, call `Linking.openURL(url)`.

### Deliverables (End of Phase 3)
- [x] Theme, font size (`70%–200%` + reset), and direction (`Auto → RTL → LTR`) update instantly without WebView reload (`FR-28`–`FR-30`)
- [x] `Rendered | Source` toggle displays raw monospace source (`FR-23`)
- [x] External links ask confirmation before opening phone browser

---

# Phase 4: Table of Contents Panel, Top Bar & Overflow Menu (Days 14–16)

> **Goal:** Build the slide-in Index (TOC) panel (`FR-40`–`FR-43`), finalize the compact Reader top bar with overflow (`⋯`) menu for small phones (`Section 8`), and connect Copy MD / Export `.md` / Edit.

### Tasks

#### 4.1 — Slide-In TOC Panel (`FR-40` to `FR-43`)

```
src/reader/
  TocPanel.tsx         # Slide-in drawer/modal listing h1..h3 headings
```

- Triggered by the **Index** button in the top bar (`FR-41`).
- Displays hierarchical indentation for `H1`, `H2`, `H3` with matching heading colors (`theme.h1`, `theme.h2`, `theme.h3`) or muted hierarchy.
- Highlights `activeHeadingId` (`FR-42`) updated live from `ACTIVE_HEADING` messages.
- Tapping any item sends `{ type: 'SCROLL_TO_HEADING', headingId }` to the WebView and closes the panel (`FR-43`).
- Empty state when note has no `h1`–`h3` headings: `"No headings in this note"`.

#### 4.2 — Reader Top Bar & Overflow Menu (`Section 8`, `FR-28`–`FR-30`)

```
src/reader/
  ReaderTopBar.tsx     # Primary actions + overflow (⋯) menu for small screens
  index.ts             # Public exports including renderNoteToHTML
```

- **Always visible in top bar (44×44 targets):**
  - **Index** (TOC button)
  - **Notes** (placeholder badge `0` hook for Dev 5's highlights panel)
  - **Rendered / Source** toggle
  - **Edit** button → navigates to `/note/[id]/edit`
  - **⋯** Overflow menu button
- **Inside Overflow (`⋯`) menu / Font bar** (keeps small phone screens uncluttered):
  - Font size controls: **`A−`**, **`100%` (Reset)**, **`A+`** (`FR-28`)
  - Direction cycle: **`Auto` / `RTL` / `LTR`** (`FR-29`)
  - Theme toggle: **`Dark` / `Light`** (`FR-30`)
  - **Copy as Markdown** (calls Dev 3's `copyNoteAsMarkdown`) (`FR-70`)
  - **Export as `.md`** (calls Dev 3's `exportNoteAsMarkdown`) (`FR-71`)

#### 4.3 — Full Reader Screen Assembly (`app/note/[id]/index.tsx`)

Replace the placeholder in [app/note/[id]/index.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/index.tsx) with the full Reader combining `ReaderTopBar`, `ProgressBar`, `ReaderWebView` / `SourceView`, `TocPanel`, and link confirmation dialog.

### Deliverables (End of Phase 4)
- [x] TOC slide-in panel opens, highlights active heading, scrolls on tap, and closes (`FR-40`–`FR-43`)
- [x] Top bar fits cleanly on small phones with `⋯` overflow menu
- [x] `npx tsc --noEmit` and `npx jest` pass
- [x] Dev 4 scope complete and ready for Dev 5's Highlights integration

---

## Timeline & Integration View

```mermaid
gantt
    title Dev 4 (Reader) — Phased Timeline
    dateFormat  YYYY-MM-DD
    axisFormat  %b %d

    section Dev 4 (Reader)
    P1 - Bridge, Sanitize, MD & TOC Pure Logic :d4p1, 2026-12-03, 4d
    P2 - Template, Script, WebView & Progress  :d4p2, after d4p1, 4d
    P3 - Instant Settings, Source & Links      :d4p3, after d4p2, 3d
    P4 - TOC Panel, Top Bar & Overflow Menu    :d4p4, after d4p3, 3d

    section Team Handoffs
    Bridge contract ready for Dev 5            :milestone, 2026-12-05, 0d
    renderNoteToHTML ready for Dev 3 Preview   :milestone, 2026-12-10, 0d
```

---

## Requirements Traceability

| Requirement | Description | Phase | Files |
|---|---|---|---|
| **FR-20** | Render Markdown (headings, lists, tasks, tables, code, quotes, links) | P1 + P2 | `src/domain/markdown/render-markdown.ts`, `src/reader/template.ts` |
| **FR-21** | Render HTML notes without running user scripts | P1 + P2 | `src/domain/markdown/sanitize.ts`, `src/reader/ReaderWebView.tsx` |
| **FR-22** | Allow cleaned inline HTML inside Markdown | P1 | `src/domain/markdown/sanitize.ts` |
| **FR-23** | Switch between Rendered and Source (monospace) | P3 | `src/reader/SourceView.tsx`, `app/note/[id]/index.tsx` |
| **FR-24** | Reference layout (880 px column, 1.85 line height, colored headings) | P2 | `src/reader/template.ts` |
| **FR-25** | Callout boxes (`[!note]`, `[!gold]`) | P1 + P2 | `src/domain/markdown/render-markdown.ts`, `src/reader/template.ts` |
| **FR-26** | Tables scroll horizontally inside their own box | P1 + P2 | `src/domain/markdown/render-markdown.ts`, `src/reader/template.ts` |
| **FR-27** | Reading progress bar at the top | P2 | `src/reader/ProgressBar.tsx`, `src/reader/reader-script.ts` |
| **FR-28** | Font size `A−` / `A+` / reset (70%–200%, saved) | P3 | `src/reader/ReaderTopBar.tsx`, `src/reader/reader-script.ts` |
| **FR-29** | Direction button cycles Auto → RTL → LTR | P3 | `src/domain/markdown/render-markdown.ts`, `src/reader/reader-script.ts` |
| **FR-30** | Theme Dark/Light applied instantly and saved | P3 | `src/reader/template.ts`, `src/reader/reader-script.ts` |
| **FR-31** | Remember scroll position per note | P2 | `src/reader/scroll-storage.ts`, `src/reader/reader-script.ts` |
| **FR-40** | Build TOC automatically from `h1`–`h3` | P1 | `src/domain/markdown/toc.ts` |
| **FR-41** | Open TOC from Index button as slide-in panel | P4 | `src/reader/TocPanel.tsx` |
| **FR-42** | Highlight heading currently being read | P2 + P4 | `src/reader/reader-script.ts`, `src/reader/TocPanel.tsx` |
| **FR-43** | Tap TOC entry scrolls to heading and closes panel | P4 | `src/reader/TocPanel.tsx`, `app/note/[id]/index.tsx` |

---

## Verification Plan

### Automated Tests

```bash
# TypeScript strict check
npx tsc --noEmit

# Pure domain tests (TOC extraction, HTML sanitization, Markdown rendering, callouts, tables)
npx jest src/domain/markdown/ --verbose
```

### Manual Verification (Real Phone — Android & iOS)

| Check | Phase | How |
|---|---|---|
| Markdown & HTML rendering | P2 | Open sample notes `Linked Lists`, `CSS Tables & Callouts`, and `HTML Basics` |
| Script blocking (`FR-21`) | P2 | Create HTML note with `<script>alert(1)</script>` and `<p onclick="alert(2)">` → verify no alert executes |
| Horizontal table scroll (`FR-26`) | P2 | Open wide table on a narrow phone → table scrolls sideways inside its box; page does not |
| Instant theme/font/direction (`FR-28`–`FR-30`) | P3 | Toggle Dark/Light, `A+`/`A−`, and `Auto/RTL/LTR` on `Daily Journal / يوميات` → updates immediately without reload flash |
| Scroll progress & memory (`FR-27`, `FR-31`) | P2 | Scroll halfway down `Study Plan`, leave note, reopen → restores position and updates progress bar |
| TOC navigation (`FR-40`–`FR-43`) | P4 | Open Index on `Study Plan`, scroll to see active heading highlight, tap a heading → scrolls & closes |
| External link confirmation | P3 | Tap `https://...` link → confirmation dialog appears before opening browser |
