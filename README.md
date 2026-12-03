# MindBox

**An offline-first Markdown & HTML study-notes app for Android — Arabic and English, right on your phone.**

MindBox is a pocket notebook for students: write lecture notes in Markdown, keep them in nested folders, and drop the PDFs, slides, images and spreadsheets that go with them in the same place. Everything lives on the device in SQLite — no account, no sync server, no network needed.

## What it does

- **Folders & notes** — nested folders, Markdown or HTML notes, rename/move/delete from a long-press menu.
- **Markdown editor** — formatting toolbar, live preview, undo/redo, auto list continuation, adjustable font size, and automatic RTL handling for Arabic text.
- **Reader** — rendered Markdown with headings, tables, code highlighting and math; table of contents, reading progress, a source view, and text highlights with comments.
- **Study files** — import PDF, images, Word/PowerPoint/Excel documents, CSV, HTML and plain text. PDFs get a built-in page renderer, images zoom, CSV opens as a table, and HTML opens in an interactive viewer.
- **Search** — full-text search across every note, with the matching text highlighted in the results.
- **Share to MindBox** — send a file to MindBox from any app through the Android share sheet or "Open with".
- **Offline & private** — no account, no telemetry, no network calls; notes stay in local SQLite.
- **Dark & light themes**, plus export/copy a note as Markdown.

## Screenshots

| Home | Notes in a folder | Reader |
|:---:|:---:|:---:|
| <img src="screenshots/01-home.png" width="240" alt="Folders on the home screen"> | <img src="screenshots/03-notes-list.png" width="240" alt="Notes inside a folder, including an Arabic note"> | <img src="screenshots/04-reader.png" width="240" alt="Markdown reader with table of contents and highlights"> |

| Arabic / RTL reader | Editor | Search |
|:---:|:---:|:---:|
| <img src="screenshots/05-reader-arabic.png" width="240" alt="Right-to-left Arabic note"> | <img src="screenshots/06-editor.png" width="240" alt="Markdown editor with toolbar and preview toggle"> | <img src="screenshots/07-search.png" width="240" alt="Search results with highlighted matches"> |

## Tech stack

TypeScript · Expo SDK 58 / React Native 0.88 · expo-router · expo-sqlite · Zustand · Jest (59 unit tests)

## Prerequisites

- **Node.js**: LTS (v20+ recommended)
- **npm**: v10+
- **Expo Go** app on Android/iOS (or Android Studio / Xcode simulator)

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Start the Expo development server
npx expo start
```

Scan the QR code with Expo Go on your phone (or press `a` for Android / `i` for iOS).

## Android APK

A signed APK is built by GitHub Actions on every push to `main` and published to
[Releases → latest-apk](https://github.com/Waleed-Hammad11/MindBox/releases/tag/latest-apk).
The release notes include the APK's SHA256 so you can verify the download.

## Verification Commands

```bash
# TypeScript strict check
npx tsc --noEmit

# Run unit tests
npm test
```

## Project Structure

- `app/` — Expo Router screens (`index`, `folder/[id]`, `search`, `note/[id]`, `file/[id]`)
- `src/data/` — Data types, `MindBoxDB` interface, `FakeDB`, `SQLiteDB`, file import/storage, and sample data
- `src/domain/markdown/` — Markdown rendering, sanitizing, math, TOC and code highlighting
- `src/editor/` — Editor toolbar, transforms, history, preview and export helpers
- `src/reader/` — Reader WebView bridge, in-page scripts and the reader template
- `src/highlights/` — Highlights, comments and the notes panel
- `src/files/` — PDF, image, CSV and Office file viewers
- `src/state/` — Zustand stores (`folder-store`, `note-store`, `settings-store`) & DB provider
- `src/theme/` — Dark/light theme tokens (`colors.ts`) and `ThemeProvider`
- `src/components/` — Reusable UI components (`FolderCard`, `NoteCard`, `Breadcrumb`, `MovePicker`, etc.)
- `docs/` — Architecture decisions (`DECISIONS.md`) and implementation plans
