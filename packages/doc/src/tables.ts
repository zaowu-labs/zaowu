import { projectHeaders } from './table-headers.js';
import { tableSelection, validateContinuation } from './table-selection.js';
import { extname } from 'node:path';
import { ZaoWuError } from '@zaowu-labs/core';
import { readTextDocument } from './read-document.js';
import { TableCollector, type DocumentTables } from './table-grid.js';
import { collectMarkdownTables } from './markdown-tables.js';

export async function extractDocumentTables(
  filePath: string,
  table?: number | string,
  options: { borderless?: boolean; headerRows?: number } = {}
): Promise<DocumentTables> {
  const extension = extname(filePath).toLowerCase();
  const format = ['.md', '.markdown'].includes(extension)
    ? 'markdown'
    : extension === '.pdf'
      ? 'pdf'
      : extension === '.docx'
        ? 'docx'
        : ['.htm', '.html'].includes(extension)
          ? 'html'
          : undefined;
  if (!format)
    throw new ZaoWuError({
      code: 'DOCUMENT_FORMAT_UNSUPPORTED',
      message: 'This input has no supported table reader.',
      why: 'Table extraction uses Markdown, HTML, DOCX or ruled PDF tables with embedded text.',
      fix: 'Export a supported document. For a scanned page try zw doc scan --layout rows.',
    });
  if (options.borderless && format !== 'pdf')
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Alignment inference needs PDF text positions.',
      why: '--borderless is only supported for PDF documents.',
      fix: 'Use zw doc tables report.pdf --borderless or omit the flag for other formats.',
    });
  const selection = tableSelection(table, format === 'pdf');
  const collector = new TableCollector(options.borderless);
  const { content } = await readTextDocument(filePath, 'text', collector);
  if (format === 'markdown') collectMarkdownTables(content, collector);
  const tables = collector.tables;
  if (selection && selection.last > tables.length)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'The selected table does not exist.',
      why: 'Found ' + tables.length + ' tables in the document.',
      fix:
        format === 'pdf' && !tables.length && !options.borderless
          ? 'Check zw doc tables <file> --borderless for aligned text or try zw doc scan for a scanned page.'
          : 'Use zw doc tables with the same extraction options and select a listed number with --table.',
    });
  const selected = projectHeaders(
    selection ? tables.slice(selection.first - 1, selection.last) : tables,
    options.headerRows ?? 1,
    !!selection
  );
  if (selection) validateContinuation(selected);
  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    format,
    tableCount: tables.length,
    tables: selected,
  };
}
