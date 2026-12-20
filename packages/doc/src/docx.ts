import { largeTable, type TableCollector } from './table-grid.js';
import JSZip from 'jszip';
import { readXml, children, child, word, invalidDocx, tooLarge } from './docx-xml.js';
import { collectWordTable, gridItems } from './docx-table.js';
import { wordStyles } from './docx-styles.js';
import type { DocumentStructure, DocumentText } from './document-text.js';

interface WordBlock {
  text: string;
  level?: number;
}

function wordText(blocks: WordBlock[], links: string[]): DocumentText {
  const structure: DocumentStructure = { headings: [], links, codeBlockCount: 0, proseLines: [] };
  const lines: string[] = [];
  for (const { text, level } of blocks) {
    // Match text export's outer trim before assigning positions.
    if (!lines.length && !text.trim()) continue;
    if (level)
      structure.headings.push({ level, title: text.replace(/\s+/gu, ' '), line: lines.length + 1 });
    for (const part of text.split(/\r\n|[\r\n]/)) {
      if (!level && part.trim()) structure.proseLines.push(lines.length + 1);
      lines.push(part);
    }
  }
  return { content: lines.join('\n').trim(), structure };
}

const safeLink = (target: string): string | undefined => {
  try {
    const url = new URL(target);
    if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) return undefined;
    if (url.username || url.password) return undefined;
    return url.toString().replaceAll('(', '%28').replaceAll(')', '%29');
  } catch {
    return undefined;
  }
};

export const extractDocx = async (
  { buffer, filePath }: { buffer: Buffer; filePath: string },
  format: 'markdown' | 'text',
  tables?: TableCollector
): Promise<DocumentText> => {
  const zip = await JSZip.loadAsync(buffer);
  if (Object.keys(zip.files).length > 2_000) throw tooLarge();
  const source = { zip, filePath };
  // Read only known parts. Never follow internal paths or external relationships.
  const document = await readXml(source, 'word/document.xml', true);
  const styles = await readXml(source, 'word/styles.xml');
  const numbering = await readXml(source, 'word/numbering.xml');
  const relationships = await readXml(source, 'word/_rels/document.xml.rels');
  const root = document!.documentElement;
  if (!word(root, 'document')) throw invalidDocx();
  const body = child(root, 'body');
  if (!body) throw invalidDocx();

  const links = new Map<string, string>();
  if (relationships) {
    for (const rel of children(relationships.documentElement)) {
      if (rel.localName !== 'Relationship' || rel.getAttribute('TargetMode') !== 'External')
        continue;
      if (!(rel.getAttribute('Type') ?? '').endsWith('/hyperlink')) continue;
      const target = safeLink(rel.getAttribute('Target') ?? '');
      if (target) links.set(rel.getAttribute('Id') ?? '', target);
    }
  }
  const style = wordStyles(styles, numbering);
  const targets: string[] = [];
  let linkedCharacters = 0;
  let remainingCells = 500000;
  const inline = (element: Element): string => {
    if (
      word(element, 'moveFrom') ||
      word(element, 'del') ||
      word(element, 'instrText') ||
      word(element, 'pPr')
    )
      return '';
    if (word(element, 't')) {
      const text = element.textContent ?? '';
      return format === 'markdown' ? text.replace(/[\\`*_[\]<>#]/g, '\\$&') : text;
    }
    if (word(element, 'noBreakHyphen')) return '\u2011';
    if (word(element, 'softHyphen')) return '\u00ad';
    if (word(element, 'tab')) return '\t';
    if (word(element, 'br') || word(element, 'cr')) return '\n';
    let text = children(element).map(inline).join('');
    if (word(element, 'hyperlink')) {
      const id =
        element.getAttribute('r:id') ||
        element.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'id'
        );
      const target = links.get(id ?? '');
      if (target && text) {
        linkedCharacters += target.length;
        if (linkedCharacters > 2000000) throw tooLarge();
        targets.push(target);
        if (format === 'markdown') text = `[${text}](${target})`;
      }
    }
    return text;
  };
  const paragraph = (element: Element): WordBlock => {
    const text = inline(element).trim();
    if (!text) return { text };
    const { level, prefix } = style(element);
    return { text: format === 'markdown' ? prefix + text : text, level };
  };
  const cellText = (cell: Element): string[] => blocks(cell).map((block) => block.text);
  const blocks = (element: Element): WordBlock[] =>
    children(element).flatMap((item): WordBlock[] => {
      if (word(item, 'p')) return [paragraph(item)];
      if (word(item, 'del') || word(item, 'moveFrom')) return [];
      if (word(item, 'tbl')) {
        if (tables) {
          collectWordTable(item, tables, cellText);
          return [];
        }
        const rows = gridItems(item, 'tr').map((row) =>
          gridItems(row, 'tc').map((cell) => cellText(cell).filter(Boolean).join(' '))
        );
        if (format === 'text') return rows.map((row) => ({ text: row.join('\t') }));
        const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
        // Pad only after checking the area of the complete rectangle.
        remainingCells -= width * rows.length;
        if (width > 1024 || remainingCells < 0) largeTable();
        const lines = rows.map(
          (row) =>
            `| ${Array.from({ length: width }, (_, i) => (row[i] ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`
        );
        if (lines.length) lines.splice(1, 0, `| ${Array(width).fill('---').join(' | ')} |`);
        return lines.map((text) => ({ text }));
      }
      // Structured document tags and inserted content may wrap normal blocks.
      return blocks(item);
    });
  const bodyBlocks = blocks(body);
  return format === 'markdown'
    ? {
        content: bodyBlocks
          .map((block) => block.text)
          .join('\n')
          .trim(),
      }
    : wordText(bodyBlocks, targets);
};
