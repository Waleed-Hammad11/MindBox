# MindBox — Requirements (Simple Version)

> **What it is:** a simple, free, offline notes app for students.
> **Stack:** TypeScript + Expo (React Native).
> **Audience:** coding agents and student developers.
>
> **بالمصري:** تطبيق ملاحظات بسيط وشغال من غير نت. الملف دا بيقول إيه المطلوب بالظبط، ومفيش فيه أي حاجة معقدة.

---

## 0. Rules for Agents

1. Read this whole file before writing code.
2. Build **only** what is listed here. If something is under "Not Building" (Section 2), do not add it.
3. Priorities: **MUST** = required. **LATER** = do not build now.
4. Keep it simple. When two solutions work, pick the shorter one.
5. Every milestone must leave the app **runnable** (`npx expo start` works and `npx tsc --noEmit` passes).
6. Write a short note in `docs/DECISIONS.md` if you make a non-obvious choice.

---

## 1. Overview

MindBox lets you create **folders** and **notes**, write notes in **Markdown** (or paste/import **HTML**), and read them in a clean reader with a **table of contents**, **colored highlights with comments**, **themes**, **font size** and **RTL/LTR** support. Everything is stored on the phone. No account, no internet.

### Goals

- Fast, simple, offline.
- Reader looks and behaves like the reference file `data_visualization_lectures.html` (dark theme, TOC, highlights, notes panel).
- Works well with **Arabic and English mixed together**.
- Easy for a student team to build in a few weeks.

---

## 2. Not Building (Out of Scope)

Do **not** build any of these:

- Graph view, wiki links, backlinks, note-to-note linking
- Backup/restore, cloud sync, accounts, sharing links
- Trash, pinning, folder colors/icons, manual sorting
- Images/attachments inside notes
- Math rendering, syntax highlighting for code
- Split editor mode, tablet layouts, app lock
- Arabic UI translation (the app UI is English; **note content** supports Arabic fully)
- AI features, plugins, analytics

---

## 3. Reference File (What to Copy From It)

| Feature in the reference HTML | In MindBox |
|---|---|
| Dark theme, colored headings (H1 red, H2 blue, H3 green, H4 orange) | Default theme |
| Index (TOC) slide-in panel | Yes |
| Select text, pick a color, add a comment | Yes (4 colors) |
| Notes panel listing all highlights | Yes |
| Font size A− / A+ / reset | Yes |
| Direction button | Yes (Auto / RTL / LTR) |
| Callout boxes, tables | Yes (basic) |
| Copy as Markdown, Export | Yes (Markdown) |

---

## 4. Tech Stack

| Need | Use |
|---|---|
| Language | TypeScript (`strict`) |
| App framework | Expo + React Native |
| Navigation | `expo-router` |
| Database | `expo-sqlite` |
| State | `zustand` |
| Reader | `react-native-webview` |
| Markdown to HTML | `markdown-it` |
| HTML cleaning | `sanitize-html` (or a similar library that works in Expo) |
| Share / save files | `expo-sharing`, `expo-file-system`, `expo-clipboard` |
| PDF (optional) | `expo-print` |
| Tests | `jest` + `jest-expo` (only for pure logic, see Section 9) |

Do not add other libraries without a note in `docs/DECISIONS.md`.

---

## 5. How It Works

- **Editor** is native: a normal multiline `TextInput` plus a small formatting toolbar.
- **Reader** is a **WebView**. The app turns the note into an HTML page (with theme CSS) and loads it in the WebView. A small script inside the page handles TOC, text selection and highlights, and talks to the app with simple JSON messages.

**Why a WebView?** Selecting text and keeping colored highlights inside formatted content is not practical with plain React Native `Text`.

### Messages between the app and the reader

| App → Reader | Reader → App |
|---|---|
| `SET_THEME` | `READY` |
| `SET_FONT_SIZE` | `TOC` (list of headings) |
| `SET_DIRECTION` | `ACTIVE_HEADING` |
| `SET_HIGHLIGHTS` | `SELECTION` (selected text + position) |
| `SCROLL_TO_HEADING` | `HIGHLIGHT_TAPPED` |
| `SCROLL_TO_HIGHLIGHT` | `LINK_TAPPED` (external links only) |

Define these message types once in `src/reader/bridge.ts` and use them on both sides.

---

## 6. Data (SQLite)

Ids are random strings. Times are numbers (milliseconds).

**folders:** `id`, `parent_id` (empty = top level), `name`, `created_at`, `updated_at`

**notes:** `id`, `folder_id` (empty = top level), `title`, `format` (`markdown` or `html`), `content`, `created_at`, `updated_at`

**highlights:** `id`, `note_id`, `color` (`yellow`, `green`, `blue`, `pink`), `comment` (optional), `exact` (selected text), `prefix` (about 30 characters before), `suffix` (about 30 characters after), `created_at`

**settings:** simple key/value: `theme`, `font_size`, `direction`

When a folder is deleted, its subfolders, notes and highlights are deleted with it.

### How highlights stay in the right place

