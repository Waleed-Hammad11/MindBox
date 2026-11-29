# MindBox

An offline, fast, Arabic + English Markdown & HTML notes app built with **TypeScript + Expo (React Native)**.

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

## Verification Commands

```bash
# TypeScript strict check
npx tsc --noEmit

# Run unit tests
npm test
```

## Project Structure

- `app/` — Expo Router screens (`index`, `folder/[id]`, `search`, `note/[id]`)
- `src/data/` — Data types, `MindBoxDB` interface, `FakeDB`, `SQLiteDB`, and sample data
- `src/state/` — Zustand stores (`folder-store`, `note-store`, `settings-store`) & DB provider
- `src/theme/` — Dark/light theme tokens (`colors.ts`) and `ThemeProvider`
- `src/components/` — Reusable UI components (`FolderCard`, `NoteCard`, `Breadcrumb`, `MovePicker`, etc.)
- `docs/` — Architecture decisions (`DECISIONS.md`) and implementation plans
