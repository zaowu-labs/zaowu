import { resolveTableHeaders } from '@zaowu-labs/core';
import { tableSelectors } from '../table-options.js';
import { extractDocumentTables, tableCsv } from '@zaowu-labs/doc';
import { displayExample } from '../sample-output.js';
import {
  getValue,
  getValues,
  hasFlag,
  rawResult,
  requireTarget,
  resolveFileTarget,
  result,
  ZaoWuError,
  type DomainActionHandler,
} from '../handler-utils.js';

const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
const preview = (row: string[]) =>
  row
    .slice(0, 6)
    .map((value) => {
      const text = displayExample(value);
      return text.includes('|') && !text.startsWith('"') ? JSON.stringify(text) : text;
    })
    .join(' | ') + (row.length > 6 ? ' | …' : '');
function headerHint(headers: string[]) {
  const issue = resolveTableHeaders(headers).headerAdjustments?.[0];
  if (!issue) return [];
  const reason = issue.reason === 'blank' ? 'is blank' : 'repeats column ' + issue.keptColumn;
  return [
    `Check blank or repeated headers. Column ${issue.column} ${reason}. For grouped headings try --header-rows 2.`,
  ];
}

export const handleDocTables: DomainActionHandler = async (args, context) => {
  const file = resolveFileTarget(context, requireTarget(args, 'zw doc tables'));
  const { table: chosen, headerRows } = tableSelectors(context.parsed);
  const fill = getValue(context.parsed, '--fill-merged');
  if (getValues(context.parsed, '--fill-merged').length > 1)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Choose one label to repeat.',
      why: 'Only one column can be expanded in a table export.',
      fix: 'Use --fill-merged once with the desired header.',
    });
  if (fill !== undefined && !hasFlag(context.parsed, '--raw'))
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Filling merged labels requires CSV output.',
      why: 'The table report preserves the original empty continuation cells.',
      fix: 'Select a table and use --raw --fill-merged with a unique header.',
    });
  const report = await extractDocumentTables(file, chosen, {
    borderless: hasFlag(context.parsed, '--borderless'),
    headerRows,
  });
  if (hasFlag(context.parsed, '--raw')) {
    if (chosen === undefined && report.tables.length !== 1)
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'CSV output requires a single table or a compatible PDF range.',
        why: 'Found ' + report.tableCount + ' tables.',
        fix: report.tableCount
          ? 'Select a table with --table 1 or consecutive PDF tables with --table 1-2.'
          : 'Use a document containing a Markdown, HTML, Word or ruled text PDF table.',
      });
    return rawResult(tableCsv(report.tables, fill));
  }
  return result(context, report, () =>
    [
      'ZaoWu Doc Tables',
      '',
      'File: ' + file,
      'Tables: ' + report.tableCount,
      ...report.tables.flatMap((t) => [
        '',
        'Table ' +
          t.number +
          ' · ' +
          count(t.rowCount, 'data row') +
          ' × ' +
          count(t.columnCount, 'column') +
          (t.headerGrid ? ' · ' + count(t.headerGrid.length, 'header row') : '') +
          (t.page ? ' · page ' + t.page : '') +
          (t.line ? ' · lines ' + t.line + '–' + t.endLine : ''),
        ...(t.inferred
          ? ['Inferred from alignment. Check the column positions and row count against the PDF.']
          : []),
        preview(t.headers),
        ...t.rows.slice(0, 3).map(preview),
        ...(t.rows.length > 3 ? ['… ' + count(t.rows.length - 3, 'more row')] : []),
        ...(t.spans.length
          ? [
              count(t.spans.length, 'merged region') +
                '. Only the top left cell carries the value.',
              'To repeat a vertical group label in CSV, add --fill-merged followed by its header.',
            ]
          : []),
        ...(t.paddedRows ? [count(t.paddedRows, 'short row') + ' padded with empty cells.'] : []),
        ...headerHint(t.headers),
      ]),
      '',
      report.tableCount
        ? (report.tables[0].headerGrid
            ? 'Joined header labels use / between levels.'
            : 'Row one supplies the headers.') +
          ' Use --json for all cells or --table N --raw for CSV.'
        : report.format === 'pdf'
          ? hasFlag(context.parsed, '--borderless')
            ? 'No consistent text grid found. Check column alignment and the text layer.'
            : 'No ruled tables found. Try --borderless for aligned text or zw doc scan for scans.'
          : 'No structured tables found. Check the source format or try zw doc extract.',
    ].join('\n')
  );
};
