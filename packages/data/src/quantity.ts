import { decimalIdentity } from '@zaowu-labs/core';

/** The profiler and analyzer must agree on which cells can be used as quantities. */
export const parseQuantity = (text: string): number | 'precision' | undefined => {
  if (text.includes(',')) {
    if (!/^[+-]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) return;
    text = text.replaceAll(',', '');
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || /^[+-]?0\d/.test(text)) return;
  const value = Number(text);
  if (!Number.isFinite(value)) return 'precision';
  const printed = String(value);
  // Fixed-point integer output has to be exact both internally and on the
  // JSON wire. Number.toString() can print a neighbouring decimal integer.
  if (Number.isInteger(value) && !Number.isSafeInteger(value) && !printed.includes('e')) {
    const source = decimalIdentity(text);
    return source === decimalIdentity(BigInt(value).toString()) &&
      source === decimalIdentity(printed)
      ? value
      : 'precision';
  }
  return text === printed || decimalIdentity(text) === decimalIdentity(printed)
    ? value
    : 'precision';
};
