# MindBox — Implementation Plan: Dev 1 & Dev 2

> **Project:** MindBox (Offline Notes App)
> **Stack:** TypeScript + Expo (React Native)
> **Scope:** Dev 1 (Setup & Database) + Dev 2 (Home & Folders)

---

## Goal

Create detailed, phased implementation plans for the first two developers on the MindBox team. Dev 1 owns the project foundation (project setup, SQLite database, state management, theming). Dev 2 owns the user-facing folder/note browsing experience (Home screen, Folder screen, search, CRUD operations). Their work is tightly coupled — Dev 2 depends on Dev 1's database layer — so the phases are designed to unblock Dev 2 as early as possible.

---

## User Review Required

> [!IMPORTANT]
> **Dependency:** Dev 2 cannot do real integration until Dev 1 delivers the database interface + in-memory fake. The plan accounts for this by having Dev 1 deliver the interface contract and fake implementation in Phase 1, before the real SQLite implementation.

> [!IMPORTANT]
> **Theme file ownership:** Dev 1 is the sole owner of the theme file. All other devs must request changes through Dev 1 or via a tagged PR.

---

## Open Questions

> [!WARNING]
> 1. **State management pattern:** Should Zustand stores wrap the DB functions directly, or should there be a separate repository/service layer between Zustand and SQLite? The plan assumes Zustand stores call DB functions directly for simplicity.
> 2. **Sample data scope:** How many sample folders/notes should the "Load sample notes" button create? The plan assumes ~3 folders (nested) with ~6-8 notes (English, Arabic, mixed, HTML, table+callouts).
> 3. **Search approach:** Simple `LIKE` queries on SQLite, or should we use FTS (Full-Text Search)? The plan assumes simple `LIKE` for MVP with a note to upgrade later if performance is an issue.

---

# Dev 1 — Setup & Database

**Requirements:** M0, FR-11 (autosave), FR-30 (theme saving)
**Folders:** `src/data/`, `src/state/`, `src/theme/`

---

## Phase 1: Project Bootstrap & Interface Contract (Days 1–2)

> **Goal:** Everyone can clone, install, and run the app. The DB interface and in-memory fake are ready so Dev 2 (and others) are never blocked.

### Tasks

#### 1.1 — Create Expo Project & Configure

| Task | Details |
|------|---------|
| Init Expo project | `npx create-expo-app MindBox --template blank-typescript` |
| Configure `tsconfig.json` | `strict: true`, path aliases (`@/` → `src/`) |
| Add ESLint + Prettier | Standard RN config, add to `package.json` scripts |
| Setup `expo-router` | Install, create `app/` directory with `_layout.tsx` and `app/index.tsx` (empty Home placeholder) |
| `.gitignore` | Node modules, Expo build artifacts, `.env` |
| `README.md` | Node version, install steps, `npx expo start`, build instructions |
| Branch protection | On GitHub: require PR + 1 approval for `main` |

**Files created:**
```
app/
  _layout.tsx          # Root layout with Stack navigator
  index.tsx            # Placeholder Home screen (empty)
tsconfig.json
.eslintrc.js
.prettierrc
README.md
.gitignore
package.json
```

#### 1.2 — Define Database Interface (Contract)

> [!TIP]
> This is the most critical deliverable of Phase 1. It unblocks all other developers.

```
src/data/
  types.ts             # Folder, Note, Highlight, Settings types
  db-interface.ts      # Interface/type for all DB operations
  fake-db.ts           # In-memory implementation (Map-based)
  index.ts             # Re-exports, currently returns fake-db
```

**`src/data/types.ts`** — Core data types:
```typescript
export interface Folder {
  id: string;
  parentId: string | null;   // null = top level
  name: string;
  createdAt: number;         // ms timestamp
  updatedAt: number;
}

export interface Note {
  id: string;
  folderId: string | null;   // null = top level
  title: string;
  format: 'markdown' | 'html';
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface Highlight {
  id: string;
  noteId: string;
  color: 'yellow' | 'green' | 'blue' | 'pink';
  comment: string | null;
  exact: string;
  prefix: string;            // ~30 chars before
  suffix: string;            // ~30 chars after
  createdAt: number;
}

export type SettingKey = 'theme' | 'font_size' | 'direction';
export type ThemeMode = 'dark' | 'light';
export type Direction = 'auto' | 'rtl' | 'ltr';
```

