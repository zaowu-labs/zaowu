import { invalidTable, largeTable } from './table-grid.js';
import { oversizedGrid, type Rules, type Segment } from './pdf-lines.js';

const epsilon = 0.8;
const covers = (s: Segment, x: number) => x >= s.start - epsilon && x <= s.end + epsilon;

// PDF drawing engines can stroke a shared edge twice or one cell at a time.
function coalesce(lines: Segment[]) {
  const levels: Segment[][] = [];
  for (const line of lines.sort((a, b) => a.at - b.at)) {
    const last = levels.at(-1);
    if (!last || line.at - last[0].at > epsilon) levels.push([line]);
    else last.push(line);
  }
  return levels.flatMap((group) => {
    const at = group[0].at;
    const result: Segment[] = [];
    for (const { start, end } of group.sort((a, b) => a.start - b.start)) {
      const prev = result.at(-1);
      if (prev && start <= prev.end + epsilon) prev.end = Math.max(prev.end, end);
      else result.push({ at, start, end });
    }
    return result;
  });
}

// Connected strokes separate neighboring tables even if the column or row
// coordinates line up. Isolated underlines and page frames cannot form a grid.
export function components(rules: Rules) {
  const h = coalesce(rules.horizontal),
    v = coalesce(rules.vertical);
  if (h.length * v.length > 2_000_000) oversizedGrid();
  const parent = Array.from({ length: h.length + v.length }, (_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (const [i, a] of h.entries()) {
    for (const [j, b] of v.entries()) {
      if (covers(a, b.at) && covers(b, a.at)) parent[root(j + h.length)] = root(i);
    }
  }
  const groups = new Map<number, Rules>();
  for (const [i, line] of [...h, ...v].entries()) {
    const key = root(i);
    const group = groups.get(key) ?? { horizontal: [], vertical: [] };
    (i < h.length ? group.horizontal : group.vertical).push(line);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter((g) => g.horizontal.length >= 3 && g.vertical.length >= 3)
    .sort((a, b) => a.horizontal[0].at - b.horizontal[0].at || a.vertical[0].at - b.vertical[0].at);
}

function walls(lines: Segment[], across: number[]) {
  const borders = new Map<number, Uint8Array>();
  for (const line of lines) {
    const marks = borders.get(line.at) ?? new Uint8Array(across.length - 1);
    for (let i = 0; i < marks.length; i++)
      if (covers(line, across[i]) && covers(line, across[i + 1])) marks[i] = 1;
    borders.set(line.at, marks);
  }
  return [...borders.values()];
}

export interface Region {
  row: number;
  column: number;
  height: number;
  width: number;
}
export function lattice({ horizontal, vertical }: Rules) {
  const xs = [...new Set(vertical.map((s) => s.at))],
    ys = [...new Set(horizontal.map((s) => s.at))];
  const rows = ys.length - 1,
    cols = xs.length - 1;
  if (cols < 2 || rows < 2) return;
  if (cols > 1024 || rows * cols > 500000) largeTable();
  const h = walls(horizontal, xs),
    v = walls(vertical, ys);
  if ([h[0], h[rows], v[0], v[cols]].some((edge) => edge.includes(0))) return;
  const grid: Region[][] = Array.from({ length: rows }, () => []);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < cols; column++) {
      if (grid[row][column]) continue;
      let end = column + 1,
        bottom = row + 1;
      while (!v[end][row]) end++;
      while (!h[bottom][column]) bottom++;
      const region = { row, column, width: end - column, height: bottom - row };
      for (let r = row; r < bottom; r++)
        for (let c = column; c < end; c++) {
          if (
            grid[r][c] ||
            !!v[c][r] !== (c === column) ||
            !!h[r][c] !== (r === row) ||
            !v[end][r] ||
            !h[bottom][c]
          )
            invalidTable('The visible PDF rules do not enclose rectangular cells.');
          grid[r][c] = region;
        }
    }
  }
  return { xs, ys, grid };
}
