import { decimalCorrelation, decimalMean, fencePosition } from './decimal-moments.js';

export interface Distribution {
  sampleStandardDeviation?: number | null;
  column: string;
  q1: number;
  median: number;
  q3: number;
  outlierCount: number;
  outlierRecords: number[];
  invalidRecords: number[];
}

export const RECORD_LIMIT = 10;

// Interpolate at (n-1)p. At a quartile the weight is an integer number
// of quarters, so the coefficients can stay exact until output.
function quartileTerms(sorted: number[], quarter: 1 | 2 | 3) {
  const position = (sorted.length - 1) * quarter;
  const start = Math.floor(position / 4),
    extra = position % 4;
  return Array.from({ length: 4 }, (_, i) => sorted[start + Number(i < extra)]);
}

// Compare exact fences only at the two transitions in the sorted data.
// The caller can then recover the original record order in one linear pass.
function firstAt(sorted: number[], side: (x: number) => number, target: number) {
  let low = 0,
    high = sorted.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (side(sorted[mid]) < target) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function distribution(
  column: string,
  numbers: number[],
  records: number[],
  invalidRecords: number[]
): Distribution {
  const sorted = numbers.slice().sort((a, b) => a - b);
  const lower = quartileTerms(sorted, 1),
    upper = quartileTerms(sorted, 3);
  const q1 = decimalMean(lower),
    median = decimalMean(quartileTerms(sorted, 2)),
    q3 = decimalMean(upper);
  const outlierRecords: number[] = [];
  let outlierCount = 0;
  if (numbers.length >= 4) {
    const side = fencePosition(lower, upper);
    const first = sorted[firstAt(sorted, side, 0)];
    const last = sorted[firstAt(sorted, side, 1) - 1];
    for (const [index, value] of numbers.entries()) {
      if (value >= first && value <= last) continue;
      outlierCount++;
      if (outlierRecords.length < RECORD_LIMIT) outlierRecords.push(records[index]);
    }
  }
  return { column, q1, median, q3, outlierCount, outlierRecords, invalidRecords };
}

export function pearson(xs: number[], ys: number[]) {
  if (xs.length < 3) return { coefficient: null, reason: 'insufficient' as const };
  const coefficient = decimalCorrelation(xs, ys);
  return coefficient === null ? { coefficient, reason: 'constant' as const } : { coefficient };
}

// Doubled midranks avoid half-integers. Correlation is scale invariant.
function ranks(values: number[]) {
  const indices = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const result = new Array<number>(values.length);
  for (let i = 0; i < indices.length; ) {
    let end = i + 1;
    while (end < indices.length && values[indices[i]] === values[indices[end]]) end++;
    const rank = i + 1 + end;
    while (i < end) result[indices[i++]] = rank;
  }
  return result;
}

export function correlations(xs: number[], ys: number[]) {
  const result = pearson(xs, ys);
  return {
    ...result,
    rankCoefficient: result.coefficient === null ? null : decimalCorrelation(ranks(xs), ranks(ys)),
  };
}
