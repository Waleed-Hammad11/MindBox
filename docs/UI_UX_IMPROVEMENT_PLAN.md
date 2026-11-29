# MindBox — UI/UX Polish & Bug-Fix Implementation Plan

> **Reference:** 48-page MindBox Design System & UI Screens PDF
> **Scope:** Front-end visual overhaul, UX refinements, and bug fixes across Dev 1–4 (`src/theme/`, `src/components/`, `src/editor/`, `src/reader/`, `app/`)
> **Out of Scope:** Dev 5 Highlights UI (selection toolbar, highlight edit popup, Notes panel) — though design tokens and the `Notes (0)` badge hook are aligned for Dev 5.

---

## Goal

Align MindBox's current functional UI with the attached **Design System & Screen Specs** across Dark & Light themes and RTL/LTR layouts, replace raw emojis (`📁`, `📝`, `🔍`, `⋯`) with crisp vector icons (`@expo/vector-icons`), upgrade cards/sheets/popovers/segmented controls/toasts to match the design tokens, and fix existing UX and state bugs.

---

## Bugs & UX Issues Identified in Current Code

| # | Area | Bug / UX Issue | Fix |
|---|---|---|---|
| **B1** | [FolderCard.tsx](file:///d:/projects/MindBox/src/components/FolderCard.tsx) & [folder-store.ts](file:///d:/projects/MindBox/src/state/folder-store.ts) | Folder rows don't show `"3 folders · 8 notes"` child counts, only name + date | Add `folderCounts: Record<string, { folders: number; notes: number }>` to `useFolderStore` and display crisp `"X folders · Y notes · date"` subtitle |
| **B2** | [FolderBrowser.tsx](file:///d:/projects/MindBox/src/components/FolderBrowser.tsx) | Folder delete confirmation counts subfolders & notes, but omits **highlights** count (PDF Page 23) | Aggregate highlight count across descendant notes in `openDeleteFolderDialog` so confirmation accurately states subfolders, notes, and highlights |
| **B3** | [MovePicker.tsx](file:///d:/projects/MindBox/src/components/MovePicker.tsx) | Tapping a folder immediately moves the item (easy to mis-tap) | Two-step selection: tap row to highlight + checkmark, then tap **`Move here`** primary button (PDF Page 22) |
| **B4** | [app/note/[id]/edit.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/edit.tsx) | Rapid Undo/Redo taps before React state flushes can read stale `history` closure | Maintain a `historyRef` alongside state so rapid Undo/Redo/toolbar taps are always atomic |
| **B5** | [app/note/[id]/index.tsx](file:///d:/projects/MindBox/app/note/%5Bid%5D/index.tsx) & [template.ts](file:///d:/projects/MindBox/src/reader/template.ts) | H1/H2 in Reader have extra bottom border lines not in reference design, and `useFocusEffect` can reuse stale `initialThemeRef` if theme changed elsewhere | Clean up H1/H2 CSS to match Pages 9–10 (`border-bottom: none`), capture latest settings when `html` rebuilds, and move Font Size (`A`) into a fast inline popover in the Reader header |
| **B6** | [ReaderTopBar.tsx](file:///d:/projects/MindBox/src/reader/ReaderTopBar.tsx) & [export.ts](file:///d:/projects/MindBox/src/editor/export.ts) | Copy/Export shows blocking `Alert.alert` instead of a sleek non-blocking toast with Share action (PDF Page 12) | Add a reusable `Toast` banner at the bottom (`"Copied to clipboard"` / `"Saved file.md"` + `Share` button) |
| **B7** | [app/search.tsx](file:///d:/projects/MindBox/app/search.tsx) | Uses separate Stack header + redundant SearchBar below it instead of compact `< [🔍 Search...]` header bar (PDF Page 20) | Hide Stack header on Search screen and render unified top search bar (`<` Back + pill input + clear button) + uppercase `N RESULTS` label |

---

# Phase 1: Design Tokens, Icons & Shared Primitives

> **Goal:** Install `@expo/vector-icons`, expand `src/theme/colors.ts` to match Page 1 of the Design System PDF, and upgrade reusable UI primitives (`Toast`, `SegmentedControl`, `IconBadge`, `ConfirmDialog`, `InputDialog`, `MovePicker`).

### Tasks

#### 1.1 — Install Icon Package
```bash
npx expo install @expo/vector-icons
```
Use `Feather` / `Ionicons` consistently across all screens (replacing every `📁`, `📝`, `🔍`, `✏️`, `🗑️`, `☀️`, `🌙`, `📋`, `📤`, `⋯` emoji).

#### 1.2 — Expand Theme Tokens ([colors.ts](file:///d:/projects/MindBox/src/theme/colors.ts))
- `panel2`: `#333333` (dark) / `#e9ecef` (light)
- `panel3`: `#2d2d2d` (dark) / `#f0f2f5` (light)
- `alternateRow`: `#222222` (dark) / `#fafafa` (light)
- `popover`: `#111111` (dark) / `#ffffff` (light)
- `inputBg`: `#1b1b1b` (dark) / `#f8f9fa` (light)
- Tinted icon badge tokens (`folderIconBg`, `mdIconBg`, `htmlIconBg`)

#### 1.3 — Upgrade Shared Components (`src/components/`)
- `IconBadge.tsx` `[NEW]` — `36×36` (`borderRadius: 10`) tinted icon badge
- `SegmentedControl.tsx` `[NEW]` — pill toggle for `Rendered | Source` and `Edit | Preview`
- `Toast.tsx` `[NEW]` — floating bottom toast with optional action button
- [ConfirmDialog.tsx](file:///d:/projects/MindBox/src/components/ConfirmDialog.tsx) — 50/50 side-by-side buttons (`Cancel` `#333333` + action button)
- [InputDialog.tsx](file:///d:/projects/MindBox/src/components/InputDialog.tsx) — `inputBg` field + 50/50 footer buttons
- [MovePicker.tsx](file:///d:/projects/MindBox/src/components/MovePicker.tsx) — drag-handle bottom sheet (`borderTopRadius: 22`) with selection highlight + `Move here` confirmation

---

# Phase 2: Home, Folder & Search Screens (Dev 2 Polish)

> **Goal:** Upgrade Home, Folder, and Search screens to match Pages 3–8 and 20–21 cleanly across Dark, Light, and RTL layouts.

### Tasks
- **Home (`app/index.tsx`):** Custom header with rounded blue `M` badge + `MindBox`, search & theme icons, tappable `Search notes` pill bar, sectioned `FOLDERS` / `NOTES` flat list rows with 1 px dividers, upgraded `EmptyState` (icon badge + `+ New note` + `Load sample notes`), rounded-square FAB (`borderRadius: 18`), and drag-handle bottom sheet (`New note`, `New HTML note`, `New folder`).
- **Folder Counts (`B1`, `B2`):** Show `"X folders · Y notes · date"` on folder rows and accurate subfolder/note/highlight counts in delete confirmation.
- **Folder Screen (`app/folder/[id].tsx` & `Breadcrumb.tsx`):** Custom `< Folder Name` header with `🔍` and `⋯` actions, refined breadcrumb, `FOLDERS · N` / `NOTES · M` section headers.
- **Search (`app/search.tsx` & `SearchResultCard.tsx`):** Unified top bar (`<` + search pill), `N RESULTS` header, highlighted amber match pills, and upgraded empty no-results state.

---

# Phase 3: Reader Polish & Interactions (Dev 4 Polish)

> **Goal:** Upgrade Reader header, popover menu, font size popover, progress bar, WebView CSS, and export/link dialogs to match Pages 9–14, 19, and 24.

### Tasks
- **Reader Top Bar (`ReaderTopBar.tsx`):** Custom header (`<` Back + title + `A` Font Size popover + `Index` icon + `Notes` icon with badge + `⋯` floating popover menu with Theme, Direction, Copy MD, Export `.md`, Edit, Move to folder, Delete), 3 px progress bar, and `Rendered | Source` segmented toggle.
- **Reader Typography (`template.ts`, `SourceView.tsx`):** Clean borderless headings matching Pages 9–10, refined `.box` / `.gold` callouts & inline code pills, and colored heading lines in `SourceView`.
- **External Link Dialog & Toast (`B6`):** `"Open in browser?"` modal matching Page 24 and non-blocking `Toast` for Copy/Export feedback.

---

# Phase 4: Editor Polish & State Bug Fix (Dev 3 Polish)

> **Goal:** Upgrade Editor header, `Edit | Preview` segmented bar, clean toolbar icons, and fix the Undo/Redo rapid-tap ref bug (`B4`).

### Tasks
- **Editor (`app/note/[id]/edit.tsx`):** Custom header (`<` Back + `Saved · just now` + Preview eye icon + `⋯`), `Edit | Preview` segmented toggle, clean borderless title, and `historyRef` atomic state fix (`B4`).
- **Toolbar (`EditorToolbar.tsx`):** Crisp vector icons matching Page 18 with 44×44 touch targets.

---

## Verification Plan

```bash
npx tsc --noEmit
npx jest --verbose
npx expo export --platform web --output-dir .tmp-web-check
```
