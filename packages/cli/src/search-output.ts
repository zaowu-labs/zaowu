import type { PreparedSearch } from '@zaowu-labs/doc';
import type { DomainHandlerContext } from './handler-utils.js';
import { writeReportParts } from './report-writer.js';

function* evidenceArray(records: PreparedSearch, kind: 'context' | 'match') {
  let comma = '';
  yield '[';
  for (const row of records) {
    const { type, ...evidence } = row;
    if (type !== kind) continue;
    yield comma + JSON.stringify(evidence);
    comma = ',';
  }
  yield ']';
}

function* jsonReport(records: PreparedSearch) {
  const { filePath, keyword, joinLines, radius } = records.header;
  yield JSON.stringify({ schemaVersion: 1, status: 'ok', filePath, keyword }).slice(0, -1) +
    ',"matches":';
  yield* evidenceArray(records, 'match');
  if (joinLines) yield ',"joinLines":true';
  if (records.header.wholeWord) yield ',"wholeWord":true';
  if (radius) {
    yield ',"context":';
    yield* evidenceArray(records, 'context');
  }
  yield '}';
}

function* humanReport(records: PreparedSearch) {
  const { filePath, keyword, joinLines, radius } = records.header;
  let matches = 0;
  for (const row of records) if (row.type === 'summary') matches = row.matches;
  yield `ZaoWu Doc Search\n\nFile: ${filePath}\nKeyword: ${keyword}\nMatches: ${matches}\n`;
  if (records.header.wholeWord) yield 'Match: whole word\n';
  if (!matches) {
    yield '\nNo matching lines. Try a shorter keyword or use zw doc outline to browse headings.';
    if (!joinLines && /\.(?:md|markdown|txt|pdf)$/i.test(filePath))
      yield '\nFor a phrase split across lines, retry with --join-lines.';
    return;
  }
  // Matches precede context for the same line. Track only the end of the
  // current span, including overlaps, instead of a set of all matched lines.
  let matchedThrough = 0;
  for (const row of records) {
    if (row.type !== 'match' && row.type !== 'context') continue;
    const page = row.page ? 'p.' + row.page + ' ' : '';
    if (row.type === 'match') {
      matchedThrough = Math.max(matchedThrough, row.endLine ?? row.line);
      if (!radius)
        yield '\n' + page + row.line + (row.endLine ? '–' + row.endLine : '') + ': ' + row.text;
    } else {
      yield '\n' + (row.line <= matchedThrough ? '> ' : '  ') + page + row.line + ': ' + row.text;
    }
  }
}

export async function writeSearch(
  { json, writeReport }: Pick<DomainHandlerContext, 'json' | 'writeReport'>,
  records: PreparedSearch
) {
  const parts = json ? jsonReport(records) : humanReport(records);
  return writeReportParts({ json, writeReport }, parts);
}
