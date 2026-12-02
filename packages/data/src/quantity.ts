// Compare decimal spellings independently of decimal-point or exponent placement.
const decimalKey = (text: string): string => {
  const [mantissa, exponent] = text.toLowerCase().replace(/^[+-]/, '').split('e');
  const fractionLength = (mantissa.split('.')[1] ?? '').length;
  const digits = mantissa.replace('.', '').replace(/^0+/, '');
  if (!digits) return '0';
  let length = digits.length;
  while (digits[length - 1] === '0') length--;
  const significant = digits.slice(0, length);
  return (
    significant +
    'e' +
    (Number(exponent ?? 0) - fractionLength + digits.length - significant.length)
  );
};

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
    const source = decimalKey(text);
    return source === decimalKey(BigInt(value).toString()) && source === decimalKey(printed)
      ? value
      : 'precision';
  }
  return text === printed || decimalKey(text) === decimalKey(printed) ? value : 'precision';
};
