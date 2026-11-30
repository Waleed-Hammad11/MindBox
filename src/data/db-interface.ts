import { Folder, FolderFile, Note, Highlight, SettingKey } from './types';

export interface MindBoxDB {
  initialize(): Promise<void>;

  // Folders
  getFolders(parentId: string | null): Promise<Folder[]>;
  getFolder(id: string): Promise<Folder | null>;
  createFolder(name: string, parentId: string | null): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<void>;
  moveFolder(id: string, newParentId: string | null): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  getFolderPath(id: string): Promise<Folder[]>;
  getAllFolders(): Promise<Folder[]>;
  getSubfolderIds(id: string): Promise<string[]>;
  getFolderChildCounts(id: string): Promise<{ folders: number; notes: number; files: number }>;

  // Notes
  getNotes(folderId: string | null): Promise<Note[]>;
  getNoteSummaries(folderId: string | null): Promise<Note[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(title: string, format: 'markdown' | 'html', folderId: string | null, initialContent?: string): Promise<Note>;
  updateNote(id: string, updates: Partial<Pick<Note, 'title' | 'content' | 'folderId'>>): Promise<void>;
  deleteNote(id: string): Promise<void>;
  searchNotes(query: string): Promise<Note[]>;

  // Files (PDF, Images, Word, PowerPoint, Excel, etc.)
  getFiles(folderId: string | null): Promise<FolderFile[]>;
  getFile(id: string): Promise<FolderFile | null>;
  createFile(file: Omit<FolderFile, 'id' | 'createdAt' | 'updatedAt'>): Promise<FolderFile>;
  updateFile(id: string, updates: Partial<Pick<FolderFile, 'name' | 'folderId'>>): Promise<void>;
  deleteFile(id: string): Promise<void>;
  searchFiles(query: string): Promise<FolderFile[]>;

  // Highlights
  getHighlights(noteId: string): Promise<Highlight[]>;
  createHighlight(h: Omit<Highlight, 'id' | 'createdAt'>): Promise<Highlight>;
  updateHighlight(id: string, updates: Partial<Pick<Highlight, 'color' | 'comment'>>): Promise<void>;
  deleteHighlight(id: string): Promise<void>;

  // Settings
  getSetting(key: SettingKey): Promise<string | null>;
  setSetting(key: SettingKey, value: string): Promise<void>;
}
