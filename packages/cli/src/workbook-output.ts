import type { CellEvidence, TableSourceInfo } from '@zaowu-labs/data';
import { displayCell, displayExample } from './sample-output.js';

export function cellNotes(evidence?: CellEvidence, expressions = false) {
  if (!evidence) return [];
  const { formulas, uncached, errors, examples } = evidence;
  const cells = examples.map(({ address, kind }) => address + ' ' + kind).join(', ');
  const lines = [
    `Formulas ${formulas} · no saved result ${uncached} · errors ${errors} · ${cells}`,
  ];
  if (!expressions) {
    if (uncached || errors)
      lines.push(
        'Unavailable cells are treated as missing. Check these cells before using the results.'
      );
    if (formulas)
      lines.push(
        'Saved formula results may be stale. Recalculate and save the workbook to refresh them.'
      );
  }
  return lines;
}

export function headerNotes(range?: string, revision = false) {
  const option = revision ? '--against-header-rows' : '--header-rows';
  return range
    ? [
        `Merged heading at ${range}. Using one header row. Check the first record and use ${option} 2 for two levels.`,
      ]
    : [];
}

export function tableNotes(table: TableSourceInfo, selected?: ReadonlySet<string>) {
  const sheet = table.sheetName
    ? [
        `Sheet: ${displayCell(table.sheetName)} (${table.cellMode === 'display' ? 'formatted text' : 'stored values'})`,
        ...(table.headerRows
          ? ['Header rows: ' + table.headerRows + ' · combined names use " / "']
          : []),
        ...headerNotes(table.mergedHeader),
        ...cellNotes(table.cellEvidence),
      ]
    : [];
  const adjusted = table.headerAdjustments;
  if (!adjusted?.length) return sheet;
  // Show adjustments affecting named selections before unrelated corrections.
  const relevant = (entry: (typeof adjusted)[number]) =>
    selected?.has(entry.name) || (entry.reason === 'duplicate' && selected?.has(entry.original));
  const ordered = selected?.size
    ? [...adjusted.filter(relevant), ...adjusted.filter((entry) => !relevant(entry))]
    : adjusted;
  const notes = ordered.slice(0, 6).map((item) => {
    const reason =
      item.reason === 'blank'
        ? 'blank header'
        : `${displayExample(item.original)} kept by column ${item.keptColumn}`;
    return `- Column ${item.column} → ${displayExample(item.name)} (${reason})`;
  });
  if (adjusted.length > notes.length)
    notes.push(`- ${adjusted.length - notes.length} more. See --json for the complete list.`);
  return [
    ...sheet,
    `Assigned ${adjusted.length} column name${adjusted.length === 1 ? '' : 's'}. Check these before selecting columns.`,
    ...notes,
  ];
}
