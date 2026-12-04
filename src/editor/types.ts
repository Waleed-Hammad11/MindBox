export interface TextSelection {
  start: number;
  end: number;
}

export interface TransformResult {
  content: string;
  selection: TextSelection;
}

export type ToolbarAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'code'
  | 'quote'
  | 'bullet'
  | 'numbered'
  | 'checkbox'
  | 'link'
  | 'image';
