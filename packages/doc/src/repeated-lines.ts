// An exact fallback when repeated lines leave too many competing paths
// for either a sparse match list or a short edit frontier. One bit per
// column records where the common-subsequence length increases by one.
const blockSize = 512;
const cellLimit = 1_500_000_000;
const maskLimit = 100_000_000;

export function matchRepeatedLines(
  matches: Int32Array,
  left: number[],
  right: number[],
  a: string[],
  b: string[]
): boolean {
  if (left.length * right.length > cellLimit) return false;
  // Use the shorter axis for bit vectors. Bound the total size of the
  // symbol masks independently of the number of rows in a checkpoint.
  const swap = left.length < right.length;
  const rows = swap ? right : left,
    cols = swap ? left : right;
  const x = swap ? b : a,
    y = swap ? a : b;
  const masks = new Map<string, bigint>();
  for (let j = 0; j < cols.length; j++) {
    const symbol = y[cols[j]];
    masks.set(symbol, (masks.get(symbol) ?? 0n) | (1n << BigInt(j)));
    if (masks.size * cols.length > maskLimit) return false;
  }
  function advance(prior: bigint, i: number) {
    // In each interval between two previous increases, keep the first
    // eligible match or the old endpoint. Subtraction propagates a borrow
    // from each interval start to its first set bit.
    const candidates = prior | (masks.get(x[rows[i]]) ?? 0n);
    const starts = (prior << 1n) | 1n;
    return candidates & ~(candidates - starts);
  }
  // Store only block starts. Reconstruct one block at a time on the
  // backward traversal. No full line-by-line matrix is retained.
  const checkpoints: bigint[] = [];
  let state = 0n;
  for (let i = 0; i < rows.length; i++) {
    if (i % blockSize === 0) checkpoints.push(state);
    state = advance(state, i);
  }
  const block: bigint[] = [];
  let j = cols.length - 1;
  let bit = 1n << BigInt(j);
  for (let k = checkpoints.length - 1; k >= 0 && j >= 0; k--) {
    state = checkpoints[k];
    const start = k * blockSize,
      end = Math.min(start + blockSize, rows.length);
    for (let i = start; i < end; i++) {
      state = advance(state, i);
      block[i - start] = state;
    }
    let i = end - 1;
    while (i >= start && j >= 0) {
      const same = x[rows[i]] === y[cols[j]];
      if (same) {
        if (swap) matches[cols[j]] = rows[i];
        else matches[rows[i]] = cols[j];
      }
      // Without an increase in this column, skipping it is optimal.
      // Otherwise a mismatch must have inherited the previous row.
      const increase = Boolean(block[i - start] & bit);
      if (same || !increase) {
        j--;
        bit >>= 1n;
      }
      if (same || increase) i--;
    }
  }
  return true;
}
