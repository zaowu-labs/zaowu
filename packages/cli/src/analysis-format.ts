export const number = (n: number) =>
  Number.isInteger(n) || Math.abs(n) >= 1e6 ? String(n) : String(Number(n.toPrecision(8)));
export const records = (count: number, indices: number[]) =>
  count +
  (count === 1 ? ' (record ' : ' (records ') +
  indices.join(', ') +
  (indices.length < count ? ', …' : '') +
  ')';
