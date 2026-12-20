import { oversizedGrid, type TextRun } from './pdf-lines.js';

interface AlignedTable {
  top: number;
  left: number;
  rows: string[][];
}
const right = (r: TextRun) => r.x + r.width;
const numeric = /^[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?%?$/;

// Join neighboring glyphs and words before looking for column gutters.
// Retain the original coordinates so a short row cannot shift cells left.
function joinWords(line: TextRun[]) {
  const cells: TextRun[] = [];
  for (const part of line.sort((a, b) => a.x - b.x)) {
    const previous = cells.at(-1);
    if (!previous) {
      cells.push({ ...part });
      continue;
    }
    const gap = part.x - right(previous);
    const em = Math.min(previous.height, part.height);
    if (gap < -Math.max(1, em * 0.2)) return [];
    if (gap >= Math.max(em * 0.85, 5)) {
      cells.push({ ...part });
      continue;
    }
    previous.width = right(part) - previous.x;
    previous.text += (gap > em * 0.15 ? ' ' : '') + part.text;
  }
  return cells;
}

function baselines(runs: TextRun[]) {
  const lines: TextRun[][] = [];
  for (const run of runs.slice().sort((a, b) => a.y - b.y)) {
    const prior = lines.at(-1);
    if (!prior || run.y - prior[0].y > Math.max(1, prior[0].height * 0.28)) lines.push([run]);
    else prior.push(run);
  }
  return lines.map((parts) => (parts.some((r) => r.rotated) ? [] : joinWords(parts)));
}

const center = (cell: TextRun) => cell.x + cell.width / 2;
function stableAxis(cells: TextRun[], tolerance: number) {
  return [(r: TextRun) => r.x, right, center].some((axis) => {
    let min = Infinity,
      max = -Infinity;
    for (const cell of cells) {
      min = Math.min(min, axis(cell));
      max = Math.max(max, axis(cell));
      if (max - min > tolerance) return false;
    }
    return true;
  });
}

// The headings anchor each column. Reject ambiguous overlaps instead of
// guessing from row length. Never extrapolate across a missing heading.
function inferBlock([header, ...body]: TextRun[][]): AlignedTable | undefined {
  if (
    body.length < 2 ||
    header.length < 2 ||
    header.length > 64 ||
    !header.every((c) => /\p{L}/u.test(c.text)) ||
    new Set(header.map((c) => c.text)).size !== header.length
  )
    return;
  if (header.length * (1 + body.length) > 500000) oversizedGrid();
  const em = header[0].height;
  const columns = header.map(() => [] as TextRun[]);
  const rows = [header.map((c) => c.text)];
  for (const line of body) {
    const values = header.map(() => '');
    let previous = -1;
    for (const cell of line) {
      const candidates = header.filter(
        (h) => cell.x <= right(h) + em * 0.2 && right(cell) >= h.x - em * 0.2
      );
      if (candidates.length !== 1) return;
      const index = header.indexOf(candidates[0]);
      if (index <= previous) return;
      previous = index;
      columns[index].push(cell);
      values[index] = cell.text;
    }
    rows.push(values);
  }
  let quantitative = false;
  let boundary = -Infinity;
  for (const [i, column] of columns.entries()) {
    if (column.length < 2 || !stableAxis(column, Math.max(2, em * 0.3))) return;
    // Non-overlapping bands across all rows, including the headings.
    let max = right(header[i]),
      min = header[i].x,
      values = 0;
    for (const cell of column) {
      min = Math.min(min, cell.x);
      max = Math.max(max, right(cell));
      if (numeric.test(cell.text)) values++;
    }
    if (min - boundary < em * 0.4) return;
    boundary = max;
    if (values >= 2 && values * 2 >= column.length) quantitative = true;
  }
  if (!quantitative) return;
  return { top: header[0].y - em, left: header[0].x, rows };
}

export function alignedTables(runs: TextRun[]) {
  const results: AlignedTable[] = [];
  let block: TextRun[][] = [];
  function finish() {
    if (block.length >= 3) {
      const table = inferBlock(block);
      if (table) results.push(table);
      if (results.length > 200) oversizedGrid();
    }
    block = [];
  }
  const lines = baselines(runs);
  for (const [i, line] of lines.entries()) {
    const previous = block.at(-1)?.[0];
    // A label-only row between two measurements is a missing value,
    // not a page title. Preserve its physical slot if it aligns.
    const next = lines[i + 1];
    const interior =
      previous &&
      next?.length >= 2 &&
      line.length === 1 &&
      next[0].y - line[0].y <= 2.6 * line[0].height;
    if (!line.length || (line.length === 1 && !interior && !numeric.test(line[0].text))) {
      finish();
      continue;
    }
    if (previous && line[0].y - previous.y > 2.6 * Math.max(previous.height, line[0].height))
      finish();
    if (block.length || line.length > 1) block.push(line);
  }
  finish();
  return results;
}
