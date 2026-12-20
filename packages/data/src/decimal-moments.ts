// parseQuantity admits only decimal quantities that round-trip through a
// JS number. Recover their decimal coefficients, then update exact integer
// totals in a common power of ten. Exponents come from finite JS numbers,
// never directly from unbounded input strings.
export function parts(value: number) {
  if (Number.isSafeInteger(value)) return { units: BigInt(value), exponent: 0 };
  const [mantissa, power] = String(value).split('e');
  const point = mantissa.indexOf('.');
  return {
    units: BigInt(mantissa.replace('.', '')),
    exponent: Number(power ?? 0) - (point < 0 ? 0 : mantissa.length - point - 1),
  };
}

export const ten = (n: number) => 10n ** BigInt(n);

// Convert a ratio with a positive denominator to the nearest binary64 value.
// A fixed number of decimal guard digits can erase the last bit of evidence
// on either side of an exact midpoint, even for ordinary-sized averages.
export function divide(value: bigint, by: bigint, exponent = 0) {
  if (value === 0n) return 0;
  const sign = value < 0n ? -1 : 1;
  let n = value < 0n ? -value : value;
  if (exponent < 0) by *= ten(-exponent);
  if (exponent > 0) n *= ten(exponent);
  if (n <= Number.MAX_SAFE_INTEGER && by <= Number.MAX_SAFE_INTEGER)
    return (sign * Number(n)) / Number(by);

  // Find floor(log2(n / by)) without taking logs or rounding the inputs.
  let power = n.toString(2).length - by.toString(2).length;
  const below = power >= 0 ? n < by << BigInt(power) : n << BigInt(-power) < by;
  if (below) power--;
  // Subnormals have constant spacing. The integer significand, including
  // any carry across a power of two, remains exactly representable.
  const step = Math.max(power - 52, -1074);
  if (step < 0) n <<= BigInt(-step);
  else by <<= BigInt(step);
  let units = n / by;
  const twice = (n % by) * 2n;
  if (twice > by || (twice === by && units % 2n === 1n)) units++;
  return sign * Number(units) * 2 ** step;
}

// Do not form an unscaled floating-point variance. It may overflow or
// underflow even for a representable standard deviation.
function deviation(numerator: bigint, denominator: bigint, exponent: number) {
  if (!denominator) return null;
  if (!numerator) return 0;
  const variance = divide(numerator, denominator, 2 * exponent);
  if (Number.isFinite(variance) && variance >= 2 ** -1022) return Math.sqrt(variance);
  const shift = Math.floor((String(numerator).length - String(denominator).length) / 2);
  const root = Math.sqrt(divide(numerator, denominator, -2 * shift));
  const [mantissa, power] = root.toExponential().split('e');
  const value = Number(mantissa + 'e' + (Number(power) + shift + exponent));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function totals(values: number[], detail: boolean, ordered = false) {
  let exponent = 0,
    sum = 0n,
    squares = 0n,
    products = 0n,
    first = 0n,
    last = 0n;
  for (const [index, value] of values.entries()) {
    const part = parts(value);
    if (part.exponent < exponent) {
      const scale = ten(exponent - part.exponent);
      sum *= scale;
      if (detail) squares *= scale * scale;
      if (ordered) {
        products *= scale * scale;
        first *= scale;
        last *= scale;
      }
      exponent = part.exponent;
    }
    const x = part.exponent === exponent ? part.units : part.units * ten(part.exponent - exponent);
    sum += x;
    if (detail) squares += x * x;
    if (ordered) {
      if (!index) first = x;
      else products += x * last;
      last = x;
    }
  }
  return { sum, squares, products, first, last, exponent, n: BigInt(values.length) };
}

export function decimalMean(values: number[]) {
  if (values.length === 1) return values[0];
  const { sum, n, exponent } = totals(values, false);
  return divide(sum, n, exponent);
}

export function moments(values: number[], ordered = false) {
  const { sum, n, squares, first, last, products, exponent } = totals(values, true, ordered);
  const spread = n * squares - sum * sum;
  // Multiply the centered products by n², including each endpoint once.
  const serial =
    ordered && spread !== 0n && n >= 3n
      ? divide(n * n * products + n * sum * (first + last) - (n + 1n) * sum * sum, n * spread)
      : null;
  return {
    average: divide(sum, n, exponent),
    sampleStandardDeviation: deviation(spread, n * (n - 1n), exponent),
    serial,
  };
}

// Keep each axis in its own decimal scale. The scales cancel from r.
// Center integer sums before taking a square root, even when the input
// magnitudes dwarf the variation between consecutive measurements.
export function decimalCorrelation(xs: number[], ys: number[]) {
  const x = totals(xs, true),
    y = totals(ys, true);
  const xx = x.n * x.squares - x.sum * x.sum;
  const yy = y.n * y.squares - y.sum * y.sum;
  if (!xx || !yy) return null;
  let products = 0n;
  for (let i = 0; i < xs.length; i++) {
    const a = parts(xs[i]),
      b = parts(ys[i]);
    const shift = a.exponent - x.exponent + b.exponent - y.exponent;
    products += a.units * b.units * (shift ? ten(shift) : 1n);
  }
  const xy = x.n * products - x.sum * y.sum;
  const magnitude = deviation(xy * xy, xx * yy, 0) ?? 0;
  return xy < 0n ? -magnitude : magnitude;
}

// Each quartile is the mean of four observations (with repeats).
// Compare 8x to 5 × sum(Q1 terms) − 3 × sum(Q3 terms) and vice versa.
// This includes values exactly on a fence even if the quartiles themselves
// are not representable as JS numbers.
export function fencePosition(lower: number[], upper: number[]) {
  const q1 = totals(lower, false),
    q3 = totals(upper, false);
  const exponent = Math.min(q1.exponent, q3.exponent);
  const a = q1.sum * ten(q1.exponent - exponent),
    b = q3.sum * ten(q3.exponent - exponent);
  const low = 5n * a - 3n * b,
    high = 5n * b - 3n * a;
  return (value: number) => {
    const x = parts(value);
    const point = 8n * x.units * ten(Math.max(0, x.exponent - exponent));
    const scale = ten(Math.max(0, exponent - x.exponent));
    return point < low * scale ? -1 : point > high * scale ? 1 : 0;
  };
}
