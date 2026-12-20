import { describeDifference } from './difference-output.js';
import { mergeNotes } from './merge-output.js';
import { cellNotes, headerNotes } from './workbook-output.js';
import type {
  DataCompareResult,
  ComparedSource,
  ComparisonKey,
  JsonCellType,
  JsonKeyType,
} from '@zaowu-labs/data';
import { formatSourceLocation, cellAddress } from '@zaowu-labs/data';
import { displayText, quoteText, displayJsonLiteral } from './terminal.js';

function describe(source: ComparedSource) {
  const t = source.documentTable;
  const last = t?.segments?.at(-1);
  return [
    displayText(source.filePath),
    source.sheetName ? 'sheet ' + displayText(source.sheetName) : '',
    t ? 'table ' + t.number + (last ? '–' + last.number : '') : '',
    source.headerRows ? source.headerRows + ' header rows' : '',
    t?.headerRows ? t.headerRows + ' header rows' : '',
    t?.filledColumn && !source.mergedCells ? 'merged labels in ' + displayText(t.filledColumn) : '',
    source.records + (source.records === 1 ? ' record' : ' records'),
  ]
    .filter(Boolean)
    .join(' · ');
}

function value(text: string, type?: JsonCellType, formula?: boolean) {
  if (type === 'missing' || type === 'null') return type;
  if (type) return type + ' ' + (type === 'string' ? quoteText(text) : displayJsonLiteral(text));
  return (formula === undefined ? '' : formula ? 'formula ' : 'literal ') + quoteText(text);
}

function label(
  key: ComparisonKey,
  row: { key: ComparisonKey; keyTypes?: JsonKeyType[]; keyTruncated?: true }
) {
  const columns = typeof key === 'string' ? [key] : key;
  const parts = typeof row.key === 'string' ? [row.key] : row.key;
  const text = parts
    .map((part, i) => {
      const type = row.keyTypes?.[i];
      const name = type || parts.length > 1 ? value(part, type) : displayText(part);
      return displayText(columns[i]) + '=' + name;
    })
    .join(' · ');
  return text + (row.keyTruncated ? '…' : '');
}

export function formatComparison(report: DataCompareResult<ComparisonKey>) {
  const { baseline, revision, key, columns, counts, examples } = report;
  const rows = [
    'ZaoWu Data Compare',
    '',
    'Baseline · ' + describe(baseline),
    ...headerNotes(baseline.mergedHeader),
    ...cellNotes(baseline.cellEvidence, report.formulas),
    ...mergeNotes(baseline.mergedCells),
    'Revision · ' + describe(revision),
    ...headerNotes(revision.mergedHeader, true),
    ...cellNotes(revision.cellEvidence, report.formulas),
    ...mergeNotes(revision.mergedCells),
    'Key · ' +
      (typeof key === 'string' ? displayText(key) : key.map(displayText).join(' + ')) +
      (report.formulas
        ? ' · formula expressions and literal cells · no calculation'
        : report.jsonTypes
          ? ' · JSON types and values'
          : ' · parsed text comparison'),
    ...(!report.jsonTypes &&
    [baseline, revision].every((s) => s.format === 'json' || s.format === 'jsonl')
      ? ['Use --json-types to check types, surrounding spaces and missing, null or empty fields.']
      : []),
    ...(columns.mapped
      ?.slice(0, 10)
      .map((pair) => 'Column · ' + displayText(pair.before) + ' → ' + displayText(pair.after)) ??
      []),
    ...(columns.mapped && columns.mapped.length > 10
      ? [`${columns.mapped.length - 10} more mappings · see --json`]
      : []),
    ...(baseline.documentTable?.inferred || revision.documentTable?.inferred
      ? ['Verify inferred PDF columns in zw doc tables --borderless.']
      : []),
    '',
    report.identical
      ? 'No differences by key.'
      : `Added ${counts.added} · removed ${counts.removed} · changed ${counts.changed} · unchanged ${counts.unchanged} · changed cells ${counts.changedCells}`,
  ];
  for (const kind of ['added', 'removed'] as const) {
    const names = columns[kind];
    if (names.length)
      rows.push(
        `Columns ${kind} (${names.length}) · ` +
          names.slice(0, 10).map(displayText).join(', ') +
          (names.length > 10 ? ' … see --json' : '')
      );
  }
  if (columns.added.length || columns.removed.length)
    rows.push('Changed records count differences in shared columns only.');
  for (const kind of ['changed', 'added', 'removed'] as const) {
    if (!counts[kind]) continue;
    rows.push('', kind[0].toUpperCase() + kind.slice(1) + ' records');
    for (const e of examples[kind]) {
      if ('cells' in e) {
        rows.push(
          `- ${label(key, e)} · ${formatSourceLocation(e.before.location)} → ${formatSourceLocation(e.after.location)}`
        );
        for (const cell of e.cells) {
          const before = e.before.location,
            after = e.after.location;
          const addresses = [
            before.kind === 'sheet' ? cellAddress(before.row, cell.beforeColumn) : '',
            after.kind === 'sheet' ? cellAddress(after.row, cell.afterColumn) : '',
          ].filter(Boolean);
          const address = addresses.length ? ' (' + addresses.join(' → ') + ')' : '';
          if (cell.difference) {
            const change = describeDifference(cell.difference);
            const kind = cell.beforeType
              ? ` · ${cell.beforeType} → ${cell.afterType}`
              : cell.beforeFormula === undefined
                ? ''
                : ' · ' +
                  (cell.beforeFormula ? 'formula' : 'literal') +
                  ' → ' +
                  (cell.afterFormula ? 'formula' : 'literal');
            rows.push(`  ${displayText(cell.column)}${address} · ${change}${kind} (truncated)`);
            continue;
          }
          rows.push(
            `  ${displayText(cell.column)}${address} · ${value(cell.before, cell.beforeType, cell.beforeFormula)} → ${value(cell.after, cell.afterType, cell.afterFormula)}` +
              (cell.truncated ? ' (truncated)' : '')
          );
        }
        if (e.omittedCells) rows.push('  ' + e.omittedCells + ' more changed cells');
      } else rows.push(`- ${label(key, e)} · ${formatSourceLocation(e.location)}`);
    }
    if (counts[kind] > examples[kind].length)
      rows.push('  ' + (counts[kind] - examples[kind].length) + ' more records');
  }
  if (
    counts.added ||
    counts.removed ||
    counts.changed > examples.changed.length ||
    examples.changed.some(
      (e) => e.keyTruncated || e.omittedCells || e.cells.some((c) => c.truncated)
    )
  )
    rows.push('', 'Use --jsonl for every changed cell and full added or removed rows.');
  return rows.join('\n');
}
