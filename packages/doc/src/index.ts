import path from 'node:path';
import { extractDocx } from './docx.js';
import { scanDocumentMarkdown } from './markdown-links.js';
import { readHtml } from './html.js';
import { extractPdf } from './pdf.js';
import {
  assertSafeOutputPath,
  createCapabilityLedger,
  decodeTextBytes,
  stripUtf8Bom,
  readBoundedFile,
  scanMarkdown,
  writeTextFileExclusive,
  ZaoWuError,
  type DomainDefinition,
} from '@zaowu-labs/core';

export interface DocumentSummary {
  method: 'extractive';
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  title: string;
  lineCount: number;
  wordCount: number;
  summary: string;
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

export interface DocumentSearchMatch {
  line: number;
  text: string;
}

export interface DocumentSearchResult {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  keyword: string;
  matches: DocumentSearchMatch[];
}

export const DOC_DOMAIN: DomainDefinition = {
  name: 'doc',
  summary: 'Document workflows for summary, extraction, and conversion',
  capabilities: createCapabilityLedger({
    readsFiles: true,
    writesFiles: true,
  }),
  commands: [
    {
      name: 'summary',
      summary: 'Summarize a document',
      status: 'available',
    },
    {
      name: 'extract',
      summary: 'Extract structured content from a document',
      status: 'available',
    },
    {
      name: 'convert',
      summary: 'Convert a document with explicit output control',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'outline',
      summary: 'Create an outline from document headings',
      status: 'available',
    },
    {
      name: 'search',
      summary: 'Search a supported document for a keyword',
      status: 'available',
    },
  ],
};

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

const readTextDocument = async (
  filePath: string,
  format?: 'markdown' | 'text'
): Promise<{ content: string; html?: ReturnType<typeof readHtml> }> => {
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
    let html: ReturnType<typeof readHtml> | undefined;
    if (extension === '.pdf') content = await extractPdf(buffer);
    else if (extension === '.docx') content = await extractDocx(buffer, format ?? 'markdown');
    else {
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
        html = readHtml(text, format);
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
    if (extension === '.pdf' && !content.replace(/-- \d+ of \d+ --/g, '').trim()) {
      throw new ZaoWuError({
        code: 'DOCUMENT_TEXT_UNAVAILABLE',
        message: 'PDF has no extractable text.',
        why: 'The PDF may contain scanned images rather than a text layer. ZaoWu does not perform OCR.',
        fix: 'Run OCR in your PDF editor and export a searchable PDF or text file, then try again.',
      });
    }
    return { content: stripUtf8Bom(content), html };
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

const assertSafeDocumentOutputPath = (inputPath: string, outputPath: string): Promise<void> =>
  assertSafeOutputPath(inputPath, outputPath, {
    inputConflict: {
      code: 'DOCUMENT_OUTPUT_CONFLICT',
      message: 'Document output path conflicts with input path.',
      why: '`zw doc convert` refuses to overwrite the input document.',
      fix: 'Choose a different `--output` path.',
    },
    alreadyExists: {
      code: 'DOCUMENT_OUTPUT_CONFLICT',
      message: 'Document output file already exists.',
      why: `ZaoWu will not silently overwrite \`${outputPath}\`.`,
      fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
    },
  });

const countWords = (content: string): number => {
  let count = 0;
  let segmenter: Intl.Segmenter | undefined;
  for (const [run] of content.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*/gu)) {
    if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(run)) {
      count++;
      continue;
    }
    segmenter ??= new Intl.Segmenter('zh', { granularity: 'word' });
    // Node 20 copies segment input when iterating. Bound each slice and carry
    // its last word into the next slice so ordinary words survive boundaries.
    let start = 0;
    while (start < run.length) {
      let end = Math.min(start + 4096, run.length);
      if (end < run.length && /[\uD800-\uDBFF]/u.test(run[end - 1])) end--;
      let next = end;
      for (const part of segmenter.segment(run.slice(start, end))) {
        if (
          end < run.length &&
          part.index > 0 &&
          start + part.index + part.segment.length === end
        ) {
          next = start + part.index;
          break;
        }
        if (part.isWordLike) count++;
      }
      start = next;
    }
  }
  return count;
};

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

const parseHeadings = (content: string): DocumentOutlineItem[] => scanMarkdown(content).headings;

export const summarizeDocument = async (filePath: string): Promise<DocumentSummary> => {
  const { content, html } = await readTextDocument(filePath);
  const lines = content.split(/\r\n|[\r\n]/);
  const scan = html ?? scanMarkdown(content);
  const summaryLines = scan.prose.slice(0, 3);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    method: 'extractive',
    title: scan.headings.find((heading) => heading.level === 1)?.title ?? path.basename(filePath),
    lineCount: lines.length,
    wordCount: countWords(content),
    summary: summaryLines.length > 0 ? summaryLines.join(' ') : 'No summary text found.',
  };
};

