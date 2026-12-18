export type BlockType =
  | 'heading'
  | 'instruction'
  | 'question'
  | 'diagram_placeholder'
  | 'table';

export interface SubQuestion {
  label: string;
  text: string;
  align?: BlockAlign;
  spaceBefore?: number;
}

export type BoundingBox = [number, number, number, number];

export type BlockAlign = 'left' | 'center' | 'right';

export type DiagramPosition = 'below' | 'right' | 'left';

export interface SheetBlock {
  id: string;
  type: BlockType;
  question_number: string;
  text: string;
  sub_questions: SubQuestion[];
  options: string[];
  diagram_note: string;
  bounding_box?: BoundingBox;
  diagram_position?: DiagramPosition;
  diagram_image_url?: string;
  bordered?: boolean;
  header?: string[];
  rows?: string[][];
  align?: BlockAlign;
  spaceBefore?: number;
}

export interface LowConfidenceItem {
  id: string;
  block_id: string;
  snippet: string;
  reason: string;
}

export interface PaperDocument {
  paper_title: string | null;
  titleAlign?: BlockAlign;
  titleSpaceBefore?: number;
  instructions: string[];
  instructionStyles?: Array<{ align?: BlockAlign; spaceBefore?: number }>;
  blocks: SheetBlock[];
  low_confidence_items: LowConfidenceItem[];
}

export type AppStatus = 'ready' | 'reconstructing' | 'review_needed' | 'error';
