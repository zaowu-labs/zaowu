import type { DocumentOutlineItem } from './contracts.js';

// Native parsers supply their own structure. Never reconstruct it by
// interpreting an exported Markdown representation as the source.
export interface DocumentStructure {
  headings: DocumentOutlineItem[];
  links: string[];
  proseLines: number[];
  codeBlockCount: number;
}
export interface DocumentText {
  content: string;
  mergeLines?: boolean;
  wrapFocus?: boolean;
  structure?: DocumentStructure;
  pages?: { start: number; end: number; num: number }[];
}

export function documentLines(content: string) {
  const lines = content.split(/\r\n|[\r\n]/);
  // A final terminator closes the current line. Retain real blank lines.
  if (lines.length > 1 && lines.at(-1) === '') lines.pop();
  return lines;
}
