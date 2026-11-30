import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { FileKind, Folder, FolderFile, Note, Highlight, SettingKey } from './types';
import { MindBoxDB } from './db-interface';
import { generateId } from './utils';
import { deleteStoredFile } from './file-storage';

// ── Row types (snake_case from DB) ─────────────────────────

interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  created_at: number;
  updated_at: number;
}

interface NoteRow {
  id: string;
  folder_id: string | null;
  title: string;
  format: string;
  content: string;
  created_at: number;
  updated_at: number;
}

interface HighlightRow {
  id: string;
  note_id: string;
  color: string;
  comment: string | null;
  exact: string;
  prefix: string;
  suffix: string;
  created_at: number;
}

interface SettingRow {
  key: string;
  value: string;
}

interface FileRow {
  id: string;
  folder_id: string | null;
  name: string;
  file_kind: string;
  extension: string;
  mime_type: string;
  local_uri: string;
  size_bytes: number;
  created_at: number;
  updated_at: number;
}

interface IdRow {
  id: string;
}

// ── Mapping helpers ────────────────────────────────────────

function rowToFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToNote(row: NoteRow): Note {
  return {
    id: row.id,
    folderId: row.folder_id,
    title: row.title,
    format: row.format as 'markdown' | 'html',
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToHighlight(row: HighlightRow): Highlight {
  return {
    id: row.id,
    noteId: row.note_id,
    color: row.color as Highlight['color'],
    comment: row.comment,
    exact: row.exact,
    prefix: row.prefix,
    suffix: row.suffix,
    createdAt: row.created_at,
  };
}

function rowToFolderFile(row: FileRow): FolderFile {
  return {
    id: row.id,
    folderId: row.folder_id,
    name: row.name,
    fileKind: row.file_kind as FileKind,
    extension: row.extension,
    mimeType: row.mime_type,
    localUri: row.local_uri,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function escapeLikePattern(query: string): string {
  const escaped = query.replace(/[\\%_]/g, '\\$&');
  return `%${escaped}%`;
}

// ── SQLiteDB implementation ────────────────────────────────

export class SQLiteDB implements MindBoxDB {
  private db: SQLiteDatabase | null = null;

  private getDb(): SQLiteDatabase {
    if (!this.db) {
      throw new Error('Database not initialized. Call initialize() first.');
    }
    return this.db;
  }

  async initialize(): Promise<void> {
    this.db = await openDatabaseAsync('mindbox.db');

    await this.db.execAsync('PRAGMA journal_mode = WAL;');
    await this.db.execAsync('PRAGMA foreign_keys = ON;');

    await this.db.execAsync(`
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        parent_id TEXT,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    await this.db.execAsync(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        folder_id TEXT,
        title TEXT NOT NULL,
        format TEXT NOT NULL CHECK(format IN ('markdown', 'html')),
        content TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    await this.db.execAsync(`
      CREATE TABLE IF NOT EXISTS highlights (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL,
        color TEXT NOT NULL CHECK(color IN ('yellow','green','blue','pink')),
        comment TEXT,
        exact TEXT NOT NULL,
        prefix TEXT NOT NULL,
        suffix TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    await this.db.execAsync(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    await this.db.execAsync(`
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY,
        folder_id TEXT,
        name TEXT NOT NULL,
        file_kind TEXT NOT NULL,
        extension TEXT NOT NULL DEFAULT '',
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        local_uri TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    await this.db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_folders_parent_id ON folders(parent_id);
      CREATE INDEX IF NOT EXISTS idx_notes_folder_id ON notes(folder_id);
      CREATE INDEX IF NOT EXISTS idx_highlights_note_id ON highlights(note_id);
      CREATE INDEX IF NOT EXISTS idx_files_folder_id ON files(folder_id);
    `);
  }

  // ── Folders ──────────────────────────────────────────────

  async getFolders(parentId: string | null): Promise<Folder[]> {
    const db = this.getDb();
    let rows: FolderRow[];
    if (parentId === null) {
      rows = await db.getAllAsync<FolderRow>(
        'SELECT * FROM folders WHERE parent_id IS NULL ORDER BY updated_at DESC',
      );
    } else {
      rows = await db.getAllAsync<FolderRow>(
        'SELECT * FROM folders WHERE parent_id = ? ORDER BY updated_at DESC',
        [parentId],
      );
    }
    return rows.map(rowToFolder);
  }

  async getFolder(id: string): Promise<Folder | null> {
    const db = this.getDb();
    const row = await db.getFirstAsync<FolderRow>(
      'SELECT * FROM folders WHERE id = ?',
      [id],
    );
    return row ? rowToFolder(row) : null;
  }

  async createFolder(name: string, parentId: string | null): Promise<Folder> {
    const db = this.getDb();
    const now = Date.now();
    const id = generateId();
    await db.runAsync(
      'INSERT INTO folders (id, parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [id, parentId, name, now, now],
    );
    return { id, parentId, name, createdAt: now, updatedAt: now };
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const db = this.getDb();
    await db.runAsync(
      'UPDATE folders SET name = ?, updated_at = ? WHERE id = ?',
      [name, Date.now(), id],
    );
  }

  async moveFolder(id: string, newParentId: string | null): Promise<void> {
    const db = this.getDb();
    await db.runAsync(
      'UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?',
      [newParentId, Date.now(), id],
    );
  }

  async deleteFolder(id: string): Promise<void> {
    const db = this.getDb();
    const filesToCleanup: string[] = [];

    await db.withTransactionAsync(async () => {
      // Collect all descendant folder IDs using recursive CTE
      const descendantRows = await db.getAllAsync<IdRow>(
        `WITH RECURSIVE sub AS (
           SELECT id FROM folders WHERE id = ?
           UNION ALL
           SELECT f.id FROM folders f JOIN sub s ON f.parent_id = s.id
         )
         SELECT id FROM sub`,
        [id],
      );
      const allFolderIds = descendantRows.map((r) => r.id);

      for (const folderId of allFolderIds) {
        const folderFiles = await db.getAllAsync<Pick<FileRow, 'local_uri'>>(
          'SELECT local_uri FROM files WHERE folder_id = ?',
          [folderId],
        );
        for (const f of folderFiles) {
          filesToCleanup.push(f.local_uri);
        }
        await db.runAsync('DELETE FROM files WHERE folder_id = ?', [folderId]);

        // Delete highlights for notes in this folder
        await db.runAsync(
          `DELETE FROM highlights WHERE note_id IN (
             SELECT id FROM notes WHERE folder_id = ?
           )`,
          [folderId],
        );
        // Delete notes in this folder
        await db.runAsync('DELETE FROM notes WHERE folder_id = ?', [folderId]);
        // Delete the folder itself
        await db.runAsync('DELETE FROM folders WHERE id = ?', [folderId]);
      }
    });

    await Promise.all(filesToCleanup.map((uri) => deleteStoredFile(uri)));
  }

  async getFolderPath(id: string): Promise<Folder[]> {
    const db = this.getDb();
    const path: Folder[] = [];
    let currentId: string | null = id;

    while (currentId !== null) {
      const row: FolderRow | null = await db.getFirstAsync<FolderRow>(
        'SELECT * FROM folders WHERE id = ?',
        [currentId],
      );
      if (!row) break;
      path.unshift(rowToFolder(row));
      currentId = row.parent_id;
    }

    return path;
  }

  async getAllFolders(): Promise<Folder[]> {
    const db = this.getDb();
    const rows = await db.getAllAsync<FolderRow>(
      'SELECT * FROM folders ORDER BY updated_at DESC',
    );
    return rows.map(rowToFolder);
  }

  async getSubfolderIds(id: string): Promise<string[]> {
    const db = this.getDb();
    const rows = await db.getAllAsync<IdRow>(
      `WITH RECURSIVE sub AS (
         SELECT id FROM folders WHERE parent_id = ?
         UNION ALL
         SELECT f.id FROM folders f JOIN sub s ON f.parent_id = s.id
       )
       SELECT id FROM sub`,
      [id],
    );
    return rows.map((r) => r.id);
  }

  async getFolderChildCounts(
    id: string,
  ): Promise<{ folders: number; notes: number; files: number }> {
    const db = this.getDb();
    const row = await db.getFirstAsync<{
      folders: number;
      notes: number;
      files: number;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM folders WHERE parent_id = ?) AS folders,
         (SELECT COUNT(*) FROM notes WHERE folder_id = ?) AS notes,
         (SELECT COUNT(*) FROM files WHERE folder_id = ?) AS files`,
      [id, id, id],
    );
    return {
      folders: row?.folders ?? 0,
      notes: row?.notes ?? 0,
      files: row?.files ?? 0,
    };
  }

  // ── Notes ────────────────────────────────────────────────

  async getNotes(folderId: string | null): Promise<Note[]> {
    const db = this.getDb();
    let rows: NoteRow[];
    if (folderId === null) {
      rows = await db.getAllAsync<NoteRow>(
        'SELECT * FROM notes WHERE folder_id IS NULL ORDER BY updated_at DESC',
      );
    } else {
      rows = await db.getAllAsync<NoteRow>(
        'SELECT * FROM notes WHERE folder_id = ? ORDER BY updated_at DESC',
        [folderId],
      );
    }
    return rows.map(rowToNote);
  }

  async getNoteSummaries(folderId: string | null): Promise<Note[]> {
    const db = this.getDb();
    let rows: NoteRow[];
    if (folderId === null) {
      rows = await db.getAllAsync<NoteRow>(
        "SELECT id, folder_id, title, format, '' AS content, created_at, updated_at FROM notes WHERE folder_id IS NULL ORDER BY updated_at DESC",
      );
    } else {
      rows = await db.getAllAsync<NoteRow>(
        "SELECT id, folder_id, title, format, '' AS content, created_at, updated_at FROM notes WHERE folder_id = ? ORDER BY updated_at DESC",
        [folderId],
      );
    }
    return rows.map(rowToNote);
  }

  async getNote(id: string): Promise<Note | null> {
    const db = this.getDb();
    const row = await db.getFirstAsync<NoteRow>(
      'SELECT * FROM notes WHERE id = ?',
      [id],
    );
    return row ? rowToNote(row) : null;
  }

  async createNote(
    title: string,
    format: 'markdown' | 'html',
    folderId: string | null,
    initialContent = '',
  ): Promise<Note> {
    const db = this.getDb();
    const now = Date.now();
    const id = generateId();
    await db.runAsync(
      'INSERT INTO notes (id, folder_id, title, format, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, folderId, title, format, initialContent, now, now],
    );
    return {
      id,
      folderId,
      title,
      format,
      content: initialContent,
      createdAt: now,
      updatedAt: now,
    };
  }

  async updateNote(
    id: string,
    updates: Partial<Pick<Note, 'title' | 'content' | 'folderId'>>,
  ): Promise<void> {
    const db = this.getDb();
    const setClauses: string[] = [];
    const values: (string | number | null)[] = [];

    if (updates.title !== undefined) {
      setClauses.push('title = ?');
      values.push(updates.title);
    }
    if (updates.content !== undefined) {
      setClauses.push('content = ?');
      values.push(updates.content);
    }
    if (updates.folderId !== undefined) {
      setClauses.push('folder_id = ?');
      values.push(updates.folderId);
    }

    if (setClauses.length === 0) return;

    setClauses.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);

    await db.runAsync(
      `UPDATE notes SET ${setClauses.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async deleteNote(id: string): Promise<void> {
    const db = this.getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM highlights WHERE note_id = ?', [id]);
      await db.runAsync('DELETE FROM notes WHERE id = ?', [id]);
    });
  }

  async searchNotes(query: string): Promise<Note[]> {
    const db = this.getDb();
    const pattern = escapeLikePattern(query);
    const rows = await db.getAllAsync<NoteRow>(
      `SELECT * FROM notes
       WHERE title LIKE ? ESCAPE '\\' COLLATE NOCASE OR content LIKE ? ESCAPE '\\' COLLATE NOCASE
       ORDER BY updated_at DESC
       LIMIT 100`,
      [pattern, pattern],
    );
    return rows.map(rowToNote);
  }

  // ── Files ────────────────────────────────────────────────

  async getFiles(folderId: string | null): Promise<FolderFile[]> {
    const db = this.getDb();
    let rows: FileRow[];
    if (folderId === null) {
      rows = await db.getAllAsync<FileRow>(
        'SELECT * FROM files WHERE folder_id IS NULL ORDER BY updated_at DESC',
      );
    } else {
      rows = await db.getAllAsync<FileRow>(
        'SELECT * FROM files WHERE folder_id = ? ORDER BY updated_at DESC',
        [folderId],
      );
    }
    return rows.map(rowToFolderFile);
  }

  async getFile(id: string): Promise<FolderFile | null> {
    const db = this.getDb();
    const row = await db.getFirstAsync<FileRow>(
      'SELECT * FROM files WHERE id = ?',
      [id],
    );
    return row ? rowToFolderFile(row) : null;
  }

  async createFile(
    file: Omit<FolderFile, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<FolderFile> {
    const db = this.getDb();
    const now = Date.now();
    const id = generateId();
    await db.runAsync(
      `INSERT INTO files (id, folder_id, name, file_kind, extension, mime_type, local_uri, size_bytes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        file.folderId,
        file.name,
        file.fileKind,
        file.extension,
        file.mimeType,
        file.localUri,
        file.sizeBytes,
        now,
        now,
      ],
    );
    return { ...file, id, createdAt: now, updatedAt: now };
  }

  async updateFile(
    id: string,
    updates: Partial<Pick<FolderFile, 'name' | 'folderId'>>,
  ): Promise<void> {
    const db = this.getDb();
    const setClauses: string[] = [];
    const values: (string | number | null)[] = [];

    if (updates.name !== undefined) {
      setClauses.push('name = ?');
      values.push(updates.name);
    }
    if (updates.folderId !== undefined) {
      setClauses.push('folder_id = ?');
      values.push(updates.folderId);
    }

    if (setClauses.length === 0) return;
    setClauses.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);

    await db.runAsync(
      `UPDATE files SET ${setClauses.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async deleteFile(id: string): Promise<void> {
    const db = this.getDb();
    const existing = await db.getFirstAsync<Pick<FileRow, 'local_uri'>>(
      'SELECT local_uri FROM files WHERE id = ?',
      [id],
    );
    await db.runAsync('DELETE FROM files WHERE id = ?', [id]);
    if (existing?.local_uri) {
      await deleteStoredFile(existing.local_uri);
    }
  }

  async searchFiles(query: string): Promise<FolderFile[]> {
    const db = this.getDb();
    const pattern = escapeLikePattern(query);
    const rows = await db.getAllAsync<FileRow>(
      `SELECT * FROM files
       WHERE name LIKE ? ESCAPE '\\' COLLATE NOCASE OR extension LIKE ? ESCAPE '\\' COLLATE NOCASE OR file_kind LIKE ? ESCAPE '\\' COLLATE NOCASE
       ORDER BY updated_at DESC
       LIMIT 100`,
      [pattern, pattern, pattern],
    );
    return rows.map(rowToFolderFile);
  }

  // ── Highlights ───────────────────────────────────────────

  async getHighlights(noteId: string): Promise<Highlight[]> {
    const db = this.getDb();
    const rows = await db.getAllAsync<HighlightRow>(
      'SELECT * FROM highlights WHERE note_id = ? ORDER BY created_at DESC',
      [noteId],
    );
    return rows.map(rowToHighlight);
  }

  async createHighlight(
    h: Omit<Highlight, 'id' | 'createdAt'>,
  ): Promise<Highlight> {
    const db = this.getDb();
    const id = generateId();
    const createdAt = Date.now();
    await db.runAsync(
      'INSERT INTO highlights (id, note_id, color, comment, exact, prefix, suffix, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, h.noteId, h.color, h.comment, h.exact, h.prefix, h.suffix, createdAt],
    );
    return { ...h, id, createdAt };
  }

  async updateHighlight(
    id: string,
    updates: Partial<Pick<Highlight, 'color' | 'comment'>>,
  ): Promise<void> {
    const db = this.getDb();
    const setClauses: string[] = [];
    const values: (string | null)[] = [];

    if (updates.color !== undefined) {
      setClauses.push('color = ?');
      values.push(updates.color);
    }
    if (updates.comment !== undefined) {
      setClauses.push('comment = ?');
      values.push(updates.comment);
    }

    if (setClauses.length === 0) return;

    values.push(id);

    await db.runAsync(
      `UPDATE highlights SET ${setClauses.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async deleteHighlight(id: string): Promise<void> {
    const db = this.getDb();
    await db.runAsync('DELETE FROM highlights WHERE id = ?', [id]);
  }

  // ── Settings ─────────────────────────────────────────────

  async getSetting(key: SettingKey): Promise<string | null> {
    const db = this.getDb();
    const row = await db.getFirstAsync<SettingRow>(
      'SELECT * FROM settings WHERE key = ?',
      [key],
    );
    return row ? row.value : null;
  }

  async setSetting(key: SettingKey, value: string): Promise<void> {
    const db = this.getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
      [key, value],
    );
  }
}
