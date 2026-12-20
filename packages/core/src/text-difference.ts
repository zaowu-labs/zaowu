export interface TextSpan {
  /** One-based position and length in Unicode code points of the source. */
  start: number;
  count: number;
  /** Up to 64 code points beginning at start. */
  text: string;
}

export interface TextDifference {
  before: TextSpan;
  after: TextSpan;
}

const horizontal = (value: string) => value === ' ' || value === '\t';

function remaining(text: string, ignoreSpace: boolean) {
  let left = 0,
    right = text.length;
  if (ignoreSpace) {
    while (horizontal(text[left])) left++;
    while (right > left && horizontal(text[right - 1])) right--;
  }
  return { text, left, right, start: left + 1 };
}

type Region = ReturnType<typeof remaining>;

// Keep offsets in the original spelling. Collapsing a run for comparison
// must still advance the source position by every space or tab in the run.
function advance(r: Region, space: boolean) {
  do {
    r.left += r.text.codePointAt(r.left)! > 0xffff ? 2 : 1;
    r.start++;
  } while (space && r.left < r.right && horizontal(r.text[r.left]));
}

function last(r: Region) {
  const index = r.right - 1;
  return index > r.left && r.text.codePointAt(index - 1)! > 0xffff ? index - 1 : index;
}

function retreat(r: Region, end: number, space: boolean) {
  r.right = end;
  if (space) while (r.right > r.left && horizontal(r.text[r.right - 1])) r.right--;
}

function span(r: Region): TextSpan {
  let count = 0,
    end = r.left;
  for (let i = r.left; i < r.right; ) {
    i += r.text.codePointAt(i)! > 0xffff ? 2 : 1;
    if (++count <= 64) end = i;
  }
  return { start: r.start, count, text: r.text.slice(r.left, end) };
}

// Longest equal prefix followed by a non-overlapping equal suffix. Linear
// work, constant auxiliary space, including multi-megabyte single lines.
export function textDifference(
  before: string,
  after: string,
  ignoreSpaceChange = false
): TextDifference | undefined {
  if (before === after) return;
  const a = remaining(before, ignoreSpaceChange),
    b = remaining(after, ignoreSpaceChange);
  while (a.left < a.right && b.left < b.right) {
    const space = ignoreSpaceChange && horizontal(before[a.left]) && horizontal(after[b.left]);
    if (!space && before.codePointAt(a.left) !== after.codePointAt(b.left)) break;
    advance(a, space);
    advance(b, space);
  }
  if (a.left === a.right && b.left === b.right) return;
  while (a.left < a.right && b.left < b.right) {
    const x = last(a),
      y = last(b);
    const space = ignoreSpaceChange && horizontal(before[x]) && horizontal(after[y]);
    if (!space && before.codePointAt(x) !== after.codePointAt(y)) break;
    retreat(a, x, space);
    retreat(b, y, space);
  }
  return { before: span(a), after: span(b) };
}