**`src/data/db-interface.ts`** — All DB operations:
```typescript
export interface MindBoxDB {
  // Folders
  getFolders(parentId: string | null): Promise<Folder[]>;
  getFolder(id: string): Promise<Folder | null>;
  createFolder(name: string, parentId: string | null): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<void>;
  moveFolder(id: string, newParentId: string | null): Promise<void>;
  deleteFolder(id: string): Promise<void>;  // cascades
  getFolderPath(id: string): Promise<Folder[]>;  // breadcrumb
  getAllFolders(): Promise<Folder[]>;  // for move-to picker
  getSubfolderIds(id: string): Promise<string[]>;  // prevent circular move

  // Notes
  getNotes(folderId: string | null): Promise<Note[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(title: string, format: 'markdown' | 'html', folderId: string | null): Promise<Note>;
  updateNote(id: string, updates: Partial<Pick<Note, 'title' | 'content' | 'folderId'>>): Promise<void>;
  deleteNote(id: string): Promise<void>;  // cascades highlights
  searchNotes(query: string): Promise<Note[]>;

  // Highlights
  getHighlights(noteId: string): Promise<Highlight[]>;
  createHighlight(h: Omit<Highlight, 'id' | 'createdAt'>): Promise<Highlight>;
  updateHighlight(id: string, updates: Partial<Pick<Highlight, 'color' | 'comment'>>): Promise<void>;
  deleteHighlight(id: string): Promise<void>;

  // Settings
  getSetting(key: SettingKey): Promise<string | null>;
  setSetting(key: SettingKey, value: string): Promise<void>;
}
```

**`src/data/fake-db.ts`** — In-memory implementation using `Map` objects. Returns sorted results (latest `updatedAt` first). Used by all devs until the real SQLite is ready.

#### 1.3 — Theme File (Initial)

```
src/theme/
  colors.ts            # All color constants (dark + light)
  theme-context.ts     # React context + provider for theme
  index.ts             # Re-exports
```

**`src/theme/colors.ts`:**
```typescript
export const darkTheme = {
  mode: 'dark' as const,
  background: '#1e1e1e',
  text: '#dcddde',
  muted: '#999999',
  h1: '#e5636f',
  h2: '#5cabf0',
  h3: '#8fc37a',
  h4: '#e0a85c',
  border: '#3a3a3a',
  panel: '#252525',
  callout: '#2a2e38',
  goldCallout: '#3a3320',
  goldBorder: '#e0a800',
  highlight: {
    yellow: 'rgba(255,214,0,0.35)',
    green: 'rgba(80,200,120,0.32)',
    blue: 'rgba(80,160,255,0.32)',
    pink: 'rgba(255,100,150,0.32)',
  },
};

export const lightTheme = {
  mode: 'light' as const,
  background: '#ffffff',
  text: '#1a1a1a',
  muted: '#666666',
  h1: '#c0392b',
  h2: '#2874a6',
  h3: '#27ae60',
  h4: '#d4850d',
  border: '#e0e0e0',
  panel: '#f5f5f5',
  callout: '#eef1f7',
  goldCallout: '#fdf6e3',
  goldBorder: '#e0a800',
  highlight: {
    yellow: 'rgba(255,214,0,0.45)',
    green: 'rgba(80,200,120,0.42)',
    blue: 'rgba(80,160,255,0.42)',
    pink: 'rgba(255,100,150,0.42)',
  },
};

export type Theme = typeof darkTheme;
```

### Deliverables (End of Phase 1)
- [x] Repo created, all 4 devs added as collaborators
- [x] Everyone can `git clone` → `npm install` → `npx expo start` → empty Home screen on phone
- [x] DB interface + in-memory fake exported from `src/data/`
- [x] Theme file with dark + light colors
- [x] `README.md` with Node version, install, run instructions

