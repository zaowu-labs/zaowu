import type { DocumentOutlineItem, DocumentOutline } from './contracts.js';
import { scanMarkdown } from '@zaowu-labs/core';
import { readTextDocument } from './read-document.js';

const parseHeadings = (content: string): DocumentOutlineItem[] => scanMarkdown(content).headings;

export const outlineDocument = async (filePath: string): Promise<DocumentOutline> => {
  const { content, structure } = await readTextDocument(filePath);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    outline: structure?.headings ?? parseHeadings(content),
  };
};
