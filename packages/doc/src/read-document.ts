import type { TableCollector } from './table-grid.js';
import path from 'node:path';
import { ZaoWuError, readBoundedFile, decodeTextBytes, stripUtf8Bom } from '@zaowu-labs/core';
import type { DocumentText } from './document-text.js';
import { readHtml } from './html.js';
import { extractPdf } from './pdf.js';

const SUPPORTED_TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.yml',
  '.yaml',
  '.pdf',
  '.docx',
  '.html',
  '.htm',
]);

const assertSupportedDocument = (filePath: string): void => {
  const extension = path.extname(filePath).toLowerCase();

  if (!SUPPORTED_TEXT_EXTENSIONS.has(extension)) {
    throw new ZaoWuError({
      code: 'DOCUMENT_FORMAT_UNSUPPORTED',
      message: 'Document format is not supported yet.',
      why: `ZaoWu can read text, Markdown-like, PDF, DOCX, and HTML files. It cannot parse \`${extension || 'unknown'}\` files yet.`,
      fix: 'Use `.txt`, `.md`, `.pdf`, `.docx`, `.html`, or `.htm`, or add a parser inside `packages/doc` before using this format.',
    });
  }
};

export const supportsWrappedProse = (filePath: string) =>
  ['.md', '.markdown', '.txt', '.pdf'].includes(path.extname(filePath).toLowerCase());

export const readTextDocument = async (
  filePath: string,
  format?: 'markdown' | 'text',
  tables?: TableCollector
): Promise<DocumentText> => {
  assertSupportedDocument(filePath);
  const extension = path.extname(filePath).toLowerCase();

  const buffer = await readBoundedFile(filePath, 20 * 1024 * 1024, {
    failed: {
      code: 'DOCUMENT_READ_FAILED',
      message: 'Could not read document.',
      why: `ZaoWu could not read \`${filePath}\` as a regular file.`,
      fix: 'Check the path and file permissions, then run the command again.',
    },
    tooLarge: {
      code: 'DOCUMENT_INPUT_TOO_LARGE',
      message: 'Document is too large to extract safely.',
      why: 'Document inputs are limited to 20 MiB.',
      fix: 'Split the document or export a smaller text-only copy.',
    },
  });
  try {
    let content: string;
    let structure: DocumentText['structure'];
    let pages: DocumentText['pages'];
    if (extension === '.pdf' && tables) {
      const { extractPdfTables } = await import('./pdf-tables.js');
      await extractPdfTables(buffer, tables);
      return { content: '' };
    }
    if (extension === '.pdf') ({ content, pages } = await extractPdf(buffer));
    else if (extension === '.docx') {
      const { extractDocx } = await import('./docx.js');
      ({ content, structure } = await extractDocx({ buffer, filePath }, format ?? 'text', tables));
    } else {
      const text = decodeTextBytes(
        buffer,
        {
          code: 'DOCUMENT_READ_FAILED',
          message: 'Could not decode document text.',
          why: 'The input contains invalid text encoding or NUL characters.',
          fix: 'Re-export the document as UTF-8, or as UTF-16 with a byte-order mark.',
        },
        { preserveBom: true }
      );
      if (extension === '.html' || extension === '.htm') {
        const html = readHtml(text, format ?? 'text', tables);
        structure = html;
        content = html.content;
      } else content = text;
    }
    if (content.length > 2_000_000) {
      throw new ZaoWuError({
        code: 'DOCUMENT_INPUT_TOO_LARGE',
        message: 'Extracted document text is too large.',
        why: 'Extracted text exceeds two million characters.',
        fix: 'Split the document into smaller parts.',
      });
    }
    if (extension === '.pdf' && !content) {
      throw new ZaoWuError({
        code: 'DOCUMENT_TEXT_UNAVAILABLE',
        message: 'PDF has no extractable text.',
        why: 'The PDF may contain scanned images. Text extraction needs a searchable layer.',
        fix: 'On macOS preview local OCR with `zw doc scan report.pdf`, or export a searchable PDF.',
      });
    }
    return {
      content: stripUtf8Bom(content),
      structure,
      pages,
      wrapFocus: supportsWrappedProse(filePath),
      mergeLines: extension === '.md' || extension === '.markdown',
    };
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;
    throw new ZaoWuError({
      code: 'DOCUMENT_READ_FAILED',
      message: 'Could not read document.',
      why: `ZaoWu could not extract text from \`${filePath}\`. The file may be corrupt, encrypted, or contain unsupported document structures.`,
      fix: 'Open the file in its original editor, remove password protection if appropriate, and re-export it as PDF, DOCX, or plain text.',
    });
  }
};