---

## Phase 2: SQLite Implementation (Days 3–6)

> **Goal:** Replace the in-memory fake with a real, persistent SQLite database.

### Tasks

#### 2.1 — Install & Initialize SQLite

```
src/data/
  sqlite-db.ts         # Real SQLite implementation of MindBoxDB
  migrations.ts        # Table creation SQL
  index.ts             # Updated to return sqlite-db
```

**`src/data/migrations.ts`:**
```sql
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  folder_id TEXT,
  title TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('markdown', 'html')),
  content TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS highlights (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  color TEXT NOT NULL CHECK(color IN ('yellow','green','blue','pink')),
  comment TEXT,
  exact TEXT NOT NULL,
  prefix TEXT NOT NULL,
  suffix TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

#### 2.2 — Implement All MindBoxDB Methods

Each method in `sqlite-db.ts` mirrors the interface from Phase 1:

| Method group | Key implementation notes |
|---|---|
| **Folders** | `deleteFolder` uses a recursive CTE to find all subfolder IDs, then deletes related notes' highlights, notes, and folders in a transaction |
| **Notes** | `updateNote` sets `updated_at` to `Date.now()` on every save |
| **Highlights** | Straightforward CRUD |
| **Settings** | Uses `INSERT OR REPLACE` (upsert) |
| **Search** | `WHERE title LIKE '%query%' OR content LIKE '%query%' COLLATE NOCASE` |
| **Sort order** | All list queries: `ORDER BY updated_at DESC` (FR-08) |

#### 2.3 — ID Generation Utility

```
src/data/utils.ts      # generateId() using crypto.randomUUID() or fallback
```

### Deliverables (End of Phase 2)
- [x] SQLite tables created on app launch
- [x] All CRUD operations working and persisting across restarts
- [x] Cascading deletes (folder → subfolders → notes → highlights)
- [x] `src/data/index.ts` exports the real SQLite implementation
- [x] In-memory fake kept for testing

---

## Phase 3: Zustand State & Autosave (Days 7–9)

> **Goal:** Zustand stores wrap the DB, provide reactive state to components, and implement autosave (FR-11).

### Tasks

#### 3.1 — Zustand Stores

```
src/state/
  folder-store.ts      # Folders + notes list state
  note-store.ts        # Current note editing state + autosave
  settings-store.ts    # Theme, font size, direction
  index.ts             # Re-exports
```

**`src/state/folder-store.ts`:**
```typescript
interface FolderStore {
  folders: Folder[];
  notes: Note[];
  currentFolderId: string | null;
  breadcrumb: Folder[];
  loading: boolean;

  loadFolder(id: string | null): Promise<void>;
  createFolder(name: string): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<void>;
  moveItem(type: 'folder' | 'note', id: string, targetFolderId: string | null): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  createNote(title: string, format: 'markdown' | 'html'): Promise<Note>;
  deleteNote(id: string): Promise<void>;
}
```

**`src/state/note-store.ts`** — includes autosave logic:
```typescript
interface NoteStore {
  note: Note | null;
  isDirty: boolean;
  autosaveTimer: ReturnType<typeof setTimeout> | null;

  loadNote(id: string): Promise<void>;
  updateContent(content: string): void;    // sets dirty, starts 1s timer
  updateTitle(title: string): void;        // sets dirty, starts 1s timer
  save(): Promise<void>;                   // called by timer & on unmount
  cleanup(): void;                         // clear timer
}
```

> [!NOTE]
> **FR-11 Autosave logic:** On every keystroke, clear the previous timer and set a new 1-second timer. When the timer fires, call `save()`. Also call `save()` in the screen's cleanup/unmount effect.

**`src/state/settings-store.ts`:**
```typescript
interface SettingsStore {
  theme: ThemeMode;
  fontSize: number;        // percentage, 70–200
  direction: Direction;

