import { Folder, FolderFile, Note, Highlight, SettingKey } from './types';
import { MindBoxDB } from './db-interface';
import { generateId } from './utils';
import { deleteStoredFile } from './file-storage';

export interface FakeDBOptions {
  storageKey?: string;
}

interface SerializedFakeDB {
  folders: Folder[];
  notes: Note[];
  files?: FolderFile[];
  highlights: Highlight[];
  settings: [SettingKey, string][];
}

export class FakeDB implements MindBoxDB {
  private folders = new Map<string, Folder>();
  private notes = new Map<string, Note>();
  private files = new Map<string, FolderFile>();
  private highlights = new Map<string, Highlight>();
  private settings = new Map<SettingKey, string>();
  private readonly storageKey?: string;

  constructor(options: FakeDBOptions = {}) {
    this.storageKey = options.storageKey;
  }

  private persist(): void {
    if (!this.storageKey || typeof localStorage === 'undefined') return;
    try {
      const payload: SerializedFakeDB = {
        folders: Array.from(this.folders.values()),
        notes: Array.from(this.notes.values()),
        files: Array.from(this.files.values()),
        highlights: Array.from(this.highlights.values()),
        settings: Array.from(this.settings.entries()),
      };
      localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or serialization errors
    }
  }

  async initialize(): Promise<void> {
    if (!this.storageKey || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SerializedFakeDB>;
      this.folders = new Map((parsed.folders ?? []).map((f) => [f.id, f]));
      this.notes = new Map((parsed.notes ?? []).map((n) => [n.id, n]));
      this.files = new Map((parsed.files ?? []).map((f) => [f.id, f]));
      this.highlights = new Map((parsed.highlights ?? []).map((h) => [h.id, h]));
      this.settings = new Map(parsed.settings ?? []);
    } catch {
      // Fall back to empty database if stored JSON is corrupted
    }
  }

  // ── Folders ──────────────────────────────────────────────

