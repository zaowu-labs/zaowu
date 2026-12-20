import { ZaoWuError } from '@zaowu-labs/core';
import { getValue, getValues, hasFlag, type ParsedArgs } from './args.js';
import { assertOptionValue, isPositiveIntegerText } from './option-value.js';

// Keep the file, selector and heading depth together on each side of a comparison.
const baseline = { position: 2, depth: '--header-rows', table: '--table', sheet: '--sheet' };
const against = {
  position: 3,
  depth: '--against-header-rows',
  table: '--against-table',
  sheet: '--against-sheet',
};

export function tableSelectors(parsed: ParsedArgs, revision = false) {
  const side = revision ? against : baseline;
  const depth = getValue(parsed, side.depth);
  return {
    table: getValue(parsed, side.table),
    sheet: getValue(parsed, side.sheet),
    headerRows: depth === undefined ? undefined : Number(depth),
  };
}

export function assertTableOptions(parsed: ParsedArgs, commandArgs: readonly string[]) {
  const [domain, action] = commandArgs;
  const format = getValue(parsed, '--format');
  const pipe = hasFlag(parsed, '--stdin');
  for (const side of [baseline, against]) {
    const depth = getValue(parsed, side.depth);
    if (depth === undefined) continue;
    assertOptionValue(side.depth, depth, isPositiveIntegerText, 'a positive number of header rows');
    if (domain === 'doc' || getValue(parsed, side.table) !== undefined) continue;
    const file = commandArgs[side.position];
    if (!pipe && /\.xlsx$/i.test(file ?? '')) continue;
    const document =
      !pipe &&
      (action === 'analyze' || action === 'compare') &&
      /\.(?:pdf|docx|md|markdown|html?)$/i.test(file ?? '');
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot select header rows for this input.',
      why: document
        ? 'A document needs an explicit table selection.'
        : 'The selected input does not support grouped headings.',
      fix: document
        ? `Check zw doc tables first and add ${side.table} 1 with the correct table number.`
        : `Remove ${side.depth} for this input or use an XLSX file with grouped headings.`,
    });
  }
  if (domain === 'data' && action === 'analyze') {
    const { table, sheet } = tableSelectors(parsed);
    if (hasFlag(parsed, '--borderless') && table === undefined)
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Select a PDF table first.',
        why: '--borderless needs an explicit document table number.',
        fix: 'List tables with zw doc tables report.pdf --borderless and pass --table N --borderless to analysis.',
      });
    const fill = getValue(parsed, '--fill-merged');
    if (
      table !== undefined &&
      (pipe || hasFlag(parsed, '--display-values') || sheet !== undefined || format !== undefined)
    )
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Document input options conflict.',
        why: '--table selects a document, which cannot also be a pipe or a workbook.',
        fix: 'Use a document path and --table N without --stdin, --format, --sheet or --display-values.',
      });
    if (
      fill !== undefined &&
      (pipe ||
        getValues(parsed, '--fill-merged').length !== 1 ||
        (table === undefined && !/\.xlsx$/i.test(commandArgs[2] ?? '')))
    )
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Choose one merged label.',
        why: '--fill-merged requires one worksheet or document column with merge information.',
        fix: 'Choose an XLSX file or use --table N with a document. Pass --fill-merged once.',
      });
    if (
      (pipe &&
        (commandArgs.length > 2 || hasFlag(parsed, '--display-values') || sheet !== undefined)) ||
      (!pipe && format !== undefined)
    )
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Choose one table input.',
        why: 'A pipe cannot be combined with a file path or worksheet options. --format specifies the piped data type.',
        fix: 'Use zw data analyze file.xlsx or pipe text into zw data analyze --stdin --format csv.',
      });
    assertOptionValue(
      '--format',
      format,
      (value) => ['csv', 'tsv', 'json', 'jsonl'].includes(value),
      'csv, tsv, json or jsonl'
    );
  }
  if (domain === 'data' && action === 'sample') {
    assertOptionValue(
      '--rows',
      getValue(parsed, '--rows'),
      isPositiveIntegerText,
      'a positive integer'
    );
  }
}