export const extractDocument = async (filePath: string): Promise<DocumentExtract> => {
  const { content, html } = await readTextDocument(filePath);
  const { scan, links } = html ? { scan: html, links: html.links } : scanDocumentMarkdown(content);
  const headings = scan.headings.map((heading) => heading.title);
  const codeBlockCount = scan.codeBlockCount;

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    headings,
    links,
    codeBlockCount,
    frontmatter: html ? {} : getFrontmatter(content),
  };
};

export const outlineDocument = async (filePath: string): Promise<DocumentOutline> => {
  const { content, html } = await readTextDocument(filePath);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    outline: html?.headings ?? parseHeadings(content),
  };
};

export const searchDocument = async (
  filePath: string,
  keyword: string
): Promise<DocumentSearchResult> => {
  const trimmedKeyword = keyword.trim();

  if (!trimmedKeyword) {
    throw new ZaoWuError({
      code: 'DOCUMENT_SEARCH_KEYWORD_REQUIRED',
      message: 'Search keyword is required.',
      why: '`zw doc search` needs a non-empty keyword.',
      fix: 'Run `zw doc search README.md install`.',
    });
  }

  const { content } = await readTextDocument(filePath);
  const lowerKeyword = trimmedKeyword.toLowerCase();
  const matches = content
    .split(/\r\n|[\r\n]/)
    .map((line, index) => ({
      line: index + 1,
      text: line.trim(),
    }))
    .filter((match) => match.text.toLowerCase().includes(lowerKeyword));

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    keyword: trimmedKeyword,
    matches,
  };
};

export const convertDocument = async (
  inputPath: string,
  options: {
    outputPath?: string;
    format?: 'markdown' | 'text';
    yes?: boolean;
    expectedContent?: string;
  } = {}
): Promise<DocumentConversion> => {
  const format =
    options.format ??
    (path.extname(options.outputPath ?? '').toLowerCase() === '.txt' ? 'text' : 'markdown');
  const { content } = await readTextDocument(inputPath, format);
  const converted =
    format === 'text' && ['.md', '.markdown'].includes(path.extname(inputPath).toLowerCase())
      ? scanDocumentMarkdown(content).text
      : content;

  if (options.outputPath && options.yes) {
    if (options.expectedContent !== undefined && converted !== options.expectedContent)
      throw new ZaoWuError({
        code: 'OPERATION_PLAN_MISMATCH',
        message: 'Document content changed after plan verification.',
        why: 'The converted output no longer matches the content authorized by the operation plan. No file was written.',
        fix: 'Run the preview again and confirm its new fingerprint.',
      });
    await assertSafeDocumentOutputPath(inputPath, options.outputPath);
    await writeTextFileExclusive(options.outputPath, converted, {
      exists: {
        code: 'DOCUMENT_OUTPUT_CONFLICT',
        message: 'Document output file already exists.',
        why: `ZaoWu will not silently overwrite \`${options.outputPath}\`.`,
        fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
      },
      failed: {
        code: 'DOCUMENT_WRITE_FAILED',
        message: 'Could not write converted document.',
        why: `ZaoWu tried to write \`${options.outputPath}\`, but the file system rejected the write.`,
        fix: 'Check the output directory and permissions, then run the command again.',
      },
    });
  }

  return {
    schemaVersion: 1,
    status: options.outputPath && !options.yes ? 'preview' : 'ok',
    inputPath,
    outputPath: options.outputPath,
    format,
    content: converted,
    wroteFile: Boolean(options.outputPath && options.yes),
  };
};