  async getFolders(parentId: string | null): Promise<Folder[]> {
    return Array.from(this.folders.values())
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getFolder(id: string): Promise<Folder | null> {
    return this.folders.get(id) ?? null;
  }

  async createFolder(name: string, parentId: string | null): Promise<Folder> {
    const now = Date.now();
    const folder: Folder = {
      id: generateId(),
      parentId,
      name,
      createdAt: now,
      updatedAt: now,
    };
    this.folders.set(folder.id, folder);
    this.persist();
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const folder = this.folders.get(id);
    if (!folder) return;
    this.folders.set(id, { ...folder, name, updatedAt: Date.now() });
    this.persist();
  }

  async moveFolder(id: string, newParentId: string | null): Promise<void> {
    const folder = this.folders.get(id);
    if (!folder) return;
    this.folders.set(id, { ...folder, parentId: newParentId, updatedAt: Date.now() });
    this.persist();
  }

  async deleteFolder(id: string): Promise<void> {
    // Recursively collect all subfolder ids
    const idsToDelete = await this.getSubfolderIds(id);
    idsToDelete.push(id);
    const urisToCleanup: string[] = [];

    for (const folderId of idsToDelete) {
      const files = Array.from(this.files.values()).filter(
        (f) => f.folderId === folderId,
      );
      for (const file of files) {
        urisToCleanup.push(file.localUri);
        this.files.delete(file.id);
      }

      // Delete all notes in this folder and their highlights
      const notes = Array.from(this.notes.values()).filter(
        (n) => n.folderId === folderId,
      );
      for (const note of notes) {
        // Delete highlights for this note
        for (const [hId, h] of this.highlights) {
          if (h.noteId === note.id) {
            this.highlights.delete(hId);
          }
        }
        this.notes.delete(note.id);
      }
      this.folders.delete(folderId);
    }
    this.persist();
    await Promise.all(urisToCleanup.map((uri) => deleteStoredFile(uri)));
  }

  async getFolderPath(id: string): Promise<Folder[]> {
    const path: Folder[] = [];
    let current = this.folders.get(id);
    while (current) {
      path.unshift(current);
      current = current.parentId ? this.folders.get(current.parentId) : undefined;
    }
    return path;
  }

  async getAllFolders(): Promise<Folder[]> {
    return Array.from(this.folders.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
  }

  async getSubfolderIds(id: string): Promise<string[]> {
    const result: string[] = [];
    const children = Array.from(this.folders.values()).filter(
      (f) => f.parentId === id,
    );
    for (const child of children) {
      result.push(child.id);
      const grandchildren = await this.getSubfolderIds(child.id);
      result.push(...grandchildren);
    }
    return result;
  }

  async getFolderChildCounts(
    id: string,
  ): Promise<{ folders: number; notes: number; files: number }> {
    const folders = Array.from(this.folders.values()).filter(
      (f) => f.parentId === id,
    ).length;
    const notes = Array.from(this.notes.values()).filter(
      (n) => n.folderId === id,
    ).length;
    const files = Array.from(this.files.values()).filter(
      (f) => f.folderId === id,
    ).length;
    return { folders, notes, files };
  }

  // ── Notes ────────────────────────────────────────────────

  async getNotes(folderId: string | null): Promise<Note[]> {
    return Array.from(this.notes.values())
      .filter((n) => n.folderId === folderId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getNoteSummaries(folderId: string | null): Promise<Note[]> {
    return Array.from(this.notes.values())
      .filter((n) => n.folderId === folderId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((n) => ({ ...n, content: '' }));
  }

  async getNote(id: string): Promise<Note | null> {
    return this.notes.get(id) ?? null;
  }

  async createNote(
    title: string,
    format: 'markdown' | 'html',
    folderId: string | null,
    initialContent = '',
  ): Promise<Note> {
    const now = Date.now();
    const note: Note = {
      id: generateId(),
      folderId,
      title,
      format,
      content: initialContent,
      createdAt: now,
      updatedAt: now,
    };
    this.notes.set(note.id, note);
    this.persist();
    return note;
  }

  async updateNote(
    id: string,
    updates: Partial<Pick<Note, 'title' | 'content' | 'folderId'>>,
  ): Promise<void> {
    const note = this.notes.get(id);
    if (!note) return;
    this.notes.set(id, { ...note, ...updates, updatedAt: Date.now() });
    this.persist();
  }

  async deleteNote(id: string): Promise<void> {
    // Delete all highlights for this note
    for (const [hId, h] of this.highlights) {
      if (h.noteId === id) {
        this.highlights.delete(hId);
      }
    }
    this.notes.delete(id);
    this.persist();
  }

  async searchNotes(query: string): Promise<Note[]> {
    const lower = query.toLowerCase();
    return Array.from(this.notes.values())
      .filter(
        (n) =>
          n.title.toLowerCase().includes(lower) ||
          n.content.toLowerCase().includes(lower),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // ── Files ────────────────────────────────────────────────

  async getFiles(folderId: string | null): Promise<FolderFile[]> {
    return Array.from(this.files.values())
      .filter((f) => f.folderId === folderId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getFile(id: string): Promise<FolderFile | null> {
    return this.files.get(id) ?? null;
  }

  async createFile(
    file: Omit<FolderFile, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<FolderFile> {
    const now = Date.now();
    const record: FolderFile = {
      ...file,
      id: generateId(),
      createdAt: now,
      updatedAt: now,
    };
    this.files.set(record.id, record);
    this.persist();
    return record;
  }

  async updateFile(
    id: string,
    updates: Partial<Pick<FolderFile, 'name' | 'folderId'>>,
  ): Promise<void> {
    const file = this.files.get(id);
    if (!file) return;
    this.files.set(id, { ...file, ...updates, updatedAt: Date.now() });
    this.persist();
  }

  async deleteFile(id: string): Promise<void> {
    const existing = this.files.get(id);
    this.files.delete(id);
    this.persist();
    if (existing?.localUri) {
      await deleteStoredFile(existing.localUri);
    }
  }

  async searchFiles(query: string): Promise<FolderFile[]> {
    const lower = query.toLowerCase();
    return Array.from(this.files.values())
      .filter(
        (f) =>
          f.name.toLowerCase().includes(lower) ||
          f.extension.toLowerCase().includes(lower) ||
          f.fileKind.toLowerCase().includes(lower),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // ── Highlights ───────────────────────────────────────────

  async getHighlights(noteId: string): Promise<Highlight[]> {
    return Array.from(this.highlights.values())
      .filter((h) => h.noteId === noteId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async createHighlight(
    h: Omit<Highlight, 'id' | 'createdAt'>,
  ): Promise<Highlight> {
    const highlight: Highlight = {
      ...h,
      id: generateId(),
      createdAt: Date.now(),
    };
    this.highlights.set(highlight.id, highlight);
    this.persist();
    return highlight;
  }

  async updateHighlight(
    id: string,
    updates: Partial<Pick<Highlight, 'color' | 'comment'>>,
  ): Promise<void> {
    const highlight = this.highlights.get(id);
    if (!highlight) return;
    this.highlights.set(id, { ...highlight, ...updates });
    this.persist();
  }

  async deleteHighlight(id: string): Promise<void> {
    this.highlights.delete(id);
    this.persist();
  }

  // ── Settings ─────────────────────────────────────────────

  async getSetting(key: SettingKey): Promise<string | null> {
    return this.settings.get(key) ?? null;
  }

  async setSetting(key: SettingKey, value: string): Promise<void> {
    this.settings.set(key, value);
    this.persist();
  }
}
