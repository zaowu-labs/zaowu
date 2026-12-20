import { tableSelectors } from '../table-options.js';
import { tableNotes } from '../workbook-output.js';
import { documentInput } from './document-input.js';
import { formatAnalysis } from '../analysis-output.js';
import { displayCell, displayExample, formatSample } from '../sample-output.js';
import { createResult } from '../output.js';
import {
  analyzeData,
  analyzeDocumentTable,
  analysisColumns,
  type AnalysisOptions,
  analyzePipedData,
  type PipeFormat,
  cleanData,
  inferDataSchema,
  inspectData,
  sampleData,
  listSheets,
} from '@zaowu-labs/data';
import {
  assertOperationPlanFingerprint,
  createContentOperationSubjects,
  createOperationPlan,
  formatConfirmation,
  formatOperationPlan,
  getValue,
  getValues,
  ZaoWuError,
  hasFlag,
  rawResult,
  parsePositiveInteger,
  requireTarget,
  resolveExportTarget,
  resolveFileTarget,
  result,
  withOperationPlan,
  type DomainActionHandler,
  type DomainHandlerContext,
} from '../handler-utils.js';

function tableOptions({ parsed }: DomainHandlerContext) {
  const { table, sheet, headerRows } = tableSelectors(parsed);
  return {
    sheet,
    headerRows: table === undefined ? headerRows : undefined,
    displayValues: hasFlag(parsed, '--display-values'),
  };
}

export const handleDataInspect: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data inspect'));
  const options = tableOptions(context);
  const inspected = await inspectData(target, options);
  const human = [
    'ZaoWu Data Inspect',
    '',
    `File: ${inspected.filePath}`,
    ...tableNotes(inspected),
    `Rows: ${inspected.rowCount}`,
    `Columns: ${inspected.columnCount}`,
    '',
    ...inspected.columns.map(
      (name) => `- ${displayCell(name)}: ${inspected.missingByColumn[name]} missing`
    ),
  ].join('\n');

  return result(context, inspected, human);
};

async function analyzeFile(
  filePath: string,
  options: AnalysisOptions,
  context: DomainHandlerContext
) {
  const { table: number, headerRows } = tableSelectors(context.parsed);
  if (number === undefined) return analyzeData(filePath, options);
  const { documentTable, ...grid } = await documentInput(filePath, number, {
    columns: analysisColumns(options),
    headerRows,
    borderless: hasFlag(context.parsed, '--borderless'),
  });
  return analyzeDocumentTable(grid, documentTable, options);
}

export const handleDataAnalyze: DomainActionHandler = async (args, context) => {
  const options = {
    ...tableOptions(context),
    trace: hasFlag(context.parsed, '--trace'),
    sequence: hasFlag(context.parsed, '--sequence'),
    where: getValues(context.parsed, '--where').map((raw, index) => {
      const split = raw.indexOf('=');
      const column = split > 0 ? raw.slice(0, split).trim() : '';
      if (!column)
        throw new ZaoWuError({
          code: 'OPTION_VALUE_INVALID',
          message: 'Invalid row filter.',
          why: 'Condition ' + (index + 1) + ' needs a column name followed by an equals sign.',
          fix: 'Use --where phase=active or --where phase= to select blanks.',
        });
      return { column, value: raw.slice(split + 1) };
    }),
    fillMerged: getValue(context.parsed, '--fill-merged'),
    metric: getValue(context.parsed, '--metric'),
    groupBy: getValue(context.parsed, '--group-by'),
    weight: getValue(context.parsed, '--weight'),
    trend: getValue(context.parsed, '--trend'),
    correlate: getValue(context.parsed, '--correlate'),
  };
  const analysis = hasFlag(context.parsed, '--stdin')
    ? await analyzePipedData(
        context.stdin,
        getValue(context.parsed, '--format') as PipeFormat | undefined,
        options
      )
    : await analyzeFile(
        resolveFileTarget(context, requireTarget(args, 'zw data analyze')),
        options,
        context
      );
  return result(context, analysis, () => {
    const selected = new Set(
      [
        options.metric,
        options.trend,
        options.groupBy,
        options.correlate,
        options.weight,
        ...options.where.map((filter) => filter.column),
      ].filter((name): name is string => !!name)
    );
    return formatAnalysis(analysis, tableNotes(analysis, selected));
  });
};

