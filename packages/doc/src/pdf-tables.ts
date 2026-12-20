import { alignedTables } from './pdf-alignment.js';
import { withPdfRuntime } from './pdf-runtime.js';
import { invalidTable, type TableCollector } from './table-grid.js';
import { components, lattice, type Region } from './pdf-lattice.js';
import { gridRules, oversizedGrid, type TextRun, type Rules } from './pdf-lines.js';

function position(axis: number[], coord: number) {
  if (coord < axis[0] || coord >= axis[axis.length - 1]) return -1;
  let lo = 0,
    hi = axis.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (axis[mid] <= coord) lo = mid;
    else hi = mid;
  }
  return lo;
}

function collectText(runs: TextRun[]) {
  const lines: TextRun[][] = [];
  for (const run of runs.sort((a, b) => a.y - b.y)) {
    const last = lines.at(-1);
    if (!last || run.y - last[0].y > Math.max(1, run.height * 0.35)) lines.push([run]);
    else last.push(run);
  }
  return lines
    .map((line) => {
      let text = '',
        right = Infinity;
      for (const run of line.sort((a, b) => a.x - b.x)) {
        if (run.x - right > run.height * 0.18 && !/\s$/.test(text)) text += ' ';
        text += run.text;
        right = run.x + run.width;
      }
      return text.trim();
    })
    .join('\n');
}

export function collectPage(page: number, rules: Rules, runs: TextRun[], tables: TableCollector) {
  const groups = components(rules);
  if (groups.length > 200 || runs.length * groups.length > 2_000_000) oversizedGrid();
  const assigned = new Set<TextRun>();
  const blocks: { left: number; top: number; write: () => void }[] = [];
  let remaining = 500000;
  for (const group of groups) {
    const cells = lattice(group);
    if (!cells) continue;
    const { xs, ys, grid } = cells;
    const content = new Map<Region, TextRun[]>();
    for (const run of runs) {
      const row = position(ys, run.y - run.height * 0.3);
      const column = position(xs, run.x + run.width / 2);
      if (row < 0 || column < 0) continue;
      if (run.rotated)
        invalidTable(
          'Rotated text in a table on page ' +
            page +
            ' cannot be assigned to horizontal cells safely.'
        );
      const region = grid[row][column];
      if (
        assigned.has(run) ||
        run.x < xs[region.column] - 1 ||
        run.x + run.width > xs[region.column + region.width] + 1
      )
        invalidTable(
          'Text on PDF page ' + page + ' crosses a cell border or belongs to overlapping grids.'
        );
      assigned.add(run);
      const parts = content.get(region) ?? [];
      parts.push(run);
      content.set(region, parts);
    }
    if (!content.size) continue;
    remaining -= grid.length * grid[0].length;
    if (remaining < 0) oversizedGrid();
    blocks.push({
      left: xs[0],
      top: ys[0],
      write: () => {
        tables.begin(undefined, page);
        for (const [r, row] of grid.entries()) {
          tables.row();
          for (const [c, region] of row.entries()) {
            if (region.column !== c || region.row !== r) continue;
            tables.cell({
              width: region.width,
              height: region.height,
              text: collectText(content.get(region) ?? []),
            });
          }
        }
        tables.end();
      },
    });
  }
  if (tables.borderless) {
    for (const { rows, left, top } of alignedTables(runs.filter((r) => !assigned.has(r)))) {
      blocks.push({
        left,
        top,
        write: () => {
          tables.begin(undefined, page, true);
          for (const row of rows) {
            tables.row();
            for (const text of row) tables.cell({ text });
          }
          tables.end();
        },
      });
    }
  }
  for (const block of blocks.sort((a, b) => a.top - b.top || a.left - b.left)) block.write();
}

export const extractPdfTables = (buffer: Buffer, tables: TableCollector) =>
  withPdfRuntime(
    () => import('pdfjs-dist/legacy/build/pdf.mjs'),
    async (pdf) => {
      const task = pdf.getDocument({
        data: new Uint8Array(buffer),
        verbosity: 0,
        isEvalSupported: false,
        useWorkerFetch: false,
        disableFontFace: true,
        maxImageSize: 0,
      });
      try {
        const doc = await task.promise;
        if (doc.numPages > 100) oversizedGrid();
        let remaining = 2_000_000;
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          try {
            const view = page.getViewport({ scale: 1 });
            const rules = gridRules(pdf, await page.getOperatorList(), view.transform);
            if (!tables.borderless && (!rules.horizontal.length || !rules.vertical.length))
              continue;
            const runs: TextRun[] = [];
            for (const item of (await page.getTextContent()).items) {
              if (!('str' in item) || !item.str.trim()) continue;
              remaining -= item.str.length;
              if (remaining < 0 || runs.length >= 100000) oversizedGrid();
              const [a, b, , , x, y] = pdf.Util.transform(view.transform, item.transform);
              const rotated = Math.abs(b) > 0.01 || a <= 0;
              const height = item.height * view.scale,
                width = item.width * view.scale;
              if (rotated) {
                // Check the run's visual midpoint. A vertical margin note
                // outside every candidate grid should not block other tables.
                const angle = Math.atan2(b, a);
                runs.push({
                  x: x + (Math.cos(angle) * width) / 2,
                  y: y + (Math.sin(angle) * width) / 2,
                  height: 0,
                  width: 0,
                  text: item.str,
                  rotated,
                });
              } else runs.push({ x, y, height, width, text: item.str });
            }
            collectPage(n, rules, runs, tables);
          } finally {
            page.cleanup();
          }
        }
      } finally {
        await task.destroy();
      }
    }
  );
