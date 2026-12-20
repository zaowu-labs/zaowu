import { tableSelectors } from '../table-options.js';
import { extname } from 'node:path';
import { jsonLines } from '../jsonl-output.js';
import {
  compareData,
  comparisonKeyColumns,
  comparisonMapping,
  comparisonRecords,
  type ComparisonInput,
} from '@zaowu-labs/data';
import { formatComparison } from '../comparison-output.js';
import { diagnosticResult } from '../output.js';
import { documentInput } from './document-input.js';
import {
  getValue,
  getValues,
  hasFlag,
  requireTarget,
  requireSecondTarget,
  resolveFileTarget,
  ZaoWuError,
  type DomainActionHandler,
} from '../handler-utils.js';

function invalid(why: string, fix: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot select comparison inputs.',
    why,
    fix,
  });
}
export const handleDataCompare: DomainActionHandler = async (args, context) => {
  const left = resolveFileTarget(context, requireTarget(args, 'zw data compare'));
  const right = resolveFileTarget(
    context,
    requireSecondTarget(args, 'zw data compare', 'revision path')
  );
  const parsed = context.parsed;
  const keys = comparisonKeyColumns(getValues(parsed, '--key'));
  const mapping = comparisonMapping(
    getValues(parsed, '--map-column').map((value) => {
      const split = value.indexOf('=');
      if (split < 0 || split !== value.lastIndexOf('='))
        invalid(
          'Each --map-column needs exactly one equals sign.',
          'Use --map-column sample_id=run_id and repeat for additional headers.'
        );
      return { before: value.slice(0, split), after: value.slice(split + 1) };
    })
  );
  const fill = getValue(parsed, '--fill-merged')?.trim();
  if (
    fill !== undefined &&
    (getValues(parsed, '--fill-merged').length !== 1 ||
      keys.length < 2 ||
      !keys.includes(fill) ||
      (getValue(parsed, '--table') === undefined &&
        getValue(parsed, '--against-table') === undefined &&
        ![left, right].some((path) => extname(path).toLowerCase() === '.xlsx')))
  )
    invalid(
      'Only one vertical worksheet or document label in a composite key can be repeated.',
      'Choose a worksheet or document table and use --key device --key run --fill-merged device, or omit --fill-merged.'
    );
  const borderless = hasFlag(parsed, '--borderless');
  function select(filePath: string, revision: boolean) {
    const option = revision ? '--against-table' : '--table';
    const { table, sheet, headerRows } = tableSelectors(parsed, revision);
    const extension = extname(filePath).toLowerCase();
    if (table !== undefined && sheet !== undefined)
      invalid(
        'A single input cannot be both a document table and a worksheet.',
        'Choose a table number or sheet for each input.'
      );
    if (
      table === undefined &&
      ['.pdf', '.docx', '.md', '.markdown', '.html', '.htm'].includes(extension)
    )
      invalid(
        'Document inputs require an explicit table.',
        `Inspect zw doc tables first and pass ${option} 1 with the correct number.`
      );
    if (sheet !== undefined && extension !== '.xlsx')
      invalid('Only XLSX files have worksheets.', 'Remove the sheet selector for this input.');
    const label = fill && revision ? mapping.target(fill) : fill;
    return {
      filePath,
      revision,
      table,
      sheet,
      headerRows,
      fill: table !== undefined || extension === '.xlsx' ? label : undefined,
      keys: revision ? keys.map((key) => mapping.target(key)) : keys,
      pdf: extension === '.pdf',
    };
  }
  const baseline = select(left, false),
    revision = select(right, true);
  if (borderless && !baseline.pdf && !revision.pdf)
    invalid('Alignment inference needs a PDF table.', 'Remove --borderless or select a PDF table.');
  async function load(source: ReturnType<typeof select>): Promise<ComparisonInput> {
    const { filePath, sheet, table, pdf } = source;
    return table === undefined
      ? {
          filePath,
          sheet,
          headerRows: source.headerRows,
          fillMerged: source.fill,
        }
      : documentInput(filePath, table, {
          revision: source.revision,
          borderless: borderless && pdf,
          columns: { fill: source.fill, keys: source.keys },
          headerRows: source.headerRows,
        });
  }
  const jsonTypes = hasFlag(parsed, '--json-types');
  if (jsonTypes && (baseline.table !== undefined || revision.table !== undefined))
    invalid(
      'Document tables do not preserve JSON field types.',
      'Remove --json-types or compare two JSON files.'
    );
  const formulas = hasFlag(parsed, '--formulas');
  if (formulas && (baseline.table !== undefined || revision.table !== undefined))
    invalid(
      'Document tables do not expose workbook formulas.',
      'Remove --formulas and compare saved values.'
    );
  const inputs = [
    await load(baseline),
    await load(revision),
    keys,
    { formulas, jsonTypes, mapColumns: mapping.pairs },
  ] as const;
  if (hasFlag(parsed, '--jsonl'))
    return jsonLines(context, 'data compare', await comparisonRecords(...inputs));
  const data = await compareData(...inputs);
  return diagnosticResult(
    context,
    data,
    context.json ? '' : formatComparison(data),
    data.identical
  );
};
