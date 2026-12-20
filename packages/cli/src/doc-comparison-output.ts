import { describeDifference } from './difference-output.js';
import { displayText, quoteText } from './terminal.js';
import type { ComparedLine, PreparedDocumentComparison } from '@zaowu-labs/doc';
import type { DomainHandlerContext } from './handler-utils.js';
import { writeReportParts } from './report-writer.js';

function* jsonReport({ inputs, summary, changes }: PreparedDocumentComparison, strict: boolean) {
  const fields = {
    schemaVersion: 1,
    status: 'ok',
    ...inputs,
    ...summary,
    ...(strict ? { strictPassed: summary.identical } : {}),
  };
  yield JSON.stringify(fields).slice(0, -1) + ',"changes":[';
  let comma = '';
  for (const change of changes()) {
    yield comma + JSON.stringify(change);
    comma = ',';
  }
  yield ']}';
}
// Quote empty or whitespace-sensitive lines so visually similar edits
// (including trailing tabs and indentation) can be inspected in a terminal.
function show(text: string) {
  return / {2}|[^\S ]/u.test(text) ? quoteText(text) : displayText(text);
}
function location({ line, page }: ComparedLine) {
  return (page ? 'p.' + page + ' ' : '') + 'L' + line;
}
function* humanReport({ inputs, summary, changes }: PreparedDocumentComparison, strict: boolean) {
  yield [
    'ZaoWu Doc Compare',
    '',
    'Baseline: ' + show(inputs.baseline.filePath),
    'Revision: ' + show(inputs.revision.filePath),
    inputs.ignoreSpaceChange
      ? 'Comparing extracted lines with spaces and tabs normalized.'
      : 'Comparing extracted lines, including whitespace.',
    summary.identical
      ? 'No text differences.'
      : `${summary.hunks} change block${summary.hunks === 1 ? '' : 's'} · ${summary.removed} removed · ${summary.added} added · ${summary.unchanged} unchanged`,
  ].join('\n');
  let number = 0;
  for (const row of changes()) {
    switch (row.type) {
      case 'hunk':
        yield '\n\nChange ' + ++number;
        break;
      case 'removed':
        yield '\n- ' + location(row.before) + ' | ' + show(row.before.text);
        break;
      case 'added':
        if (row.difference) yield '\n  Changed at ' + describeDifference(row.difference);
        yield '\n+ ' + location(row.after) + ' | ' + show(row.after.text);
        break;
      case 'context':
        yield '\n  ' +
          location(row.before) +
          ' → ' +
          location(row.after) +
          ' | ' +
          show(row.after.text);
        break;
    }
  }
  if (strict) yield '\n\nStrict check: ' + (summary.identical ? 'passed' : 'failed');
}
export function writeDocumentComparison(
  context: Pick<DomainHandlerContext, 'json' | 'writeReport'>,
  report: PreparedDocumentComparison,
  strict: boolean
) {
  const parts = context.json ? jsonReport(report, strict) : humanReport(report, strict);
  return writeReportParts(context, parts, strict && !report.summary.identical ? 1 : 0);
}
