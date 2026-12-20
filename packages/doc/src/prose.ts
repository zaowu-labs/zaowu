import { ZaoWuError } from '@zaowu-labs/core';
import { normalizePhrase, type Phrase, type Clip } from './phrase.js';

const decoration = /^(?:\[?!\[|<!--|<\/?[a-z][^>]*>$|(?:\[[^\]]+\]\([^)]+\)\s*(?:[·|]\s*)?)+$)/iu;
const blockStart = /^(?:[-*+]\s|[>|#<]|\d+[.)]\s|\[|!\[)/u;
const complete = /[。！？.!?:：][*_"”’)]*$/u;

const hardBreak = (text: string) => text.endsWith('  ') || text.endsWith('\\');

// A soft wrap in Markdown belongs to the same paragraph. Keep the original
// line breaks in the excerpt so a citation can be checked byte for byte.
function* paragraphs(
  lines: string[],
  prose: number[],
  headingLines: Set<number>,
  merge: boolean,
  literal = false
) {
  for (let i = 0; i < prose.length; i++) {
    const line = prose[i];
    if (headingLines.has(line)) continue;
    let source = lines[line - 1].trimStart();
    if (!literal && source.length <= 2048 && decoration.test(source.trimEnd())) continue;
    if (merge && !blockStart.test(source)) {
      while (
        i + 1 < prose.length &&
        prose[i + 1] === prose[i] + 1 &&
        !headingLines.has(prose[i + 1]) &&
        !complete.test(source.trimEnd()) &&
        !hardBreak(source) &&
        !blockStart.test(lines[prose[i]].trimStart()) &&
        source.length + lines[prose[i]].length < 500
      ) {
        source += '\n' + lines[prose[i]];
        i++;
      }
    }
    yield { line, source: source.trimEnd(), endLine: prose[i] };
  }
}

const eastAsian = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}]';
const endsCjk = new RegExp(eastAsian + '$', 'u');
const beginsCjk = new RegExp('^' + eastAsian, 'u');

const adjacentCjk = new RegExp(eastAsian + eastAsian, 'u');
const compactBoundary = (left: string, right: string) =>
  endsCjk.test(left) && beginsCjk.test(right);

// Track positions by normalized line starts. NFKC and case conversion can
// change character counts, so offsets never index into the source text.
function findSpans(
  first: number,
  words: string[],
  query: Phrase,
  spans: Map<number, number>,
  compact: boolean
) {
  const { needle, find } = query;
  const starts: number[] = [];
  const parts: string[] = [];
  let length = 0;
  for (let i = 0; i < words.length; i++) {
    if (i && !(compact && compactBoundary(words[i - 1], words[i]))) {
      parts.push(' ');
      length++;
    }
    starts.push(length);
    parts.push(words[i]);
    length += words[i].length;
  }
  const text = parts.join('');
  let line = 0,
    end = 0;
  for (let hit = find(text); hit >= 0; ) {
    while (starts[line + 1] <= hit) line++;
    const last = hit + needle.length - 1;
    while (starts[end + 1] <= last) end++;
    if (end > line) {
      spans.set(first + line, first + end);
      // A line search returns one result per starting line. Do not
      // duplicate a long wrapped span for every repeated substring.
      hit = find(text, starts[line + 1]);
    } else {
      if (line + 1 === starts.length) break;
      hit = find(text, Math.max(hit + 1, starts[line + 1] - needle.length + 1));
    }
  }
}

function wrappedSpans(
  lines: string[],
  normalized: string[],
  query: Phrase,
  prose: number[],
  boundaries: Set<number>,
  pageEnds: Set<number>
) {
  const spans = new Map<number, number>();
  const { needle } = query;
  const compact = adjacentCjk.test(needle);
  const spaced = needle.includes(' ');
  if (!spaced && !compact) return spans;
  let first = 0;
  let words: string[] = [];
  function flush() {
    if (words.length > 1) {
      if (spaced) findSpans(first, words, query, spans, false);
      if (compact) findSpans(first, words, query, spans, true);
    }
    words = [];
  }
  for (const n of prose) {
    const raw = lines[n - 1],
      word = normalized[n - 1];
    if (!word || boundaries.has(n) || blockStart.test(raw.trimStart()) || raw.includes('|')) {
      flush();
      continue;
    }
    if (first + words.length !== n) flush();
    if (!words.length) first = n;
    words.push(word);
    if (pageEnds.has(n) || hardBreak(raw) || complete.test(raw.trimEnd())) flush();
  }
  flush();
  return spans;
}

type Layout = { literal?: boolean; proseLines: number[]; headings: { line: number }[] };
type Pages = { end: number }[] | undefined;

// Summary and search share paragraph boundaries, normalization, positions
// and the same limit on repeated overlapping source spans.
export function wrappedMatches(lines: string[], query: Phrase, layout: Layout, pages: Pages) {
  const normalized = lines.map(normalizePhrase);
  const spans = wrappedSpans(
    lines,
    normalized,
    query,
    layout.proseLines,
    new Set(layout.headings.map((h) => h.line)),
    new Set(pages?.map((p) => p.end))
  );
  let total = 0;
  for (const [line, end] of spans) {
    total += lines
      .slice(line - 1, end)
      .join('\n')
      .trim().length;
    if (total > 4_000_000)
      throw new ZaoWuError({
        code: 'DOCUMENT_INPUT_TOO_LARGE',
        message: 'Too many overlapping phrase matches.',
        why: 'The combined wrapped excerpts exceed four million characters.',
        fix: 'Choose a more specific phrase or split the document into smaller parts.',
      });
  }
  return { normalized, spans };
}

export function containsFocus(text: string, focus: Phrase, wrapped: boolean, clip?: Clip) {
  if (focus.find(normalizePhrase(text), 0, clip) !== -1) return true;
  if (!wrapped || !text.includes('\n')) return false;
  const parts = text.split('\n').map(normalizePhrase);
  for (let i = 1; i < parts.length; i++) {
    if (!compactBoundary(parts[i - 1], parts[i])) parts[i] = ' ' + parts[i];
  }
  return focus.find(parts.join(''), 0, clip) !== -1;
}

export function* passages(
  lines: string[],
  layout: Layout,
  merge: boolean,
  pages: Pages,
  wrappedFocus?: Phrase
) {
  const wrapped =
    wrappedFocus && (wrappedFocus.needle.includes(' ') || adjacentCjk.test(wrappedFocus.needle))
      ? wrappedMatches(lines, wrappedFocus, layout, pages)
      : undefined;
  const headings = new Set(layout.headings.map((h) => h.line));
  for (const p of paragraphs(lines, layout.proseLines, headings, merge, layout.literal)) {
    if (!wrapped || !wrappedFocus) {
      yield { ...p, wrapped: false };
      continue;
    }
    // Preserve a short paragraph around an ordinary hit. A wrapped hit
    // cites only the source lines that contain the matching phrase.
    let direct = false;
    for (let n = p.line; n <= p.endLine; n++)
      if (wrappedFocus.find(wrapped.normalized[n - 1]) !== -1) {
        direct = true;
        break;
      }
    if (direct) yield { ...p, wrapped: false };
    for (let n = p.line; n <= p.endLine; n++) {
      const endLine = wrapped.spans.get(n);
      if (endLine && !(direct && endLine <= p.endLine))
        yield {
          line: n,
          endLine,
          source: lines
            .slice(n - 1, endLine)
            .join('\n')
            .trim(),
          wrapped: true,
        };
    }
  }
}
