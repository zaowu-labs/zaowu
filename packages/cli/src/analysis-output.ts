import { mergeNotes } from './merge-output.js';
import { weightedSummary, weightReasons } from './analysis-weights.js';
import { formatSourceLocation } from '@zaowu-labs/data';
import type { DataAnalysisReport } from '@zaowu-labs/data';
import { displayCell } from './sample-output.js';
import { formatComparisons } from './analysis-comparisons.js';
import { number, records } from './analysis-format.js';
function tableDescription(source: DataAnalysisReport['documentTable'], hasEvidence: boolean) {
  if (!source) return [];
  const last = source.segments?.at(-1);
  const label = last
    ? `Tables ${source.number}–${last.number} · PDF · pages ${source.page}–${last.page}`
    : 'Table ' +
      source.number +
      ' · ' +
      source.format.toUpperCase() +
      (source.page ? ' · page ' + source.page : '') +
      (source.line ? ' · line ' + source.line : '');
  return [
    label +
      (source.headerRows ? ' · ' + source.headerRows + ' header rows' : '') +
      (source.filledColumn && !hasEvidence
        ? ' · repeated merged labels in ' + displayCell(source.filledColumn)
        : ''),
  ];
}
function selection(filter: DataAnalysisReport['filter']) {
  if (!filter) return [];
  const lines = [
    'Selected ' +
      filter.matchedRecords +
      ' of ' +
      filter.inputRecords +
      ' records. Numbers refer to the original input.',
    ...(filter.conditions.length > 1 ? ['All conditions must match.'] : []),
  ];
  for (const { column, values } of filter.conditions)
    lines.push(
      '- ' +
        displayCell(column) +
        ' = ' +
        values.map((v) => (v ? JSON.stringify(v) : '(blank)')).join(' or ')
    );
  if (filter.examples[0]?.location) {
    lines.push('Selected records (first ' + filter.examples.length + ')');
    for (const { record, location } of filter.examples)
      if (location) lines.push('- Record ' + record + ' · ' + formatSourceLocation(location));
  }
  return [...lines, ''];
}
export function formatAnalysis(analysis: DataAnalysisReport, sourceNotes: string[]) {
  const { quality, numericColumns, distributions } = analysis;
  const lines = [
    'ZaoWu Data Analyze',
    '',
    'File: ' + analysis.filePath,
    ...(analysis.filter && analysis.cellEvidence
      ? ['Workbook cell notes cover the full sheet.']
      : []),
    ...sourceNotes,
    ...(analysis.documentTable?.inferred
      ? [
          'Inferred PDF table. Verify row counts and column positions in zw doc tables --borderless.',
        ]
      : []),
    ...tableDescription(analysis.documentTable, !!analysis.mergedCells),
    ...mergeNotes(analysis.mergedCells),
    ...selection(analysis.filter),
    ...(analysis.filter
      ? []
      : [
          'Records: ' +
            quality.recordCount +
            ' (numbered from 1 after parsing, excluding the header)',
        ]),
    'Numeric columns: ' + numericColumns.length,
    'Repeated records: ' +
      (quality.duplicateCount ? records(quality.duplicateCount, quality.duplicateRecords) : '0'),
    '',
  ];
  const missing = Object.entries(quality.missingByColumn).filter(([, count]) => count);
  if (missing.length)
    lines.push('Missing: ' + missing.map(([key, n]) => displayCell(key) + ' ' + n).join(', '), '');
  if (analysis.weighted) lines.push(...weightedSummary(analysis.weighted));
  if (!numericColumns.length)
    lines.push(
      analysis.documentTable
        ? 'No numeric cells available for statistics. Check the selected table with zw doc tables.'
        : 'No numeric cells available for statistics. Use zw data schema to inspect column types.'
    );
  for (const [i, c] of numericColumns.entries()) {
    const d = distributions[i];
    lines.push(
      '- ' +
        displayCell(c.column) +
        ': count ' +
        c.count +
        ', min ' +
        c.min +
        ', max ' +
        c.max +
        ', avg ' +
        number(c.average) +
        ', missing ' +
        c.missingCount +
        ', non-numeric ' +
        c.nonNumericCount
    );
    lines.push(
      '  Median ' + number(d.median) + ' · middle 50% ' + number(d.q1) + ' to ' + number(d.q3)
    );
    if (d.sampleStandardDeviation != null)
      lines.push('  Sample standard deviation · ' + number(d.sampleStandardDeviation));
    else if (d.sampleStandardDeviation === null)
      lines.push(
        c.count < 2
          ? '  Sample standard deviation requires two observations.'
          : '  Sample standard deviation is outside the numeric range.'
      );
    if (d.outlierCount)
      lines.push('  Potential outliers (1.5 × IQR): ' + records(d.outlierCount, d.outlierRecords));
    if (d.invalidRecords.length)
      lines.push('  Excluded non-numeric: ' + records(c.nonNumericCount, d.invalidRecords));
  }
  for (const [column, count] of Object.entries(analysis.precisionExcludedByColumn ?? {}))
    lines.push(
      displayCell(column) +
        ': ' +
        count +
        ' excluded for numeric precision or range. See zw data sample for source values.'
    );
  lines.push(...formatComparisons(analysis));
  if (analysis.trace) {
    const reasons = {
      ...weightReasons,
      duplicate: 'duplicate record',
      outlier: 'potential outlier',
      missing: 'missing value',
      invalidNumber: 'invalid number',
      precision: 'precision or range',
      missingKey: 'missing key',
      invalidKey: 'invalid key',
    };
    lines.push('', 'Source locations for reported examples');
    for (const { record, reason, column, comparison, location: l } of analysis.trace.items) {
      const where = formatSourceLocation(l);
      lines.push(
        '- Record ' +
          record +
          ' · ' +
          where +
          ' · ' +
          reasons[reason] +
          (column ? ' in ' + displayCell(column) : '') +
          (comparison ? ' (' + comparison + ')' : '')
      );
    }
    if (!analysis.trace.items.length) lines.push('No exception examples.');
    if (analysis.trace.omittedExamples)
      lines.push(analysis.trace.omittedExamples + ' additional examples omitted.');
  }
  return lines.join('\n');
}
