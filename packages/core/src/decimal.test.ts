import { expect, it } from 'vitest';
import { decimalIdentity } from './decimal.js';

it('compares decimals without rounding the significand or expanding an exponent', () => {
  for (const [a, b] of [
    ['.00001', '+1E-5'],
    ['-500.0', '-.5e3'],
    ['-0.00', '+0'],
    ['00100', '1e2'],
    ['1.e5000', '10e4999'],
  ]) {
    expect(decimalIdentity(a)).toBeDefined();
    expect(decimalIdentity(a)).toBe(decimalIdentity(b));
  }
  for (const [a, b] of [
    ['9007199254740992', '9007199254740993'],
    ['0.01', '-0.01'],
    ['1e-6000', '0'],
  ])
    expect(decimalIdentity(a)).not.toBe(decimalIdentity(b));
});

it('leaves malformed numbers and unsupported exponent ranges unclassified', () => {
  for (const x of [
    '.',
    '2e',
    'x',
    ' 2',
    '0x2',
    'NaN',
    'Infinity',
    '1e9007199254740992',
    '10e9007199254740991',
  ])
    expect(decimalIdentity(x)).toBeUndefined();
});