  loadSettings(): Promise<void>;
  setTheme(mode: ThemeMode): Promise<void>;      // FR-30
  setFontSize(size: number): Promise<void>;
  setDirection(dir: Direction): Promise<void>;
}
```

#### 3.2 — Theme Context Integration

Update `src/theme/theme-context.ts` to read from `settings-store` and provide the correct theme object (dark/light) to the entire app via React context.

### Deliverables (End of Phase 3)
- [x] All Zustand stores functional, loading from and saving to SQLite
- [x] Autosave fires ~1 second after typing stops (FR-11)
- [x] Settings (theme, font size, direction) persist across restarts (FR-30)
- [x] Theme context provides correct colors app-wide

---

## Phase 4: Sample Data & Polish (Days 10–11)

> **Goal:** "Load sample notes" button, final validation, documentation.

### Tasks

#### 4.1 — Sample Data Generator

```
src/data/
  sample-data.ts       # Creates sample folders and notes
```

Creates:
- 📁 **"University Notes"** (top-level)
  - 📁 **"Data Structures"** (nested)
    - 📝 Markdown note with English content, headings, lists, code block
    - 📝 Markdown note with Arabic content (RTL test)
  - 📁 **"Web Development"**
    - 📝 HTML note (for HTML rendering test)
    - 📝 Markdown note with table + callout boxes
- 📁 **"Personal"** (top-level)
  - 📝 Mixed Arabic + English note
  - 📝 Note with many headings (TOC test)

#### 4.2 — Load Sample Data Button

Add a button to the Home screen (or a dev menu) that calls `loadSampleData()`. Check if data already exists to avoid duplicates.

#### 4.3 — Documentation

- Update `README.md` with final architecture overview
- Create `docs/DECISIONS.md` with any non-obvious choices

### Deliverables (End of Phase 4)
- [x] Sample data loads correctly with diverse content
- [x] `npx tsc --noEmit` passes
- [x] `docs/DECISIONS.md` exists
- [x] Dev 1 scope complete — ready for Phase 3 (Connect) of the overall timeline

---

# Dev 2 — Home & Folders

**Requirements:** FR-01 to FR-08, FR-60, FR-61
**Folders:** `app/index`, `app/folder/`, `app/search`, `src/components/`

---

## Phase 1: Home Screen — Basic Layout (Days 2–4)

> **Goal:** Home screen shows folders and notes, with the "+" FAB. Uses the in-memory fake DB until Dev 1's SQLite is ready.

### Tasks

#### 1.1 — Shared Components

```
src/components/
  FolderCard.tsx        # Folder list item (icon, name, date, long-press menu)
  NoteCard.tsx          # Note list item (icon, title, format badge, date, long-press menu)
  ItemList.tsx          # FlatList wrapper for folders + notes (sorted by updatedAt)
  FAB.tsx               # Floating Action Button with menu (New Folder / New Note / New HTML Note)
  EmptyState.tsx        # "No folders or notes yet" placeholder
  ConfirmDialog.tsx     # Reusable confirmation modal
  SearchBar.tsx         # Search input component
```

#### 1.2 — Home Screen

```
app/
  index.tsx             # Home screen
  _layout.tsx           # Root layout (already created by Dev 1)
