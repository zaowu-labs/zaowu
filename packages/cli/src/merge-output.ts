import type { MergeEvidence } from '@zaowu-labs/core';
import { displayCell } from './sample-output.js';

export function mergeNotes(evidence?: MergeEvidence) {
  if (!evidence) return [];
  const { regions, first, filledColumn, filledRecords, unfilledGroup } = evidence;
  const lines: string[] = [];
  if (first) {
    const source = first.table ? 'table ' + first.table : 'sheet';
    lines.push(
      `Merged regions in source data: ${regions} · first at ${source} row ${first.row}, column ${first.column} (${first.rowSpan} × ${first.columnSpan})`
    );
  }
  if (filledColumn)
    lines.push(
      `Repeated merged labels in ${displayCell(filledColumn)} · ${filledRecords} ${filledRecords === 1 ? 'record' : 'records'}`
    );
  if (unfilledGroup) {
    const name = displayCell(unfilledGroup);
    lines.push(
      `Warning: ${name} contains merged labels. Rows with blank labels are excluded from group averages.`,
      filledColumn
        ? 'Only one label can be repeated. Expand the other labels in a copy before grouping.'
        : /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u.test(unfilledGroup)
          ? `If these rows belong together, rerun with --fill-merged ${name}.`
          : 'If these rows belong together, pass the group header as one argument to --fill-merged.'
    );
  } else if (regions && !filledColumn) {
    lines.push('Using original cells. Shared values were not repeated.');
  }
  return lines;
}
