/**
 * An exact comparison key for decimal text, without constructing a power
 * of ten or rounding the coefficient to a JS number. Callers decide which
 * separators, signs and leading zeroes their input format permits.
 */
export function decimalIdentity(text: string): string | undefined {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return;
  const [mantissa, power] = text.replace(/^[+-]/, '').split(/[eE]/);
  const digits = mantissa.replace('.', '').replace(/^0+/, '');
  if (!digits) return '0';
  let length = digits.length;
  while (digits[length - 1] === '0') length--;
  const point = mantissa.indexOf('.');
  const shift = digits.length - length - (point < 0 ? 0 : mantissa.length - point - 1);
  const exponent = Number(power ?? 0);
  if (!Number.isSafeInteger(exponent) || !Number.isSafeInteger(exponent + shift)) return;
  return (text.startsWith('-') ? '-' : '') + digits.slice(0, length) + 'e' + (exponent + shift);
}
