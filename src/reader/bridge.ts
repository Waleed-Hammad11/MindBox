import type { Direction, Highlight, HighlightColor, ThemeMode } from '../data/types';

export interface TocHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

export interface SelectionPayload {
  exact: string;
  prefix: string;
  suffix: string;
  rect: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
}

export interface HighlightWithRendered extends Highlight {
  renderedCommentHtml?: string;
}

export type AppToReaderMessage =
  | { type: 'SET_THEME'; mode: ThemeMode; cssVars: Record<string, string> }
  | { type: 'SET_FONT_SIZE'; percent: number }
  | { type: 'SET_DIRECTION'; direction: Direction }
  | { type: 'SET_HIGHLIGHTS'; highlights: HighlightWithRendered[] }
  | { type: 'SCROLL_TO_HEADING'; headingId: string }
  | { type: 'SCROLL_TO_HIGHLIGHT'; highlightId: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'RESTORE_SCROLL'; ratio: number };

export type ReaderToAppMessage =
  | { type: 'READY'; renderId?: string }
  | { type: 'TOC'; headings: TocHeading[]; renderId?: string }
  | { type: 'ACTIVE_HEADING'; headingId: string | null; renderId?: string }
  | { type: 'SCROLL_PROGRESS'; progress: number; scrollY?: number; renderId?: string }
  | { type: 'SELECTION'; payload: SelectionPayload; renderId?: string }
  | { type: 'SELECTION_CLEARED'; renderId?: string }
  | { type: 'HIGHLIGHT_TAPPED'; highlightId: string; color: HighlightColor; renderId?: string }
  | { type: 'COPY_CODE'; code: string; renderId?: string }
  | { type: 'LINK_TAPPED'; url: string; renderId?: string }
  | { type: 'TOGGLE_CHECKBOX'; taskIndex: number; checked: boolean; renderId?: string };
