# MindBox — Team Plan (Simple Version)

> **Team:** 5 students · **Stack:** TypeScript + Expo
> **Companion file:** `MINDBOX_REQUIREMENTS.md` (requirement IDs like `FR-20` are defined there)
>
> **بالمصري:** الخطة دي بسيطة: كل واحد ليه جزء واضح، وبنشتغل على GitHub بقواعد قليلة وسهلة.

---

## 1. Who Does What

Each person works in **different folders**, so you rarely edit the same file.

| # | Role | Builds | Requirements | Folders |
|---|---|---|---|---|
| **Dev 1** | Setup & Database | Project setup, SQLite tables, functions to save/load folders, notes, highlights, settings, theme file, sample data | M0, FR-11 (saving), FR-30 (theme saving) | `src/data/`, `src/state/`, `src/theme/` |
| **Dev 2** | Home & Folders | Home screen, Folder screen, create/rename/move/delete, Search screen | FR-01 to FR-08, FR-60, FR-61 | `app/index`, `app/folder/`, `app/search`, `src/components/` |
| **Dev 3** | Editor & Export | Editor, title, toolbar, list continuation, Edit/Preview, Copy MD, Export `.md` | FR-10 to FR-17, FR-70, FR-71 | `app/note/[id]/edit`, `src/editor/` |
| **Dev 4** | Reader | Markdown and HTML rendering, cleaning HTML, WebView, TOC, font size, direction, theme, Rendered/Source, progress bar | FR-20 to FR-31, FR-40 to FR-43 | `app/note/[id]/index`, `src/reader/`, `src/domain/markdown/` |
| **Dev 5** | Highlights & Testing | Selection toolbar, colors, comments, popup, Notes panel, saving highlights, final testing | FR-50 to FR-56 | `src/highlights/`, `src/reader/highlight-script.ts` |

Fill in names: Dev 1 ______ · Dev 2 ______ · Dev 3 ______ · Dev 4 ______ · Dev 5 ______

**Tip:** the person best with databases takes Dev 1. The person best with JavaScript and the browser takes Dev 4 and Dev 5.

---

## 2. Three Things to Agree on in the First 2 Days

These are the places where your work connects. Agree on them early and everyone can work at the same time.

| Agreement | Who writes it | Who uses it |
|---|---|---|
| **Database functions** (for example `getNotes(folderId)`, `saveNote(note)`, `getHighlights(noteId)`) and a **fake in-memory version** to use until the real one is ready | Dev 1 | Dev 2, 3, 4, 5 |
| **Theme file** (all colors in one place) | Dev 1 | Everyone |
| **Reader messages** (`bridge.ts`, from Section 5 of the requirements) | Dev 4, with Dev 5 | Dev 5, Dev 3 |

Dev 4 also provides one function, `renderNoteToHTML(note, theme)`, that Dev 3 uses for the editor Preview.

If someone wants to change one of these, they **tell the others first** (a message in the group or a PR that tags them).

---

## 3. Timeline (Suggested)

| Phase | Time | What happens |
|---|---|---|
| **1 — Start** | Days 1–3 | Dev 1 creates the repo and project. Everyone installs and runs it on a phone. Agree on the 3 things above. |
| **2 — Build** | 2 weeks | Everyone builds their part in parallel. Dev 2 and 3 use the fake database until Dev 1 finishes. |
| **3 — Connect** | 1 week | Switch to the real database, wire the editor, reader and highlights together. |
| **4 — Finish** | 1 week | Search, export, bug fixing, testing on real phones (with Arabic), final demo. |

Milestones: Phase 1 = M0 · Phase 2–3 = M1–M5 · Phase 4 = M6.

---

## 4. GitHub Rules (Simple)

### Setup (Dev 1, day 1)

1. Create **one repository** and add the other four as collaborators.
2. Push the starter project with a `README.md` (how to install and run) and a `.gitignore`.
3. Turn on **branch protection** for `main`: require a Pull Request and **1 approval**.

### Everyday rules

- **Never push directly to `main`.** Work on a branch, then open a Pull Request (PR).
- **Branch names:** `feat/<area>-<what>` or `fix/<area>-<what>`, for example `feat/reader-toc` or `fix/home-delete-folder`.
- **Keep branches short** (1–3 days) and **PRs small**. One topic per PR.
- **Update your branch every day:** get the latest `main` before you continue.
- **Commit messages:** short and clear, with the requirement ID, for example `feat: add TOC panel (FR-40)`.
- **Merge with "Squash and merge"**, then delete the branch.

### Pull Request checklist

Before asking for a review, check:

- The app runs and your feature works on a phone.
- `npx tsc --noEmit` and lint pass.
- You added a screenshot for UI changes.
- You only changed files in **your** folders (or you told the owner).

### Reviews

- Every PR needs **one teammate** to approve it.
- Suggested review pairs: Dev 1 ↔ Dev 2, Dev 3 ↔ Dev 4, Dev 5 ↔ Dev 4.
- Try to review within **24 hours** so nobody waits.

### Files that cause conflicts

- **`package.json` and `package-lock.json`:** tell the team when you add a library. If there is a conflict in the lock file, don't fix it by hand: take the lock file from `main` and run `npm install` again.
- **Shared files** (theme, database): only the owner (Dev 1) changes them. Others ask.
- **Everyone uses the same Node version and `npm`.** Dev 1 writes them in the README.

### Tracking work (optional but easy)

- Make one GitHub **Issue** per task (for example `FR-42 Highlight active heading`).
- Use a GitHub **Project board** with 4 columns: **To do → Doing → Review → Done**.

---

## 5. Using AI Coding Agents

**بالمصري:** كل واحد يدّي الـ agent بتاعه الملف الأساسي + الجزء الخاص بيه.

- Give the agent `MINDBOX_REQUIREMENTS.md` and tell it **your requirement IDs and your folders**.
- The agent works on **your branch**, never on `main`.
- Tell it not to edit files outside your folders.
- Run the app and `npx tsc --noEmit` before opening the PR.
- **You read the code** before asking a teammate to review it. You are responsible for your PR.

---

## 6. Quick Start Checklist

**Day 1 (Dev 1)**
- Create the repo, add everyone, protect `main`.
- Push the starter Expo project and README.

**Day 2 (everyone)**
- Clone, install, run `npx expo start`, open it on your phone.
- Agree on the database functions, theme file and reader messages (Section 2).

**Day 3**
- Dev 4 tests that the Markdown library and the HTML cleaner work inside Expo.
- Dev 5 tests text selection inside a WebView on a real phone.

From Day 4 everyone builds their own part.

---

## 7. Common Problems and Simple Fixes

| Problem | Simple fix |
|---|---|
| Waiting for someone else's work | Use the fake database and the agreed messages so you are never blocked |
| Merge conflicts | Small PRs, update your branch daily, stay in your own folders |
| Someone changes a shared thing | Tell the team first |
| Features don't fit together at the end | Phase 3 is for connecting; demo on a real phone at the end of each phase |
