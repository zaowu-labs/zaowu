import { ZaoWuError } from '@zaowu-labs/core';
import { divide, parts, ten } from './decimal-moments.js';

export interface Ratio {
  numerator: bigint;
  denominator: bigint;
}

export function rounded(value: Ratio) {
  return divide(value.numerator, value.denominator);
}

export function representable(value: Ratio) {
  const n = rounded(value);
  return Number.isFinite(n) && (n !== 0 || value.numerator === 0n) ? n : null;
}

// Only align to finer scales. Coefficients come from accepted inputs, so
// even the exponent of a product is bounded by two binary64 exponents.
class Total {
  units = 0n;
  exponent = 0;
  add(units: bigint, exponent: number) {
    if (exponent < this.exponent) {
      this.units *= ten(this.exponent - exponent);
      this.exponent = exponent;
    }
    this.units += exponent === this.exponent ? units : units * ten(exponent - this.exponent);
  }
  ratio(by = 1n): Ratio {
    return { numerator: this.units, denominator: by * ten(-this.exponent) };
  }
}

function output(mean: Ratio) {
  const n = representable(mean);
  if (n === null)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot represent a mean in the weighted report.',
      why: 'A nonzero average is outside the numeric output range.',
      fix: 'Use smaller measurement units, for example milliseconds in place of seconds. Apply the same conversion to every row and retry.',
    });
  return n;
}

// Reuse one accumulator for the whole population, each bucket and each
// endpoint. Memory per bucket is independent of the population it represents.
export class Mean {
  count = 0;
  private readonly sum = new Total();
  private weighted?: { weights: Total; products: Total };

  add(value: number, weight?: number) {
    const x = parts(value);
    this.count++;
    this.sum.add(x.units, x.exponent);
    if (weight !== undefined) {
      this.weighted ??= { weights: new Total(), products: new Total() };
      const w = parts(weight);
      this.weighted.weights.add(w.units, w.exponent);
      this.weighted.products.add(x.units * w.units, x.exponent + w.exponent);
    }
  }

  summary() {
    const count = this.count;
    const rowMean = this.sum.ratio(BigInt(count));
    if (!this.weighted)
      return {
        mean: rowMean,
        rowMean,
        mass: { numerator: BigInt(count), denominator: 1n },
        point: { count, average: rounded(rowMean) },
      };
    const mass = this.weighted.weights.ratio(),
      product = this.weighted.products.ratio();
    const mean = {
      numerator: product.numerator * mass.denominator,
      denominator: product.denominator * mass.numerator,
    };
    return {
      mean,
      rowMean,
      mass,
      point: {
        count,
        average: output(mean),
        weightSum: representable(mass),
        rowAverage: output(rowMean),
      },
    };
  }
}
