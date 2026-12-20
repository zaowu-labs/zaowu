import { resolveTableHeaders } from './header-names.js';
import type { CellRegion } from './merged-cells.js';

interface HeaderProjection {
  grid: readonly (readonly string[])[];
  origin: { row: number; column: number };
  regions: Iterable<CellRegion, unknown, unknown>;
  budget: { remaining: number };
  hasStoredValue?: (row: number, column: number) => boolean;
  reject: (
    reason: 'bounds' | 'conflict' | 'crossing' | 'names',
    region?: CellRegion,
    repeatedColumn?: number
  ) => never;
  tooLarge: () => never;
}

// Project labels without modifying the cell grid or treating ordinary blanks
// as continuations. Each covered cell is visited at most once before rejection.
export function projectHeaderLabels(input: HeaderProjection): string[] {
  const { grid, origin, regions, budget, reject } = input;
  const width = grid[0]?.length ?? 0;
  if (!width || grid.some((row) => row.length !== width)) reject('bounds');
  if (grid.length * width > 2_000_000) input.tooLarge();
  const occupied = new Uint8Array(grid.length * width);
  const widths = new Map<number, number>();
  for (const region of regions) {
    const { row, column, rowSpan, columnSpan } = region;
    const y = row - origin.row,
      x = column - origin.column;
    if (y >= grid.length) continue;
    if (
      ![row, column, rowSpan, columnSpan].every((n) => Number.isSafeInteger(n) && n >= 1) ||
      x < 0 ||
      y < 0 ||
      x + columnSpan > width
    )
      reject('bounds', region);
    if (y + rowSpan > grid.length) reject('crossing', region);
    for (let r = y; r < y + rowSpan; r++) {
      for (let c = x; c < x + columnSpan; c++) {
        const offset = r * width + c;
        if (
          occupied[offset] ||
          ((r !== y || c !== x) &&
            (grid[r][c].trim() || input.hasStoredValue?.(origin.row + r, origin.column + c)))
        )
          reject('conflict', region);
        occupied[offset] = 1;
      }
    }
    if (columnSpan > 1) widths.set(y * width + x, columnSpan);
  }
  const labels = Array.from({ length: width }, () => [] as string[]);
  for (const [y, line] of grid.entries()) {
    for (const [x, raw] of line.entries()) {
      const name = raw.trim();
      if (!name) continue;
      const span = widths.get(y * width + x) ?? 1;
      for (let c = x; c < x + span; c++) {
        budget.remaining -= name.length + (labels[c].length ? 3 : 0);
        if (budget.remaining < 0) input.tooLarge();
        labels[c].push(name);
      }
    }
  }
  const headers = labels.map((parts) => parts.join(' / '));
  const issue = resolveTableHeaders(headers, origin.column).headerAdjustments?.[0];
  if (issue)
    reject(
      'names',
      { row: origin.row, column: issue.column, rowSpan: grid.length, columnSpan: 1 },
      issue.reason === 'duplicate' ? issue.keptColumn : undefined
    );
  return headers;
}
