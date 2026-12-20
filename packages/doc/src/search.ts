import { wrappedMatches } from './prose.js';
import { phrase, normalizePhrase } from './phrase.js';
import type { DocumentSearchResult, DocumentSearchMatch } from './contracts.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { validateLimit, type DocumentEvidence, locateText } from './evidence.js';
import { documentLines } from './document-text.js';
import { readTextDocument, supportsWrappedProse } from './read-document.js';

type SearchOptions = { context?: number; wholeWord?: boolean; joinLines?: boolean };
export type SearchRecord =
  | {
      type: 'start';
      filePath: string;
      keyword: string;
      wholeWord?: true;
      joinLines?: true;
      radius?: number;
    }
  | ({ type: 'match' } & DocumentSearchMatch)
  | ({ type: 'context' } & DocumentEvidence)
  | { type: 'summary'; matches: number; context: number };

export interface PreparedSearch {
  readonly header: Readonly<Extract<SearchRecord, { type: 'start' }>>;
  [Symbol.iterator](): Generator<SearchRecord, void, unknown>;
}

// Read and validate once. Each traversal shares the same text and wrapped
// spans, even if a caller changes the source file between passes.
export const prepareDocumentSearch = async (
  filePath: string,
  keyword: string,
  options: SearchOptions = {}
): Promise<PreparedSearch> => {
  const trimmedKeyword = keyword.trim();

  if (!trimmedKeyword) {
    throw new ZaoWuError({
      code: 'DOCUMENT_SEARCH_KEYWORD_REQUIRED',
      message: 'Search keyword is required.',
      why: '`zw doc search` needs a non-empty keyword.',
      fix: 'Run `zw doc search README.md install`.',
    });
  }

  const { context: radius, wholeWord, joinLines: join } = options;
  if (radius !== undefined) validateLimit('context', radius, 5);
  if (join && !supportsWrappedProse(filePath))
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot join lines for this format.',
      why: 'Structured records and document blocks can have unrelated adjacent lines.',
      fix: 'Remove --join-lines or choose Markdown, plain text or a text-layer PDF.',
    });
  const document = await readTextDocument(filePath);
  const lines = documentLines(document.content);
  const query = phrase(normalizePhrase(trimmedKeyword), wholeWord);
  const layout = join || radius || document.structure ? locateText(document, lines) : undefined;
  const wrapped = join && layout ? wrappedMatches(lines, query, layout, document.pages) : undefined;
  const header: PreparedSearch['header'] = Object.freeze({
    type: 'start' as const,
    filePath,
    keyword: trimmedKeyword,
    ...(wholeWord ? { wholeWord: true as const } : {}),
    ...(join ? { joinLines: true as const } : {}),
    ...(radius ? { radius } : {}),
  });
  return { header, [Symbol.iterator]: walk };

  function* walk(): Generator<SearchRecord, void, unknown> {
    const locationAt = layout?.locations();
    const where = (line: number) => {
      const { section, page } = locationAt?.(line) ?? {};
      return {
        ...(page ? { page } : {}),
        ...(section && section.length <= 256 ? { section } : {}),
      };
    };
    yield header;
    let matches = 0,
      context = 0,
      last = 0,
      through = 0;
    const spans = document.pages ?? [{ start: 1, end: lines.length, num: 0 }];
    for (const page of spans) {
      for (let line = page.start; line <= page.end; line++) {
        const index = line - 1;
        const text = lines[index];
        const single = query.find(wrapped?.normalized[index] ?? normalizePhrase(text)) !== -1;
        const endLine = wrapped?.spans.get(line);
        if (single || endLine) {
          // Only visit locations forwards. Extend overlapping context windows
          // here, but emit trailing context as we encounter the lines below.
          if (radius) {
            for (let n = Math.max(page.start, last + 1, line - radius); n < line; n++) {
              yield { type: 'context', line: n, text: lines[n - 1], ...where(n) };
              context++;
            }
            through = Math.max(through, Math.min(page.end, (endLine ?? line) + radius));
          }
          const location =
            join || document.structure ? where(line) : page.num ? { page: page.num } : {};
          if (single) {
            yield { type: 'match', line, text: text.trim(), ...location };
            matches++;
          }
          if (endLine) {
            yield {
              type: 'match',
              line,
              endLine,
              text: lines.slice(index, endLine).join('\n').trim(),
              ...location,
            };
            matches++;
          }
        }
        if (line <= through) {
          yield { type: 'context', line, text, ...where(line) };
          context++;
          last = line;
        }
      }
    }
    yield { type: 'summary', matches, context };
  }
};

export const searchRecords = async (
  filePath: string,
  keyword: string,
  options: SearchOptions = {}
): Promise<Generator<SearchRecord, void, unknown>> => {
  const records = await prepareDocumentSearch(filePath, keyword, options);
  return records[Symbol.iterator]();
};

export const searchDocument = async (
  filePath: string,
  keyword: string,
  options: SearchOptions = {}
): Promise<DocumentSearchResult> => {
  const matches: DocumentSearchMatch[] = [],
    context: DocumentEvidence[] = [];
  const records = await prepareDocumentSearch(filePath, keyword, options);
  const { wholeWord, joinLines, radius } = records.header;
  for (const item of records) {
    if (item.type !== 'match' && item.type !== 'context') continue;
    const { type, ...evidence } = item;
    if (type === 'match') matches.push(evidence);
    else context.push(evidence);
  }
  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    keyword: keyword.trim(),
    matches,
    ...(wholeWord ? { wholeWord: true as const } : {}),
    ...(joinLines ? { joinLines } : {}),
    ...(radius ? { context } : {}),
  };
};
