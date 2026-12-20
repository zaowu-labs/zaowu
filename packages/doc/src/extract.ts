import type { DocumentExtract } from './contracts.js';
import { readTextDocument } from './read-document.js';
import { scanDocumentMarkdown } from './markdown-links.js';

const getFrontmatter = (content: string): Record<string, string> => {
  const lines = content.split(/\r\n|[\r\n]/);

  if (lines[0] !== '---') {
    return {};
  }

  const endIndex = lines.slice(1).findIndex((line) => line === '---');

  if (endIndex < 0) {
    return {};
  }

  const frontmatter: Record<string, string> = {};

  for (const line of lines.slice(1, endIndex + 1)) {
    const match = /^([A-Za-z0-9_-]+):\s*(.+)$/.exec(line);

    if (match) {
      frontmatter[match[1]] = match[2].trim();
    }
  }

  return frontmatter;
};

export const extractDocument = async (filePath: string): Promise<DocumentExtract> => {
  const { content, structure } = await readTextDocument(filePath);
  const { scan, links } = structure
    ? { scan: structure, links: structure.links }
    : scanDocumentMarkdown(content);
  const headings = scan.headings.map((heading) => heading.title);
  const codeBlockCount = scan.codeBlockCount;

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    headings,
    links,
    codeBlockCount,
    frontmatter: structure ? {} : getFrontmatter(content),
  };
};
