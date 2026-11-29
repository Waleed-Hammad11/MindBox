export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface Note {
  id: string;
  folderId: string | null;
  title: string;
  format: 'markdown' | 'html';
  content: string;
  createdAt: number;
  updatedAt: number;
}

export type FileKind =
  | 'pdf'
  | 'image'
  | 'word'
  | 'powerpoint'
  | 'excel'
  | 'data'
  | 'other';

export interface FolderFile {
  id: string;
  folderId: string | null;
  name: string;
  fileKind: FileKind;
  extension: string;
  mimeType: string;
  localUri: string;
  sizeBytes: number;
  createdAt: number;
  updatedAt: number;
}

export interface Highlight {
  id: string;
  noteId: string;
  color: HighlightColor;
  comment: string | null;
  exact: string;
  prefix: string;
  suffix: string;
  createdAt: number;
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';
export type SettingKey = 'theme' | 'font_size' | 'direction';
export type ThemeMode =
  | 'dark'
  | 'light'
  | 'sepia'
  | 'nord'
  | 'dracula'
  | 'solarized';
export type Direction = 'auto' | 'rtl' | 'ltr';