1. Save the selected text (`exact`) plus the text just before and after it.
2. When opening a note, search for `exact` with the same surrounding text and wrap it in a colored `<mark>`.
3. If the text can't be found anymore (the note was edited), keep the highlight in the Notes panel with a "not found in text" label. Do not delete it.
4. Overlapping highlights are not supported.

---

## 7. Features

### 7.1 Folders & Notes

| ID | Priority | Requirement |
|---|---|---|
| FR-01 | MUST | Create a folder from the Home screen |
| FR-02 | MUST | Folders can contain folders (nested) and notes; a path (breadcrumb) is shown |
| FR-03 | MUST | Rename a folder |
| FR-04 | MUST | Delete a folder (with a confirmation that says what will be deleted) |
| FR-05 | MUST | Create a Markdown note or an HTML note inside the current folder |
| FR-06 | MUST | Rename a note (edit title) and delete a note (with confirmation) |
| FR-07 | MUST | Move a note or folder to another folder (a folder cannot be moved into itself or its subfolders) |
| FR-08 | MUST | Notes and folders are listed with the latest updated first |

### 7.2 Editor

| ID | Priority | Requirement |
|---|---|---|
| FR-10 | MUST | Multiline editor with a title field |
| FR-11 | MUST | **Autosave**: save about 1 second after typing stops, and when leaving the screen |
| FR-12 | MUST | Toolbar above the keyboard: heading, bold, italic, inline code, quote, bullet list, numbered list, checkbox, link, undo, redo |
| FR-13 | MUST | Toolbar actions wrap the selected text or insert at the cursor |
| FR-14 | MUST | Pressing Enter inside a list continues the list; Enter on an empty item ends it |
| FR-15 | MUST | Edit / Preview toggle (Preview uses the same renderer as the reader) |
| FR-16 | MUST | Arabic and English typing works correctly (text direction follows the note's direction setting) |
| FR-17 | MUST | HTML notes: the editor shows the raw HTML in a monospace font, with the same Preview toggle |

### 7.3 Reader (Markdown View and HTML View)

| ID | Priority | Requirement |
|---|---|---|
| FR-20 | MUST | **Markdown View:** render Markdown with headings, lists, task lists, tables, code blocks, quotes and links |
| FR-21 | MUST | **HTML View:** render HTML notes in the same WebView, **without running any scripts** |
| FR-22 | MUST | Inline HTML inside Markdown is allowed (for example `<span>`, `<mark>`, `<div class="box">`, `<details>`) after cleaning |
| FR-23 | MUST | A switch between **Rendered** and **Source** (raw text, monospace) |
| FR-24 | MUST | Layout like the reference: centered column, comfortable line spacing, colored headings |
| FR-25 | MUST | Callout boxes: a quote starting with `[!note]` or `[!gold]` is shown like the reference `.box` and `.gold` |
| FR-26 | MUST | Tables scroll sideways inside their own box; the page never scrolls sideways |
| FR-27 | MUST | Reading progress bar at the top |
| FR-28 | MUST | Font size buttons: smaller, bigger, reset (70% to 200%, saved) |
| FR-29 | MUST | Direction button cycles **Auto → RTL → LTR**. Auto means each paragraph follows its own first strong letter |
| FR-30 | MUST | Theme switch: **Dark** (default) and **Light**, applied instantly, saved |
| FR-31 | MUST | Remember the scroll position of each note |

### 7.4 Table of Contents

| ID | Priority | Requirement |
|---|---|---|
| FR-40 | MUST | Build the TOC automatically from `h1` to `h3` headings |
| FR-41 | MUST | Open it from an **Index** button as a slide-in panel |
| FR-42 | MUST | Highlight the heading currently being read |
| FR-43 | MUST | Tapping an entry scrolls to the heading and closes the panel |

### 7.5 Highlights & Notes Panel

| ID | Priority | Requirement |
|---|---|---|
| FR-50 | MUST | Selecting text shows a small toolbar with 4 color dots (yellow, green, blue, pink) and a **Comment** button |
| FR-51 | MUST | Tapping a color saves the highlight; tapping Comment saves it and opens a text box for the comment |
| FR-52 | MUST | Tapping an existing highlight opens a small popup: change color, edit comment, delete |
| FR-53 | MUST | **Notes panel** (slide-in) lists the highlights of the note in order, with color, quoted text and comment. A badge shows the count |
| FR-54 | MUST | Tapping an item in the panel scrolls to the highlight and flashes it |
| FR-55 | MUST | Highlights are saved in the database and still there after restarting the app |
| FR-56 | MUST | Highlights work in both Markdown View and HTML View |

### 7.6 Search

| ID | Priority | Requirement |
|---|---|---|
| FR-60 | MUST | Search screen: type a word, see notes whose **title or content** contains it (case-insensitive) |
| FR-61 | MUST | Results show the note title, its folder, and a short snippet |

### 7.7 Export

| ID | Priority | Requirement |
|---|---|---|
| FR-70 | MUST | **Copy as Markdown**: copy the note's source text to the clipboard |
| FR-71 | MUST | **Export as Markdown**: save the note as a `.md` file and open the phone's share sheet |
| FR-72 | LATER | Export as HTML or PDF (use `expo-print` if time allows) |

---

## 8. Screens

| Screen | Route | What it has |
|---|---|---|
| Home | `/` | Search button, top-level folders and notes, **+** button (New note / New HTML note / New folder) |
| Folder | `/folder/[id]` | Breadcrumb, subfolders, notes, **+** button |
| Reader | `/note/[id]` | Top bar: font size, Index, Notes (badge), Theme, Direction, Copy MD, Export, Edit; Rendered/Source switch |
| Editor | `/note/[id]/edit` | Title, text area, toolbar, Edit/Preview toggle |
| Search | `/search` | Search box and results |

Extra pieces (sheets/popups): Index panel, Notes panel, highlight popup, comment box, move-to-folder picker, delete confirmation.

On small phones, put the less-used top-bar buttons in an overflow (⋯) menu.

---

## 9. Design

### Dark theme colors (from the reference)

| Name | Value | Use |
|---|---|---|
| background | `#1e1e1e` | Page |
| text | `#dcddde` | Body |
| muted | `#999999` | Secondary text |
| H1 / red | `#e5636f` | Title headings, list markers |
| H2 / blue | `#5cabf0` | Section headings, links |
| H3 / green | `#8fc37a` | Sub headings |
| H4 / orange | `#e0a85c` | Small headings, inline code |
| border | `#3a3a3a` | Lines |
| panel | `#252525` | Top bar, panels |
| callout | `#2a2e38` | `.box` |
| gold callout | `#3a3320` | `.gold` (border `#e0a800`) |

### Highlight colors

Yellow `rgba(255,214,0,0.35)` · Green `rgba(80,200,120,0.32)` · Blue `rgba(80,160,255,0.32)` · Pink `rgba(255,100,150,0.32)`. A highlight with a comment has a dotted bottom border.

### Light theme

Choose a light background (for example `#ffffff`) with dark text and the same heading hues made darker so they stay readable. Keep all colors in **one theme file**, not scattered in components.

### Layout

- Base font 17 px, line height about 1.85, content width about 880 px max, 16 px side padding on phones.
- Touch targets at least 44×44.
- Respect the safe areas (status bar and bottom bar).
- Use a font stack that supports Arabic.

---

## 10. Quality Rules

### Safety for HTML

- Always clean note HTML before showing it: remove `<script>`, `<iframe>`, `<form>`, inline event handlers (`onclick` and similar) and `javascript:` links.
- The WebView runs **only the app's own script**. User HTML never runs scripts.
- Do not load images or files from the internet.
- External links open in the phone's browser after a confirmation.

### Offline & privacy

- No network requests at all. No analytics.

### Performance

- Home and Folder lists must stay smooth with a few hundred notes.
- Changing theme, font size or direction must update the reader **without reloading** the note (use the messages in Section 5).

### Tests (only where they matter)

Write unit tests for these pure functions only:

- Toolbar text transforms (wrap selection, list continuation)
- Highlight matching (find `exact` using `prefix` and `suffix`)
- TOC extraction
- Text direction detection (Arabic, English, mixed)

### Definition of Done

- Works offline.
- `npx tsc --noEmit` and lint pass.
- Arabic text checked where relevant.
- Short note in `docs/DECISIONS.md` if needed.

---

## 11. Milestones

Each milestone ends with a runnable app.

| # | Name | Includes | Done when |
|---|---|---|---|
| **M0** | Setup | Expo + TypeScript project, expo-router, lint, SQLite and tables, theme file | App opens to an empty Home screen |
| **M1** | Folders & Notes | FR-01 to FR-08, plain editor with autosave (FR-10, FR-11) | You can create nested folders and notes, rename, move, delete, and data survives a restart |
| **M2** | Reader | FR-20 to FR-27, FR-31 | A Markdown note and an HTML note both render; scripts in HTML do not run |
| **M3** | Editor tools | FR-12 to FR-17 | Toolbar, list continuation, and Preview work on a real phone, including Arabic |
| **M4** | TOC & Settings | FR-28 to FR-30, FR-40 to FR-43 | Theme, font size and direction update instantly; TOC follows scrolling |
| **M5** | Highlights | FR-50 to FR-56 | Highlights and comments are saved, shown in the panel, and survive a restart |
| **M6** | Search & Export | FR-60, FR-61, FR-70, FR-71 | Search works; a note can be exported as `.md` |

---

## 12. Deliverables

1. Source code in a GitHub repository.
2. `README.md` with how to install, run (`npx expo start`) and build.
3. `docs/DECISIONS.md` with short notes about choices.
4. A "Load sample notes" button (or script) that creates a few sample folders and notes: English, Arabic, mixed, one with a table and callouts, one HTML note. It is used for testing.

---

## 13. Biggest Risks (and the simple fix)

| Risk | Fix |
|---|---|
| Text selection behaves differently on Android and iOS | Test it early (start of M5) on a real phone |
| Edited notes lose highlight positions | Use `exact` + `prefix` + `suffix`; if not found, keep it in the panel |
| `markdown-it` or the HTML cleaner fails in Expo | Test both in M2 first; swap the library if needed and note it in `docs/DECISIONS.md` |
