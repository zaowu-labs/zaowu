import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createOperationPlan,
  assertOperationPlanFingerprint,
  ZaoWuError,
  readBoundedFile,
} from '@zaowu-labs/core';
import { selectEvidence, summaryQuery } from './evidence.js';
import { orderPage, type ReadingOrder, type RecognitionBox, type ScanPage } from './layout.js';

export interface ScanOptions {
  layout?: ReadingOrder;
  pages?: string;
  focus?: string;
  yes?: boolean;
  expectedFingerprint?: string;
  signal?: AbortSignal;
}
interface RecognizedPages {
  total: number;
  pages: { page: number; boxes: RecognitionBox[] }[];
}
const problem = (
  why: string,
  fix: string,
  code:
    | 'DOCUMENT_READ_FAILED'
    | 'OPTION_VALUE_INVALID'
    | 'DOCUMENT_INPUT_TOO_LARGE'
    | 'DOCUMENT_TEXT_UNAVAILABLE'
    | 'DOCUMENT_FORMAT_UNSUPPORTED' = 'DOCUMENT_READ_FAILED'
) =>
  new ZaoWuError({
    code,
    message: 'Could not scan the document.',
    why,
    fix,
  });
const rangeError = () =>
  problem(
    'Choose 1 to 12 existing pages in ascending order.',
    'Use --pages 2 or --pages 1-4. For an image use page 1.',
    'OPTION_VALUE_INVALID'
  );
function pageRange(requested: string | undefined, image: boolean) {
  if (requested === undefined) return [1, 0] as const;
  const parts = /^([1-9]\d{0,5})(?:-([1-9]\d{0,5}))?$/.exec(requested);
  if (!parts) throw rangeError();
  const first = Number(parts[1]),
    last = Number(parts[2] ?? parts[1]);
  if (first > last || last - first >= 12 || (image && last !== 1)) throw rangeError();
  return [first, last] as const;
}

const helper = fileURLToPath(new URL('../native/scan.swift', import.meta.url));
const engineError = () =>
  problem(
    'The local Vision recognizer is unavailable.',
    'Use macOS with Swift and Apple Vision. On other systems export searchable text and run zw doc summary.'
  );
function recognize(data: Buffer, pdf: boolean, start: number, end: number, signal?: AbortSignal) {
  if (process.platform !== 'darwin') throw engineError();
  return new Promise<RecognizedPages>((resolve, reject) => {
    const task = execFile(
      '/usr/bin/swift',
      [helper, pdf ? 'pdf' : 'image', String(start), String(end)],
      {
        cwd: '/',
        timeout: 90000,
        maxBuffer: 10 * 1024 * 1024,
        encoding: 'utf8',
        signal,
        env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', TMPDIR: process.env.TMPDIR },
      },
      (err, out) => {
        if (err) {
          if (err.code === 4) return reject(rangeError());
          if (err.code === 3)
            return reject(
              problem(
                'The input is damaged, locked or has no readable pixels.',
                'Export an unlocked PDF, PNG or JPEG and try again.'
              )
            );
          if (err.code === 6 || err.killed || err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
            return reject(
              problem(
                'The recognition request exceeded a time or size limit.',
                'Try one page with --pages 1 or reduce image resolution.',
                'DOCUMENT_INPUT_TOO_LARGE'
              )
            );
          return reject(engineError());
        }
        try {
          resolve(JSON.parse(out));
        } catch {
          reject(engineError());
        }
      }
    );
    task.stdin?.on('error', () => {
      /* The child can exit before all input was consumed. */
    });
    task.stdin?.end(data);
  });
}

export async function scanDocument(filePath: string, options: ScanOptions = {}) {
  const extension = extname(filePath).toLowerCase();
  if (!['.pdf', '.jpg', '.jpeg', '.png'].includes(extension))
    throw problem(
      'Scanning supports PDF, PNG and JPEG.',
      'Use zw doc summary for a text document.',
      'DOCUMENT_FORMAT_UNSUPPORTED'
    );
  const pdf = extension === '.pdf';
  const [start, end] = pageRange(options.pages, !pdf);
  const layout = options.layout ?? 'auto';
  if (!['auto', 'columns', 'rows'].includes(layout))
    throw problem(
      'Unknown reading order.',
      'Use --layout auto, rows or columns.',
      'OPTION_VALUE_INVALID'
    );
  const query = summaryQuery({ focus: options.focus });
  const data = await readBoundedFile(filePath, 20 * 1024 * 1024, {
    failed: {
      code: 'DOCUMENT_READ_FAILED',
      message: 'Could not read scan input.',
      why: 'Expected an accessible regular file.',
      fix: 'Check the image or PDF path.',
    },
    tooLarge: {
      code: 'DOCUMENT_INPUT_TOO_LARGE',
      message: 'Scan input is too large.',
      why: 'The file exceeds 20 MiB.',
      fix: 'Split the document or reduce its resolution.',
    },
  });
  const operationPlan = createOperationPlan({
    risk: 'low',
    confirmationRequired: !options.yes,
    subjects: [
      'ocr:vision-v1',
      'sha256:' + createHash('sha256').update(data).digest('hex'),
      'layout:' + layout,
      'pages:' + (end ? start + '-' + end : 'all'),
      'focus:' + (options.focus ?? ''),
    ],
    reads: [filePath],
    executes: ['/usr/bin/swift (bundled Vision OCR helper)'],
    notes: [
      'Local macOS recognition only. No document upload or output file. Swift may populate its compiler cache.',
    ],
  });
  assertOperationPlanFingerprint(
    options.expectedFingerprint,
    operationPlan,
    !!options.yes,
    ZaoWuError
  );
  const base = {
    schemaVersion: 1 as const,
    filePath,
    engine: 'apple-vision' as const,
    layout,
    requestedPages: options.pages ?? 'all',
    operationPlan,
    ...(options.focus ? { focus: options.focus } : {}),
  };
  if (!options.yes) return { ...base, status: 'preview' as const };
  const result = await recognize(data, pdf, start, end, options.signal);
  const pages: ScanPage[] = [];
  const spans: { num: number; start: number; end: number }[] = [];
  const lines: string[] = [];
  let size = 0;
  for (const { page, boxes } of result.pages) {
    const ordered = orderPage(
      boxes.filter((b) => b.text.trim()),
      layout
    );
    const first = lines.length + 1;
    const items = ordered.lines.map((b) => {
      const text = b.text.replace(/[\r\n]+/g, ' ').trim();
      size += text.length + 1;
      return { ...b, text, line: lines.push(text) };
    });
    pages.push({ page, order: ordered.order, lines: items });
    spans.push({ start: first, end: lines.length, num: page });
  }
  if (!lines.length)
    throw problem(
      'No readable text was recognized.',
      'Check the page range, orientation and image quality.',
      'DOCUMENT_TEXT_UNAVAILABLE'
    );
  if (size > 2_000_000)
    throw problem(
      'The scan exceeded two million characters.',
      'Scan fewer pages.',
      'DOCUMENT_INPUT_TOO_LARGE'
    );
  const { evidence } = selectEvidence({ content: lines.join('\n'), pages: spans }, lines, query);
  return {
    ...base,
    status: 'ok' as const,
    totalPages: result.total,
    pages,
    evidence,
    emptyPages: pages.filter((p) => !p.lines.length).map((p) => p.page),
  };
}
