import { ZaoWuError } from '@zaowu-labs/core';

export interface Segment {
  at: number;
  start: number;
  end: number;
}
export interface Rules {
  horizontal: Segment[];
  vertical: Segment[];
}
export interface TextRun {
  x: number;
  y: number;
  width: number;
  height: number;
  rotated?: boolean;
  text: string;
}
type Matrix = number[];
type Pdf = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

export function oversizedGrid(): never {
  throw new ZaoWuError({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
    message: 'PDF page or grid is too complex.',
    why: 'Table extraction limits page count, drawing operations, text runs and grid intersections.',
    fix: 'Split the PDF into smaller page ranges or export the table as a spreadsheet.',
  });
}

// PDF.js legacy 5.4.296 packs subpaths as move, line, cubic and close.
// Keep this version-specific adapter separate from the grid reconstruction.
function stroke(path: ArrayLike<number>, m: Matrix, rules: Rules) {
  const point = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let cursor: number[] | undefined, origin: number[] | undefined;
  for (let i = 0; i < path.length; ) {
    const op = path[i++];
    if (op === 0) {
      cursor = origin = point(path[i++], path[i++]);
      continue;
    }
    if (op === 2) {
      i += 4;
      cursor = point(path[i++], path[i++]);
      continue;
    }
    if (!cursor || !origin || (op !== 1 && op !== 3)) return;
    const next = op === 3 ? origin : point(path[i++], path[i++]);
    const [x, y] = cursor,
      [u, v] = next;
    if (Math.abs(y - v) < 0.25 && Math.abs(x - u) > 2)
      rules.horizontal.push({ at: y, start: Math.min(x, u), end: Math.max(x, u) });
    if (Math.abs(x - u) < 0.25 && Math.abs(y - v) > 2)
      rules.vertical.push({ at: x, start: Math.min(y, v), end: Math.max(y, v) });
    cursor = next;
    if (rules.horizontal.length + rules.vertical.length > 10000) oversizedGrid();
  }
}

// Some writers paint narrow rectangles instead of stroking a line.
// Recognize only closed axis-aligned rectangles, never a generic path's
// bounding box. Treat the centerline as the rule so it cannot form a sliver.
function filledRules(path: ArrayLike<number>, m: Matrix, rules: Rules) {
  if (path.length % 13 !== 0) return;
  for (let i = 0; i < path.length; i += 13) {
    if (
      path[i] !== 0 ||
      path[i + 3] !== 1 ||
      path[i + 6] !== 1 ||
      path[i + 9] !== 1 ||
      path[i + 12] !== 3
    )
      continue;
    const [x, y, u, v] = [path[i + 1], path[i + 2], path[i + 7], path[i + 8]];
    if (path[i + 4] !== u || path[i + 5] !== y || path[i + 10] !== x || path[i + 11] !== v)
      continue;
    const dx = Math.abs(u - x) * Math.hypot(m[0], m[1]);
    const dy = Math.abs(v - y) * Math.hypot(m[2], m[3]);
    if (Math.min(dx, dy) <= 0 || Math.min(dx, dy) > 1.5 || Math.max(dx, dy) < 5) continue;
    if (dx < dy) stroke([0, (x + u) / 2, y, 1, (x + u) / 2, v], m, rules);
    else stroke([0, x, (y + v) / 2, 1, u, (y + v) / 2], m, rules);
  }
}

export function gridRules(
  pdf: Pdf,
  ops: { fnArray: number[]; argsArray: unknown[][] },
  viewport: Matrix
): Rules {
  const { OPS, Util } = pdf;
  const rules: Rules = { horizontal: [], vertical: [] };
  const stack: Matrix[] = [];
  let m = viewport;
  let budget = 500000;
  if (ops.fnArray.length > 200000) oversizedGrid();
  for (let i = 0; i < ops.fnArray.length; i++) {
    const kind = ops.fnArray[i],
      args = ops.argsArray[i];
    if (kind === OPS.save || kind === OPS.paintFormXObjectBegin) {
      stack.push(m);
      if (kind === OPS.paintFormXObjectBegin && Array.isArray(args?.[0]))
        m = Util.transform(m, args[0]);
    } else if (kind === OPS.restore || kind === OPS.paintFormXObjectEnd)
      m = stack.pop() ?? viewport;
    else if (kind === OPS.transform) m = Util.transform(m, args as number[]);
    else if (
      kind === OPS.constructPath &&
      [
        OPS.stroke,
        OPS.closeStroke,
        OPS.fillStroke,
        OPS.eoFillStroke,
        OPS.fill,
        OPS.eoFill,
      ].includes(args[0] as number)
    ) {
      const paths = args[1];
      if (!Array.isArray(paths)) continue;
      for (const path of paths) {
        if (!path || typeof path.length !== 'number') continue;
        budget -= path.length;
        if (budget < 0) oversizedGrid();
        if (args[0] === OPS.fill || args[0] === OPS.eoFill) filledRules(path, m, rules);
        else stroke(path, m, rules);
      }
    }
  }
  return rules;
}
