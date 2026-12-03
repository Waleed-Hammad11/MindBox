# MindBox

> **Personal Knowledge Management** — an all-in-one workspace for folders, note management and universal file viewing.

MindBox is a unified **Personal Knowledge Management (PKM)** app that brings together **structured folder organization, Markdown note management and a built-in universal file viewer** in one seamless workspace. Designed for students and professionals, it centralizes PDFs, images, HTML pages and Markdown notes — eliminating app-switching and turning raw study material or AI summaries into clean, searchable, exportable knowledge.

Everything lives on the device in SQLite: no account, no sync server, no network required.

## Key pillars

- **Centralized knowledge hub** — nested folders, Markdown/HTML notes and multi-format study files in one organized system.
- **Built-in universal viewer** — read PDFs, images, CSV tables and live-rendered Markdown and HTML without leaving the workspace. Word/PowerPoint/Excel files open in the phone's own app from inside MindBox.
- **AI-to-knowledge workflow** — paste a Markdown summary from ChatGPT, format it instantly, then export it as Markdown, standalone HTML or a print-ready PDF.
- **Active reading & recall** — highlight key insights, attach inline comments or translations, and jump across sections with the automatic outline index.
- **Tailored reading experience** — adjustable text size, six themes and automatic **RTL / LTR / mixed-language** support.

## Features

- **Folders & notes** — nested folders, Markdown or HTML notes, rename/move/delete from a long-press menu, "Notes / Files / All" filters.
- **Editor** — formatting toolbar, live preview, undo/redo, list continuation, adjustable font size, automatic RTL detection.
- **Reader** — headings, tables, code highlighting and math; Reading / Original / Source views; table of contents with depth control; reading progress; highlights with comments.
- **Study files** — import PDF, images, Word/PowerPoint/Excel, CSV/TSV, HTML and text. PDFs get an in-app page renderer, images zoom, CSV opens as a table.
- **Search** — full-text search across every note with highlighted matches.
- **Share to MindBox** — send a file from any app through the Android share sheet or "Open with".
- **Offline & private** — local storage only, no telemetry.
- **Themes** — dark, light, sepia, nord, dracula and solarized.

## Screenshots

| Home | Subfolders | Notes & files together |
|:---:|:---:|:---:|
| <img src="screenshots/01-home.png" width="240" alt="Folders on the home screen"> | <img src="screenshots/02-folder.png" width="240" alt="Subfolders inside a folder"> | <img src="screenshots/03-notes-list.png" width="240" alt="Notes inside a folder, including an Arabic note"> |

| Folder with study files | Reader | Highlights & comments |
|:---:|:---:|:---:|
| <img src="screenshots/04-files.png" width="240" alt="A folder holding notes, a PDF, a JPG figure and a PowerPoint deck"> | <img src="screenshots/05-reader.png" width="240" alt="Markdown reader with table of contents and highlights"> | <img src="screenshots/07-highlights.png" width="240" alt="Highlights panel with inline comments"> |

| Outline index | Reading settings | Arabic / RTL reader |
|:---:|:---:|:---:|
| <img src="screenshots/08-outline.png" width="240" alt="Automatic outline index with depth control"> | <img src="screenshots/09-appearance.png" width="240" alt="Text size, theme and direction settings"> | <img src="screenshots/06-reader-arabic.png" width="240" alt="Right-to-left Arabic note"> |

| Editor | Search | Image viewer |
|:---:|:---:|:---:|
| <img src="screenshots/10-editor.png" width="240" alt="Markdown editor with toolbar and preview toggle"> | <img src="screenshots/11-search.png" width="240" alt="Search results with highlighted matches"> | <img src="screenshots/12-image.png" width="240" alt="Imported JPG lecture figure with zoom"> |

| CSV / spreadsheet viewer | HTML note | Office file |
|:---:|:---:|:---:|
| <img src="screenshots/13-csv.png" width="240" alt="CSV opened as a sortable-looking table"> | <img src="screenshots/14-html-note.png" width="240" alt="HTML note rendered with its own styling"> | <img src="screenshots/15-office.png" width="240" alt="PowerPoint file card with open/share/move actions"> |

> Screenshots are captured from the Expo web build of the same code. PDFs render in-app through the native page renderer in the Android APK (the web build hands them to the browser).

## Tech stack

TypeScript · Expo SDK 58 / React Native 0.88 · expo-router · expo-sqlite · Zustand · Jest (59 unit tests)

## Prerequisites

- **Node.js**: LTS (v20+ recommended)
- **npm**: v10+
- **Expo Go** on Android/iOS (or Android Studio / Xcode simulator)

## Getting Started

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go (or press `a` for Android / `i` for iOS).

## Android APK

A signed APK is built by GitHub Actions on every push to `main` and published to
[Releases → latest-apk](https://github.com/Waleed-Hammad11/MindBox/releases/tag/latest-apk).
The release notes include the APK's SHA256 so you can verify the download.

## Verification Commands

```bash
npx tsc --noEmit   # TypeScript strict check
npm test           # unit tests
```

## Project Structure

- `app/` — Expo Router screens (`index`, `folder/[id]`, `search`, `note/[id]`, `file/[id]`)
- `src/data/` — types, `MindBoxDB` interface, `FakeDB`, `SQLiteDB`, file import/storage, sample data
- `src/domain/markdown/` — Markdown rendering, sanitizing, math, TOC and code highlighting
- `src/editor/` — editor toolbar, transforms, history, preview and export helpers
- `src/reader/` — reader WebView bridge, in-page scripts and the reader template
- `src/highlights/` — highlights, comments and the notes panel
- `src/files/` — PDF, image, CSV and Office file viewers
- `src/state/` — Zustand stores (`folder-store`, `note-store`, `settings-store`) and DB provider
- `src/theme/` — theme tokens (`colors.ts`) and `ThemeProvider`
- `src/components/` — reusable UI (`FolderCard`, `NoteCard`, `Breadcrumb`, `MovePicker`, …)
- `docs/` — architecture decisions and implementation plans
