<p align="center">
  <img src="screenshots/logo.png" width="112" alt="MindBox logo">
</p>

<h1 align="center">MindBox</h1>

<p align="center">
  <strong>Personal Knowledge Management</strong> — folders, notes and a universal file viewer in one offline workspace.
</p>

<p align="center">
  <a href="https://github.com/Waleed-Hammad11/MindBox/releases/download/latest-apk/MindBox.apk"><strong>Download APK</strong></a>
  &nbsp;·&nbsp;
  <a href="#screenshots">Screenshots</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#tech-stack">Tech stack</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Waleed-Hammad11/MindBox/issues">Report a bug</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6.svg" alt="MIT license"></a>
  <a href="https://github.com/Waleed-Hammad11/MindBox/releases/tag/latest-apk"><img src="https://img.shields.io/badge/version-1.6.0-3b82f6.svg" alt="Version 1.6.0"></a>
  <img src="https://img.shields.io/badge/platform-Android-3ddc84.svg?logo=android&logoColor=white" alt="Android">
  <img src="https://img.shields.io/badge/Expo_SDK-58-000020.svg?logo=expo&logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/tested_with-Jest-C21325.svg?logo=jest&logoColor=white" alt="Jest">
</p>

MindBox is a unified **Personal Knowledge Management (PKM)** app that brings together **structured folder organization, Markdown note management and a built-in universal file viewer** in one seamless workspace. Designed for students and professionals, it centralizes PDFs, images, Word/PowerPoint/Excel documents, HTML pages and Markdown notes — eliminating app-switching and turning raw study material or AI summaries into clean, searchable, exportable knowledge.

Everything lives on the device in SQLite: no account, no sync server, no network required.

## Key pillars

- **Centralized knowledge hub** — nested folders, Markdown/HTML notes and multi-format study files in one organized system.
- **Built-in universal viewer** — read PDFs, images, CSV tables, Markdown and HTML without leaving the workspace, and open Word, PowerPoint and Excel files in dedicated in-app viewers with zoom, outline, slide navigation and sheet tabs.
- **AI-to-knowledge workflow** — paste a Markdown summary from ChatGPT, format it instantly, then export it as Markdown, standalone HTML or a print-ready PDF.
- **Active reading & recall** — highlight key insights, attach inline comments or translations, and jump across sections with the automatic outline index.
- **Tailored reading experience** — adjustable text size, six themes and automatic **RTL / LTR / mixed-language** support.

## Features

- **Folders & notes** — nested folders, Markdown or HTML notes, rename/move/delete from a long-press menu, "Notes / Files / All" filters.
- **Editor** — formatting toolbar, live preview, undo/redo, list continuation, adjustable font size, automatic RTL detection.
- **Reader** — headings, tables, code highlighting and math; Reading / Original / Source views; table of contents with depth control; reading progress; highlights with comments.
- **Study files** — import PDF, images, Word/PowerPoint/Excel, CSV/TSV, HTML and text. PDFs get an in-app page renderer, images zoom, CSV opens as a table, and Word, PowerPoint and Excel have their own viewers (paper/outline/find, slide canvas, sheet tabs with row filter).
- **Annotations** — select text to highlight in four colors, attach a Markdown comment with a live preview, and read formatted comments (bold, lists, code) right in the notes panel.
- **Search** — full-text search across every note with highlighted matches.
- **Sharing** — send notes or files to WhatsApp, Telegram or the clipboard as message text, PDF, standalone HTML or Markdown, with highlights optionally included; receive files from any app through the Android share sheet or "Open with".
- **Offline & private** — local storage only, no telemetry.
- **Themes** — dark, light, sepia, nord, dracula and solarized.

## Screenshots

| Home | Subfolders | Notes & files together |
|:---:|:---:|:---:|
| <img src="screenshots/01-home.png" width="240" alt="Folders on the home screen"> | <img src="screenshots/02-folder.png" width="240" alt="Subfolders inside a folder"> | <img src="screenshots/03-notes-list.png" width="240" alt="Notes inside a folder, including an Arabic note"> |

| Folder with study files | Reader | Highlights & formatted comments |
|:---:|:---:|:---:|
| <img src="screenshots/04-files.png" width="240" alt="A folder holding notes, a PDF, a JPG figure, a Word document, a PowerPoint deck and an Excel sheet"> | <img src="screenshots/05-reader.png" width="240" alt="Markdown reader with table of contents and highlights"> | <img src="screenshots/07-highlights-comments.png" width="240" alt="Highlights panel with formatted Markdown comments"> |

| Outline index | Reading settings | Arabic / RTL reader |
|:---:|:---:|:---:|
| <img src="screenshots/08-outline.png" width="240" alt="Automatic outline index with depth control"> | <img src="screenshots/09-appearance.png" width="240" alt="Text size, theme and direction settings"> | <img src="screenshots/06-reader-arabic.png" width="240" alt="Right-to-left Arabic note"> |

| Editor | Search | Image viewer |
|:---:|:---:|:---:|
| <img src="screenshots/10-editor.png" width="240" alt="Markdown editor with toolbar and preview toggle"> | <img src="screenshots/11-search.png" width="240" alt="Search results with highlighted matches"> | <img src="screenshots/12-image.png" width="240" alt="Imported JPG lecture figure with zoom"> |

| CSV viewer | HTML note | Share sheet |
|:---:|:---:|:---:|
| <img src="screenshots/13-csv.png" width="240" alt="CSV opened as a table"> | <img src="screenshots/14-html-note.png" width="240" alt="HTML note rendered with its own styling"> | <img src="screenshots/18-share.png" width="240" alt="Share sheet with WhatsApp, Telegram, clipboard and PDF/HTML/Markdown formats"> |

| Word viewer | PowerPoint viewer | Excel viewer |
|:---:|:---:|:---:|
| <img src="screenshots/16-word.png" width="240" alt="Word document rendered in-app with headings, lists and tables"> | <img src="screenshots/15-powerpoint.png" width="240" alt="PowerPoint deck rendered in-app with slide navigation"> | <img src="screenshots/17-xlsx.png" width="240" alt="Excel workbook rendered in-app with sheet tabs and row filter"> |

| | Create a highlight | |
|:---:|:---:|:---:|
| | <img src="screenshots/19-highlight-create.png" width="240" alt="Selecting text and picking a highlight color with comment and share actions"> | |

> Screenshots are captured from the Expo web build of the same code. Word, PowerPoint and Excel render in-app on every platform; PDFs use the native page renderer in the Android APK (the web build hands them to the browser).

## Tech stack

TypeScript · Expo SDK 58 / React Native 0.88 · expo-router · expo-sqlite · Zustand · Jest (200+ unit tests)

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
- `src/files/` — PDF, image, CSV, Word, PowerPoint and Excel viewers
- `src/state/` — Zustand stores (`folder-store`, `note-store`, `settings-store`) and DB provider
- `src/theme/` — theme tokens (`colors.ts`) and `ThemeProvider`
- `src/components/` — reusable UI (`FolderCard`, `NoteCard`, `Breadcrumb`, `MovePicker`, …)
- `docs/` — architecture decisions and implementation plans