```

**`app/index.tsx`:**
- Header: "MindBox" title + search icon (navigates to `/search`)
- Body: `ItemList` showing top-level folders and notes (`folderId = null`)
- FAB with 3 options: "New Folder", "New Markdown Note", "New HTML Note"
- Uses `folder-store` from Zustand
- Calls `loadFolder(null)` on mount
- Items sorted by `updatedAt` DESC (FR-08)

**UI behavior:**
- Tapping a folder → navigates to `/folder/[id]`
- Tapping a note → navigates to `/note/[id]` (reader, handled by Dev 4)
- Long-press on item → context menu (rename, move, delete)

### Deliverables (End of Phase 1)
- [x] Home screen renders with top-level items
- [x] FAB opens menu with 3 creation options
- [x] Shared components ready for reuse
- [x] Works with fake DB (or real DB if Dev 1 is done)

---

## Phase 2: Create, Rename, Delete (Days 5–8)

> **Goal:** Full CRUD for folders and notes. All confirmation dialogs in place.

### Tasks

#### 2.1 — Create Folder (FR-01)

- FAB → "New Folder" → text input dialog → `createFolder(name)`
- New folder appears at top of list (latest `updatedAt`)
- Validation: name cannot be empty

#### 2.2 — Create Note (FR-05)

- FAB → "New Markdown Note" / "New HTML Note" → text input for title → `createNote(title, format)`
- Navigates to `/note/[id]/edit` after creation (editor, handled by Dev 3)
- Validation: title cannot be empty

#### 2.3 — Rename (FR-03, FR-06)

- Long-press → "Rename" → pre-filled text input dialog → `renameFolder(id, name)` or `updateNote(id, { title })`
- List updates immediately

#### 2.4 — Delete with Confirmation (FR-04, FR-06)

- Long-press → "Delete" → `ConfirmDialog`
- **Folder delete message:** "Delete folder '{name}'? This will also delete X subfolders and Y notes inside it."
  - Requires counting descendants (call `getSubfolderIds` + count notes)
- **Note delete message:** "Delete note '{title}'? This cannot be undone."
- On confirm: `deleteFolder(id)` or `deleteNote(id)`, list refreshes

### Deliverables (End of Phase 2)
- [x] Create folder works (FR-01)
- [x] Create both note types works (FR-05)
- [x] Rename folder and note works (FR-03, FR-06)
- [x] Delete with descriptive confirmation works (FR-04, FR-06)
- [x] Data persists across restarts (if connected to real DB)

---

## Phase 3: Folder Screen & Nesting (Days 9–12)

> **Goal:** Navigate into folders, see breadcrumbs, full nesting support.

### Tasks

#### 3.1 — Folder Screen

```
app/
  folder/
    [id].tsx           # Folder contents screen
```

**`app/folder/[id].tsx`:**
- Header: folder name + breadcrumb path (FR-02)
- Body: `ItemList` showing this folder's subfolders and notes
- FAB: same 3 creation options (creates inside current folder)
- Same long-press context menu as Home

#### 3.2 — Breadcrumb Component

```
src/components/
  Breadcrumb.tsx       # Tappable breadcrumb path
```

- Shows: `Home > Parent > Current`
- Each segment is tappable → navigates to that folder (or Home)
- Uses `getFolderPath(id)` from DB
- Scrollable horizontally if path is long

#### 3.3 — Move to Folder (FR-07)

```
src/components/
  MovePicker.tsx       # Folder picker modal/screen
```

- Long-press → "Move to..." → opens folder picker
- Shows all folders as a tree/list
- Current folder and its subfolders are disabled (prevents circular move — FR-07)
- "Top level" option to move to root
- On select: `moveItem(type, id, targetFolderId)` → list refreshes
- Validation: a folder cannot be moved into itself or any of its descendants

### Deliverables (End of Phase 3)
- [x] Folder screen with subfolders and notes (FR-02)
- [x] Breadcrumb navigation (FR-02)
- [x] Move items between folders (FR-07)
- [x] Circular move prevention (FR-07)
- [x] Nesting works to any depth

---

## Phase 4: Search Screen (Days 13–15)

> **Goal:** Functional search with results showing title, folder, and snippet.

### Tasks

#### 4.1 — Search Screen

```
app/
  search.tsx           # Search screen
```

**`app/search.tsx`:**
- Top: `SearchBar` with auto-focus and debounced input (300ms)
- Body: list of matching notes
- Each result shows (FR-61):
  - Note title (bold)
  - Folder path (muted, e.g. "University Notes > Data Structures")
  - Snippet: ~80 chars around the first match, with the query highlighted
- Tapping a result → navigates to `/note/[id]` (reader)
- Empty state: "No results" if query has no matches, "Search your notes" if input is empty
- Case-insensitive matching (FR-60)

#### 4.2 — Snippet Generation

```
src/components/
  SearchResultCard.tsx # Individual search result with snippet