export const handleDataClean: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data clean'));
  const outputPath = await resolveExportTarget(context, 'data');
  const raw = hasFlag(context.parsed, '--raw');
  const { sheet, displayValues, headerRows } = tableOptions(context);
  // One options object for both the preview and the confirmed call: the
  // fingerprint the user confirms is computed from the preview, so the two
  // calls must be structurally unable to drift apart.
  const cleanOptions = { outputPath, sheet, displayValues, headerRows };
  const preview = await cleanData(target, cleanOptions);
  const operationPlan = createOperationPlan({
    risk: preview.outputPath ? 'medium' : 'low',
    confirmationRequired: Boolean(preview.outputPath && !context.yes),
    subjects: [
      `data:${preview.inputPath}`,
      ...(displayValues ? ['cell-text:display'] : []),
      ...(headerRows ? [`header-rows:${headerRows}`] : []),
      ...(preview.sheetName ? [`sheet:${preview.sheetName}`] : []),
      ...createContentOperationSubjects(preview.content),
    ],
    reads: [preview.inputPath],
    writes: preview.outputPath ? [preview.outputPath] : [],
    notes: ['Data cleaning writes require --yes when --output is used.'],
  });
  assertOperationPlanFingerprint(context, operationPlan);

  const cleaned =
    context.yes && preview.outputPath
      ? await cleanData(target, { ...cleanOptions, yes: true, expectedContent: preview.content })
      : preview;
  const confirmCommand =
    preview.outputPath && !context.yes
      ? formatConfirmation(context.parsed, [
          'zw',
          'data',
          'clean',
          ...(raw ? ['--raw'] : []),
          ...(displayValues ? ['--display-values'] : []),
          ...(sheet ? ['--sheet', sheet] : []),
          ...(headerRows ? ['--header-rows', String(headerRows)] : []),
          '--output',
          preview.outputPath,
          '--yes',
          '--plan-fingerprint',
          operationPlan.fingerprint,
          '--',
          target,
        ])
      : undefined;
  if (raw && !confirmCommand) return rawResult(cleaned.content);
  const human = [
    'ZaoWu Data Clean',
    '',
    `Status: ${cleaned.status}`,
    `Input: ${cleaned.inputPath}`,
    ...tableNotes(cleaned),
    `Trimmed cells: ${cleaned.trimmedCells}`,
    `Removed empty rows: ${cleaned.removedEmptyRows}`,
    `Output: ${cleaned.outputPath ?? 'stdout'}`,
    `Wrote file: ${cleaned.wroteFile ? 'yes' : 'no'}`,
    '',
    formatOperationPlan(operationPlan),
    ...(confirmCommand
      ? ['', 'To write exactly this cleaned output, run:', `  ${confirmCommand}`]
      : []),
    '',
    raw ? '' : cleaned.wroteFile ? 'Clean complete.' : cleaned.content,
  ].join('\n');

  if (raw) return createResult(0, '', human);
  return result(context, withOperationPlan(cleaned, operationPlan), human);
};

export const handleDataSchema: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data schema'));
  const options = tableOptions(context);
  const schema = await inferDataSchema(target, options);
  const human = () =>
    [
      'ZaoWu Data Schema',
      '',
      `File: ${schema.filePath}`,
      ...tableNotes(schema),
      '',
      ...schema.columns.map(
        (column) =>
          `- ${displayCell(column.column)}: ${column.type}${column.nullable ? ', nullable' : ''}` +
          (column.examples.length
            ? '  (e.g. ' + column.examples.map(displayExample).join(', ') + ')'
            : '')
      ),
    ].join('\n');

  return result(context, schema, human);
};

export const handleDataSample: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data sample'));
  const options = tableOptions(context);
  const sampled = await sampleData(target, {
    ...options,
    rows: parsePositiveInteger(getValue(context.parsed, '--rows'), 5),
  });
  const human = () =>
    [
      'ZaoWu Data Sample',
      '',
      `File: ${sampled.filePath}`,
      ...tableNotes(sampled),
      `Rows: ${sampled.rowCount}`,
      '',
      formatSample(sampled.columns, sampled.rows),
    ].join('\n');

  return result(context, sampled, human);
};

export const handleDataSheets: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data sheets'));
  const sheetsResult = await listSheets(target);
  const human = [
    'ZaoWu Data Sheets',
    '',
    `File: ${sheetsResult.filePath}`,
    `Sheets (${sheetsResult.sheets.length}):`,
    ...sheetsResult.sheets.map((sheet) => `- ${sheet}`),
  ].join('\n');

  return result(context, sheetsResult, human);
};
