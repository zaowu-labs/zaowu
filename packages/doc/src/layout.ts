export type ReadingOrder = 'auto' | 'columns' | 'rows';
export interface RecognitionBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}
export interface ScanLine extends RecognitionBox {
  line: number;
}
export interface ScanPage {
  page: number;
  order: 'rows' | 'columns';
  lines: ScanLine[];
}
const center = (box: RecognitionBox) => box.y + box.height / 2;
const rows = (boxes: RecognitionBox[]) => {
  const groups: RecognitionBox[][] = [];
  for (const b of boxes.slice().sort((a, b) => center(a) - center(b) || a.x - b.x)) {
    const previous = groups.at(-1);
    if (
      previous &&
      Math.abs(center(b) - center(previous[0])) <= 0.48 * Math.min(b.height, previous[0].height)
    )
      previous.push(b);
    else groups.push([b]);
  }
  return groups.map((group) => group.sort((a, b) => a.x - b.x));
};
function joinRow(group: RecognitionBox[]): RecognitionBox {
  const x = Math.min(...group.map((b) => b.x)),
    y = Math.min(...group.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...group.map((b) => b.x + b.width)) - x,
    height: Math.max(...group.map((b) => b.y + b.height)) - y,
    confidence: Math.min(...group.map((b) => b.confidence)),
    text: group.map((b) => b.text).join('\t'),
  };
}

// Look for a persistent gutter between overlapping text columns. Full-width
// headings and footers divide the page into independent reading bands.
export function orderPage(boxes: RecognitionBox[], mode: ReadingOrder) {
  const aligned = rows(boxes);
  const asRows = () => ({ order: 'rows' as const, lines: aligned.map(joinRow) });
  if (mode === 'rows' || boxes.length < 2) return asRows();
  if (
    mode === 'auto' &&
    aligned.filter((row) => row.length > 1 && row.some((b) => /^[\d.,%+\s-]+$/u.test(b.text)))
      .length >= 2
  )
    return asRows();
  let cut = 0.5,
    best = -Infinity;
  for (let i = 30; i <= 70; i++) {
    const p = i / 100;
    let left = 0,
      right = 0,
      spans = 0;
    for (const box of boxes) {
      if (box.x + box.width <= p - 0.012) left++;
      else if (box.x >= p + 0.012) right++;
      else spans++;
    }
    const score = Math.min(left, right) - 2 * spans - Math.abs(p - 0.5);
    if (score > best) {
      cut = p;
      best = score;
    }
  }
  const left = boxes.filter((b) => b.x + b.width <= cut - 0.012);
  const right = boxes.filter((b) => b.x >= cut + 0.012);
  const spans = boxes.filter((b) => b.x + b.width > cut - 0.012 && b.x < cut + 0.012);
  const overlaps = (a: RecognitionBox[], b: RecognitionBox[]) =>
    Math.max(...a.map(center)) >= Math.min(...b.map(center));
  if (
    !left.length ||
    !right.length ||
    (mode === 'auto' &&
      (Math.min(left.length, right.length) < 2 ||
        spans.length > boxes.length / 3 ||
        !overlaps(left, right) ||
        !overlaps(right, left)))
  )
    return asRows();
  const lines: RecognitionBox[] = [];
  const columns = [left, right].map((side) => rows(side).map(joinRow));
  const flush = (until: number) => {
    for (const column of columns)
      while (column.length && center(column[0]) < until) lines.push(column.shift()!);
  };
  for (const header of rows(spans).map(joinRow)) {
    flush(center(header));
    lines.push(header);
  }
  flush(Infinity);
  return { order: 'columns' as const, lines };
}
