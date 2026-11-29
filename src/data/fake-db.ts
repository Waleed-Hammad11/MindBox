import { Folder, Note, Highlight, SettingKey } from './types';
import { MindBoxDB } from './db-interface';
import { generateId } from './utils';

export class FakeDB implements MindBoxDB {
  private folders = new Map<string, Folder>();
  private notes = new Map<string, Note>();
  private highlights = new Map<string, Highlight>();
  private settings = new Map<SettingKey, string>();

  async initialize(): Promise<void> {
    // No-op for in-memory DB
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
    return folder;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const folder = this.folders.get(id);
    if (!folder) return;
    this.folders.set(id, { ...folder, name, updatedAt: Date.now() });
  }

  async moveFolder(id: string, newParentId: string | null): Promise<void> {
    const folder = this.folders.get(id);
    if (!folder) return;
    this.folders.set(id, { ...folder, parentId: newParentId, updatedAt: Date.now() });
  }

  async deleteFolder(id: string): Promise<void> {
    // Recursively collect all subfolder ids
    const idsToDelete = await this.getSubfolderIds(id);
    idsToDelete.push(id);

    for (const folderId of idsToDelete) {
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
  ): Promise<{ folders: number; notes: number }> {
    const folders = Array.from(this.folders.values()).filter(
      (f) => f.parentId === id,
    ).length;
    const notes = Array.from(this.notes.values()).filter(
      (n) => n.folderId === id,
    ).length;
    return { folders, notes };
  }

  // ── Notes ────────────────────────────────────────────────

  async getNotes(folderId: string | null): Promise<Note[]> {
    return Array.from(this.notes.values())
      .filter((n) => n.folderId === folderId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getNote(id: string): Promise<Note | null> {
    return this.notes.get(id) ?? null;
  }

  async createNote(
    title: string,
    format: 'markdown' | 'html',
    folderId: string | null,
  ): Promise<Note> {
    const now = Date.now();
    const note: Note = {
      id: generateId(),
      folderId,
      title,
      format,
      content: '',
      createdAt: now,
      updatedAt: now,
    };
    this.notes.set(note.id, note);
    return note;
  }

  async updateNote(
    id: string,
    updates: Partial<Pick<Note, 'title' | 'content' | 'folderId'>>,
  ): Promise<void> {
    const note = this.notes.get(id);
    if (!note) return;
    this.notes.set(id, { ...note, ...updates, updatedAt: Date.now() });
  }

  async deleteNote(id: string): Promise<void> {
    // Delete all highlights for this note
    for (const [hId, h] of this.highlights) {
      if (h.noteId === id) {
        this.highlights.delete(hId);
      }
    }
    this.notes.delete(id);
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
    return highlight;
  }

  async updateHighlight(
    id: string,
    updates: Partial<Pick<Highlight, 'color' | 'comment'>>,
  ): Promise<void> {
    const highlight = this.highlights.get(id);
    if (!highlight) return;
    this.highlights.set(id, { ...highlight, ...updates });
  }

  async deleteHighlight(id: string): Promise<void> {
    this.highlights.delete(id);
  }

  // ── Settings ─────────────────────────────────────────────

  async getSetting(key: SettingKey): Promise<string | null> {
    return this.settings.get(key) ?? null;
  }

  async setSetting(key: SettingKey, value: string): Promise<void> {
    this.settings.set(key, value);
  }
}
