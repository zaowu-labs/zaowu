import { passages, containsFocus } from './prose.js';
import { normalizePhrase, phrase, type Phrase } from './phrase.js';
import { scanMarkdown, ZaoWuError } from '@zaowu-labs/core';
import type { DocumentText } from './document-text.js';

export interface DocumentEvidence {
  line: number;
  text: string;
  section?: string;
  page?: number;
  partial?: boolean;
  endLine?: number;
}
export interface SummaryOptions {
  wholeWord?: boolean;
  focus?: string;
  points?: number;
}
export function validateLimit(name: string, value: number, max: number) {
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid document limit.',
      why: '--' + name + ' must be a whole number between 1 and ' + max + '.',
      fix: 'For example, use --' + name + ' 2.',
    });
}

// Position metadata comes from the parser, never from searching for a quote
// again. The same sentence can also appear in a code example or a page header.
export function locateText(document: DocumentText, lines: string[]) {
  const { structure, pages, content } = document;
  let proseLines: number[] = [];
  const headings =
    structure?.headings ??
    (pages
      ? []
      : scanMarkdown(content, (i, text) => {
          if (text !== null) proseLines.push(i + 1);
        }).headings);
  if (structure) proseLines = structure.proseLines;
  if (pages)
    for (const page of pages)
      for (let n = page.start; n <= page.end; n++) if (lines[n - 1]?.trim()) proseLines.push(n);
  // A report may replay the same snapshot to render its matches and context
  // separately. Give each pass its own forward-only cursor.
  const locations = () => {
    let heading = -1;
    let page = 0;
    return (line: number) => {
      while (heading + 1 < headings.length && headings[heading + 1].line <= line) heading++;
      while (pages && page < pages.length && pages[page].end < line) page++;
      const section = headings[heading];
      const sheet = pages?.[page];
      return {
        ...(section ? { section: section.title } : {}),
        ...(sheet && sheet.start <= line ? { page: sheet.num } : {}),
      };
    };
  };
  return { proseLines, headings, locations, literal: !!(structure || pages) };
}

const decisions =
  /\b(?:decisions?|decided|conclusions?|approved|rejected|recommendations?|root cause|findings?|key results?)\b|结论|决定|决议|建议|原因|结果|摘要|结语|总结/iu;
const followUp =
  /\b(?:risks?|blockers?|actions?(?=\s*(?:[:：]|items?\b|required\b))|deadline|due|must|next steps?|impact|mitigation)\b|风险|行动|待办|下一步|截止|须|需在|影响|措施/iu;