```

- Extract snippet from `note.content`: find first occurrence of query, take ~40 chars before and after
- Highlight the matched text (bold or colored)
- If match is in title only, show first ~80 chars of content as snippet

#### 4.3 — Integration with Home

- Home screen's search icon navigates to `/search`
- Search screen has back button to return to Home

### Deliverables (End of Phase 4)
- [x] Search finds notes by title and content (FR-60)
- [x] Results show title, folder, snippet (FR-61)
- [x] Debounced input for performance
- [x] `npx tsc --noEmit` passes
- [x] Dev 2 scope complete

---

# Combined Timeline View

```mermaid
gantt
    title Dev 1 & Dev 2 — Phased Timeline
    dateFormat  YYYY-MM-DD
    axisFormat  %b %d

    section Dev 1 (Setup & DB)
    P1 - Project Bootstrap & Interface     :d1p1, 2026-12-01, 2d
    P2 - SQLite Implementation             :d1p2, after d1p1, 4d
    P3 - Zustand State & Autosave          :d1p3, after d1p2, 3d
    P4 - Sample Data & Polish              :d1p4, after d1p3, 2d

    section Dev 2 (Home & Folders)
    P1 - Home Screen Layout                :d2p1, 2026-12-02, 3d
    P2 - Create / Rename / Delete          :d2p2, after d2p1, 4d
    P3 - Folder Screen & Nesting           :d2p3, after d2p2, 4d
    P4 - Search Screen                     :d2p4, after d2p3, 3d

    section Integration
    Switch from fake-db to real SQLite     :milestone, 2026-12-07, 0d
```

---

# Requirements Traceability

| Requirement | Description | Owner | Phase |
|---|---|---|---|
| **M0** | Project setup, SQLite, theme file | Dev 1 | P1 + P2 |
| **FR-01** | Create folder from Home | Dev 2 | P2 |
| **FR-02** | Nested folders, breadcrumb | Dev 2 | P3 |
| **FR-03** | Rename folder | Dev 2 | P2 |
| **FR-04** | Delete folder (with confirmation) | Dev 2 | P2 |
| **FR-05** | Create MD/HTML note | Dev 2 | P2 |
| **FR-06** | Rename/delete note | Dev 2 | P2 |
| **FR-07** | Move note/folder (prevent circular) | Dev 2 | P3 |
| **FR-08** | List sorted by latest updated | Dev 2 | P1 |
| **FR-11** | Autosave (~1s after typing) | Dev 1 | P3 |
| **FR-30** | Theme saving (dark/light persist) | Dev 1 | P3 |
| **FR-60** | Search by title/content | Dev 2 | P4 |
| **FR-61** | Results: title, folder, snippet | Dev 2 | P4 |

---

## Verification Plan

### Automated Tests

```bash
# Type checking (must pass at every phase end)
npx tsc --noEmit

# Linting
npx eslint . --ext .ts,.tsx

# Unit tests (Dev 1 — DB layer)
npx jest src/data/
```

**Unit tests to write (Dev 1):**
- `sqlite-db.test.ts`: CRUD operations, cascade delete, search query, sort order
- `sample-data.test.ts`: Verify sample data creates expected structure

### Manual Verification

| Check | Phase | How |
|---|---|---|
| App opens to empty Home screen | Dev 1 P1 | `npx expo start` on a real phone |
| Data survives restart | Dev 1 P2 | Create a folder, close app, reopen |
| Autosave works | Dev 1 P3 | Type in editor, kill app after 2s, reopen, content is saved |
| Theme persists | Dev 1 P3 | Switch to light, restart, still light |
| Create/rename/delete folder | Dev 2 P2 | Test all operations, verify list updates |
| Delete confirmation shows counts | Dev 2 P2 | Delete folder with 2 subfolders and 3 notes, verify message |
| Breadcrumb navigation | Dev 2 P3 | Navigate 3 levels deep, tap each breadcrumb segment |
| Move prevents circular | Dev 2 P3 | Try to move parent into child → should be disabled |
| Search finds by content | Dev 2 P4 | Search for a word inside a note body |
| Search snippet highlights | Dev 2 P4 | Verify matched text is visually highlighted |
| Arabic text in search | Dev 2 P4 | Search for Arabic word, verify results |
| Sample data loads | Dev 1 P4 | Tap "Load sample notes", verify diverse content appears |
