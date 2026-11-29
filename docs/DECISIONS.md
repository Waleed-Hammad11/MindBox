# MindBox — Architecture Decisions

## 1. expo-sqlite Async API

**Decision:** Use `expo-sqlite`'s async API (`openDatabaseAsync`, `getAllAsync`, `runAsync`, etc.) rather than the legacy synchronous API.

**Rationale:** Expo SDK 58 ships the async-only `expo-sqlite` module. The synchronous API (`openDatabase`) was deprecated and removed. The async API integrates cleanly with React Native's async rendering pipeline and avoids blocking the JS thread during large queries.

## 2. Zustand for State Management

**Decision:** Use Zustand for all client-side state (folder navigation, note editing, settings).

**Rationale:** Zustand is minimal (~1 KB), has zero boilerplate compared to Redux, works naturally with async operations, and doesn't require React Context providers. Its `create` stores are plain functions that can be called outside React components, which simplifies the autosave debounce logic in the note store.

## 3. Simple LIKE Search

**Decision:** Use `LIKE '%query%' COLLATE NOCASE` for note search instead of SQLite FTS5.

**Rationale:** For a personal notes app with hundreds to low-thousands of notes, `LIKE` is fast enough and requires no extra setup (no FTS virtual tables, no tokenizer configuration, no content sync triggers). If search performance becomes an issue, we can upgrade to FTS5 with a migration that creates a virtual table and populates it from existing notes.

## 4. generateId() Instead of uuid

**Decision:** Generate IDs with `Date.now().toString(36) + Math.random().toString(36).substring(2, 10)` instead of using the `uuid` package.

**Rationale:** Avoids adding a dependency and the associated native module setup (`react-native-get-random-values` is imported but only for potential future use). The generated IDs are unique enough for a single-user, single-device app — collisions would require two IDs generated in the same millisecond with the same random suffix, which is astronomically unlikely. IDs are not exposed externally and don't need to conform to any standard format.

## 5. Snake-case DB Columns / CamelCase TypeScript

**Decision:** Store columns in `snake_case` in SQLite and map to `camelCase` TypeScript properties in explicit row-to-model mapping functions.

**Rationale:** `snake_case` is the convention for SQL column names, while `camelCase` is the TypeScript/JavaScript convention. Explicit mapping functions (`rowToFolder`, `rowToNote`, `rowToHighlight`) make the boundary clear and avoid property-name mismatches at runtime.

## 6. Autosave with 1-Second Debounce

**Decision:** The note editor auto-saves content and title changes with a 1-second debounce. On unmount (cleanup), any dirty state is flushed immediately.

**Rationale:** Balances user experience (no manual save button needed) with write efficiency (don't write to SQLite on every keystroke). The 1-second delay is short enough that data loss is minimal if the app crashes, and long enough to batch rapid typing into a single write.
