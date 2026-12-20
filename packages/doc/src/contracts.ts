import type { DocumentEvidence } from './evidence.js';

export interface DocumentSummary {
  method: 'extractive';
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  title: string;
  lineCount: number;
  wordCount: number;
  summary: string;
  evidence?: DocumentEvidence[];
  wholeWord?: true;
  focus?: string;
}

export interface DocumentExtract {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  headings: string[];
  links: string[];
  codeBlockCount: number;
  frontmatter: Record<string, string>;
}

export interface DocumentConversion {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  inputPath: string;
  outputPath?: string;
  format: 'markdown' | 'text';
  content: string;
  wroteFile: boolean;
}

export interface DocumentOutlineItem {
  level: number;
  title: string;
  line: number;
}

export interface DocumentOutline {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  outline: DocumentOutlineItem[];
}

export type DocumentSearchMatch = Omit<DocumentEvidence, 'partial'>;

export interface DocumentSearchResult {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  keyword: string;
  matches: DocumentSearchMatch[];
  wholeWord?: true;
  joinLines?: true;
  context?: DocumentEvidence[];
}