const boilerplate =
  /^(?:page \d+|confidential\b|copyright\b|all rights reserved|目录|第\s*\d+\s*页|内部资料|!\[|<!--|https?:\/\/)|^\|?[\s:|-]+\|$/iu;

interface Candidate extends DocumentEvidence {
  score: number;
  key: string;
  order: number;
}
function rank(text: string, section: string | undefined, first: boolean) {
  let score = first ? 6 : 0;
  text = text.slice(0, 1024).replace(/\]\([^)]+\)/g, ']');
  if (/^[\p{Ll}]/u.test(text)) score -= 2;
  if (text.length < 12) score--;
  // Avoid elevating CLI syntax and validation examples over the overview.
  if (/`--[a-z-]+/iu.test(text)) score -= 5;
  if (decisions.test(text)) score += 7;
  if (followUp.test(text)) score += 6;
  if (
    /^(?:conclusion|decision|recommendation|risk|next steps?|action|root cause|结论|建议|决定|决议|风险|行动项|下一步|原因)\s*[:：]/iu.test(
      text
    )
  )
    score += 3;
  if (section && (decisions.test(section.slice(0, 300)) || followUp.test(section.slice(0, 300))))
    score += 3;
  if (
    /\d+(?:[.,]\d+)?(?:%|％|万|亿|年|月|天|个|件|元)|\d{4}-\d\d-\d\d|\b\d+(?:[.,]\d+)?\s+(?:orders|days|weeks|hours|months|units|users)\b/iu.test(
      text
    )
  )
    score += 3;
  if (/[。！？.!?][*_"”’]*$/u.test(text)) score++;
  if (/^(?:[-*] |\d+\. )/u.test(text)) score--;
  if (boilerplate.test(text)) score -= 10;
  if (text.startsWith('|') && text.endsWith('|')) score -= 2;
  return score;
}

// Normalization changes string lengths, so an index in normalized text
// cannot safely be used as a source offset. Search overlapping source
// windows when a direct slice would miss the requested phrase.
function excerpt(source: string, wrapped: boolean, focus?: Phrase): string | undefined {
  if (source.length <= 500)
    return !focus || containsFocus(source, focus, wrapped) ? source : undefined;
  const size = Math.max(500, (focus?.needle.length ?? 0) * 2 + 150);
  const slice = (index: number) => {
    let start = Math.max(0, index);
    if (start > 0 && /[\uDC00-\uDFFF]/u.test(source[start])) start--;
    const text = source.slice(start, start + size).replace(/[\uD800-\uDBFF]$/u, '');
    // A cut through a word is not a boundary. Overlapping windows give
    // matches touching a cut another chance with both neighbors present.
    if (
      focus &&
      !containsFocus(text, focus, wrapped, {
        left: start > 0 && !/^\s/u.test(text),
        right: start + text.length < source.length && !/\s$/u.test(text),
      })
    )
      return undefined;
    return text;
  };
  if (!focus) {
    const hint =
      /(?:decision|risk|action|conclusion|root cause|结论|决定|风险|行动项)[:：]/iu.exec(source) ??
      decisions.exec(source) ??
      followUp.exec(source);
    return slice((hint?.index ?? 0) - 150);
  }
  const direct = slice(source.toLowerCase().indexOf(focus.needle) - 150);
  if (direct) return direct;
  for (let i = 0; i < source.length; i += Math.floor(size / 2)) {
    const window = slice(i);
    if (window) return window;
  }
  return undefined;
}

export function summaryQuery(options: SummaryOptions) {
  const limit = options.points ?? 3;
  validateLimit('points', limit, 10);
  const focus =
    options.focus === undefined
      ? undefined
      : phrase(normalizePhrase(options.focus), options.wholeWord);
  if (focus?.needle === '' || (options.wholeWord && !focus))
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Focus phrase is empty.',
      why: 'A summary focus must contain text.',
      fix: options.wholeWord
        ? 'Add --focus budget or omit --whole-word.'
        : 'Try --focus budget or omit --focus.',
    });
  return { limit, focus };
}
export function selectEvidence(
  document: DocumentText,
  lines: string[],
  { limit, focus }: ReturnType<typeof summaryQuery>
) {
  const layout = locateText(document, lines);
  const { headings } = layout;
  const location = layout.locations();
  const title = headings.find((h) => h.level === 1)?.title.slice(0, 200);
  const topic = title?.match(/[\p{L}\p{N}]{3,}/u)?.[0].toLowerCase();
  const candidates: Candidate[] = [];
  let order = 0;
  for (const { line, source, endLine, wrapped } of passages(
    lines,
    layout,
    document.mergeLines === true,
    document.pages,
    document.wrapFocus ? focus : undefined
  )) {
    const where = location(line);
    // Keep short paragraphs intact, including qualifiers following a decision.
    // Split long paragraphs at sentence boundaries, not decimal points.
    const parts =
      focus || source.length <= 300 || endLine !== line
        ? [source]
        : source.split(/(?<=[。！？])|(?<=[.!?])\s+/u);
    for (const part of parts) {
      const original = part.trim();
      if (!original) continue;
      const text = excerpt(original, wrapped, focus);
      if (!text) continue;
      const key = normalizePhrase(text);
      const intro = topic && order < 6 && key.includes(topic);
      const score = rank(text, where.section, order === 0) + (intro ? 5 : 0);
      order++;
      if (candidates.length === limit * 4 && score <= candidates.at(-1)!.score) continue;
      if (candidates.some((c) => c.key === key)) continue;
      const partial = text !== original;
      candidates.push({
        line,
        text,
        ...(endLine !== line ? { endLine } : {}),
        ...where,
        ...(partial ? { partial } : {}),
        score,
        key,
        order,
      });
      candidates.sort((a, b) => b.score - a.score || a.order - b.order);
      if (candidates.length > limit * 4) candidates.pop();
    }
  }
  const chosen: Candidate[] = [];
  const seen = new Set<string | number>();
  while (chosen.length < limit && candidates.length) {
    const priority = (c: Candidate) => c.score - (seen.has(c.section ?? c.page ?? '') ? 3 : 0);
    candidates.sort((a, b) => priority(b) - priority(a) || a.order - b.order);
    const next = candidates.shift()!;
    seen.add(next.section ?? next.page ?? '');
    chosen.push(next);
  }
  const evidence: DocumentEvidence[] = chosen
    .sort((a, b) => a.order - b.order)
    .map(({ score: _score, key: _key, order: _order, ...item }) => item);
  return { headings, evidence };
}
