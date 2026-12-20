export interface CellRegion {
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
}

export interface MergeEvidence {
  regions: number;
  first?: CellRegion & { table?: number };
  filledColumn?: string;
  filledRecords: number;
  unfilledGroup?: string;
}

export interface ColumnSelection {
  labels?: readonly string[];
  keys?: readonly string[];
  independent?: readonly string[];
  group?: string;
  fill?: string;
}

type Issue = 'header' | 'horizontal' | 'independent' | 'label' | 'conflict' | 'bounds';

interface Projection {
  headers: readonly string[];
  rows: string[][];
  // One-based physical position of the first data cell, after all headings.
  origin: { row: number; column: number; table?: number };
  regions: Iterable<CellRegion, unknown, unknown>;
  columns: ColumnSelection;
  evidence: MergeEvidence;
  budget: { remaining: number };
  skipEmptyRows?: boolean;
  // A missing reading in a source record is different from an empty spacer.
  preserveEmptyRow?: (row: number) => boolean;
  // A sheet may have a stored value hidden by formatting or a blank formula result.
  hasStoredValue?: (row: number, column: number) => boolean;
  requireSingleHeader?: boolean;
  reject: (issue: Issue, region: CellRegion) => never;
  tooLarge: () => never;
}

function selected(headers: readonly string[], names: readonly string[] = []) {
  const set = new Set(names);
  const counts = [0];
  for (const [i, name] of headers.entries()) counts.push(counts[i] + Number(set.has(name)));
  return (left: number, right: number) => counts[right] > counts[left];
}

// Never scan the area of a rectangle. Column selections use prefix counts,
// and only the one explicitly chosen vertical label visits individual rows.
export function projectMergedLabels(input: Projection) {
  const { headers, rows, origin, columns, evidence, budget, reject } = input;
  const independent = selected(headers, columns.independent);
  const labels = selected(headers, [...(columns.labels ?? []), ...(columns.keys ?? [])]);
  const fill = columns.fill === undefined ? -1 : headers.indexOf(columns.fill);
  const group = columns.group === undefined ? -1 : headers.indexOf(columns.group);
  const occupied = new Set<number>();
  let result = rows;
  for (const region of input.regions) {
    const { row, column, rowSpan, columnSpan } = region;
    if (rowSpan === 1 && columnSpan === 1) continue;
    if (![row, column, rowSpan, columnSpan].every((n) => Number.isSafeInteger(n) && n >= 1))
      reject('bounds', region);
    const start = row - origin.row;
    const end = start + rowSpan;
    const index = column - origin.column;
    const left = Math.max(0, index);
    const right = Math.min(headers.length, index + columnSpan);
    if (left >= right || start >= rows.length) continue;
    const shared = labels(left, right);
    const measurement = independent(left, right);
    const grouping = left <= group && group < right;
    if (end <= 0) {
      if (input.requireSingleHeader && end === 0 && (shared || measurement || grouping))
        reject('header', region);
      continue;
    }
    if (start < 0) reject('header', region);
    evidence.regions++;
    evidence.first ??= {
      row,
      column,
      rowSpan,
      columnSpan,
      ...(origin.table ? { table: origin.table } : {}),
    };
    const filling = columnSpan === 1 && left === fill;
    if (columnSpan > 1 && (shared || grouping)) reject('horizontal', region);
    if (measurement) reject('independent', region);
    if (shared && !filling) reject('label', region);
    if (!filling) {
      if (grouping) evidence.unfilledGroup = columns.group;
      continue;
    }
    if (end > rows.length) reject('bounds', region);
    const label = rows[start][fill];
    for (let i = start; i < end; i++) {
      if (
        occupied.has(i) ||
        (i > start && (rows[i][fill] || input.hasStoredValue?.(origin.row + i, column)))
      )
        reject('conflict', region);
      occupied.add(i);
      if (i === start || !label) continue;
      if (
        input.skipEmptyRows &&
        !rows[i].some(Boolean) &&
        !input.preserveEmptyRow?.(origin.row + i)
      )
        continue;
      budget.remaining -= label.length;
      if (budget.remaining < 0) input.tooLarge();
      if (result === rows) result = rows.slice();
      result[i] = rows[i].slice();
      result[i][fill] = label;
      evidence.filledRecords++;
    }
  }
  return result;
}
