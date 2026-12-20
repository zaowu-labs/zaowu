import { type SummaryOptions, summaryQuery, selectEvidence } from './evidence.js';
import type { DocumentSummary } from './contracts.js';
import { documentLines } from './document-text.js';
import { readTextDocument } from './read-document.js';
import path from 'node:path';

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

export const summarizeDocument = async (
  filePath: string,
  options: SummaryOptions = {}
): Promise<DocumentSummary> => {
  const { focus, wholeWord } = options;
  const query = summaryQuery(options);
  const document = await readTextDocument(filePath);
  const { content } = document;
  const lines = documentLines(content);
  const { headings, evidence } = selectEvidence(document, lines, query);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    method: 'extractive',
    title: headings.find((heading) => heading.level === 1)?.title ?? path.basename(filePath),
    lineCount: lines.length,
    wordCount: document.pages
      ? document.pages.reduce(
          (sum, { start, end }) => sum + countWords(lines.slice(start - 1, end).join('\n')),
          0
        )
      : countWords(content),
    summary: evidence.length
      ? evidence.map((e) => e.text).join(' ')
      : focus
        ? 'No matching summary text found.'
        : 'No summary text found.',
    ...(wholeWord ? { wholeWord: true as const } : {}),
    ...(focus ? { focus } : {}),
    ...(evidence.length || focus ? { evidence } : {}),
  };
};
