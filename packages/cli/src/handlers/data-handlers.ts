import { displayCell, displayExample, formatSample } from '../sample-output.js';
import { createResult } from '../output.js';
import {
  analyzeData,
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

const tableOptions = (context: DomainHandlerContext) => ({
  sheet: getValue(context.parsed, '--sheet'),
  displayValues: hasFlag(context.parsed, '--display-values'),
});

const sheetInfo = (table: { sheetName?: string; cellMode?: 'display' | 'stored' }): string[] =>
  table.sheetName
    ? [
        `Sheet: ${table.sheetName} (${table.cellMode === 'display' ? 'formatted text' : 'stored values'})`,
      ]
    : [];

export const handleDataInspect: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data inspect'));
  const options = tableOptions(context);
  const inspected = await inspectData(target, options);
  const human = [
    'ZaoWu Data Inspect',
    '',
    `File: ${inspected.filePath}`,
    ...sheetInfo(inspected),
    `Rows: ${inspected.rowCount}`,
    `Columns: ${inspected.columnCount}`,
    '',
    ...inspected.columns.map((name) => `- ${name}: ${inspected.missingByColumn[name]} missing`),
  ].join('\n');

  return result(context, inspected, human);
};

export const handleDataAnalyze: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data analyze'));
  const options = tableOptions(context);
  const analysis = await analyzeData(target, options);
  const human = [
    'ZaoWu Data Analyze',
    '',
    `File: ${analysis.filePath}`,
    ...sheetInfo(analysis),
    `Numeric columns: ${analysis.numericColumns.length}`,
    '',
    ...(analysis.numericColumns.length
      ? []
      : ['No numeric cells available for statistics. Use zw data schema to inspect column types.']),
    ...analysis.numericColumns.map(
      (column) =>
        `- ${column.column}: count ${column.count}, min ${column.min}, max ${column.max}, avg ${column.average}, missing ${column.missingCount}, non-numeric ${column.nonNumericCount}`
    ),
    ...Object.entries(analysis.precisionExcludedByColumn ?? {}).map(
      ([column, count]) =>
        column +
        ': ' +
        count +
        ' excluded for numeric precision or range. See zw data sample for source values.'
    ),
  ].join('\n');

  return result(context, analysis, human);
};

export const handleDataClean: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw data clean'));
  const outputPath = await resolveExportTarget(context, 'data');
  const raw = hasFlag(context.parsed, '--raw');
  const { sheet, displayValues } = tableOptions(context);
  // One options object for both the preview and the confirmed call: the
  // fingerprint the user confirms is computed from the preview, so the two
  // calls must be structurally unable to drift apart.
  const cleanOptions = { outputPath, sheet, displayValues };
  const preview = await cleanData(target, cleanOptions);
  const operationPlan = createOperationPlan({
    risk: preview.outputPath ? 'medium' : 'low',
    confirmationRequired: Boolean(preview.outputPath && !context.yes),
    subjects: [
      `data:${preview.inputPath}`,
      ...(displayValues ? ['cell-text:display'] : []),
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
    ...sheetInfo(cleaned),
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
      ...sheetInfo(schema),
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
      ...sheetInfo(sampled),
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
