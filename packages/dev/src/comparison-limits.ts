import { decimalIdentity } from '@zaowu-labs/core';

// Sticky matching keeps numbers in strings, comments and identifiers out of
// this pass. Numeric prefixes of other literal forms are never comparisons.
const decimal =
  /(?:(?:0|[1-9](?:_?\d)*)(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?(?![\p{L}\p{N}\p{M}_$.])/uy;
export function numberAt(line: string, offset: number) {
  const c = line.charCodeAt(offset);
  if (c !== 46 && (c < 48 || c > 57)) return;
  decimal.lastIndex = offset;
  return decimal.exec(line)?.[0];
}

export const comparisons = new Set(['>=', '<=', '>', '<']);
const starts = new Set([
  'return',
  '=>',
  '(',
  '[',
  '=',
  ':',
  ',',
  '?',
  '&&',
  '||',
  'if',
  'elif',
  'while',
  'and',
  'or',
]);
const ends = new Set([')', ']', '}', ';', ',', ':', '?', '&&', '||', 'and', 'or', 'else', 'if']);
const marker = '\u0000limit:';
export const isLimit = (token: string) => token.startsWith(marker);

const bigint =
  /^(?:0|[1-9](?:_?\d)*|0[xX][\da-fA-F](?:_?[\da-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*)n$/;
export const limitShape = (token: string) =>
  token.startsWith(marker + 'bigint:') ? '#bigint' : '#number';

function limitKey(literal: string, sign: string, python: boolean) {
  if (!python && sign !== '+' && bigint.test(literal)) {
    const magnitude = BigInt(literal.slice(0, -1).replaceAll('_', ''));
    return 'bigint:' + String(sign === '-' ? -magnitude : magnitude);
  }
  if (numberAt(literal, 0) === literal) return decimalIdentity(sign + literal.replaceAll('_', ''));
}

// Expand outwards from a literal. Every consumed pair must enclose only
// that operand. Check both boundaries before removing a sign or parentheses:
// "scale(2) < x" and "offset - (2) < x" are not literal thresholds.
function operand(input: string[], i: number, python: boolean) {
  let start = i,
    end = i,
    sign = '';
  for (;;) {
    const prior = input[start - 1];
    if (!sign && (prior === '-' || prior === '+')) {
      sign = prior;
      start--;
    } else if (prior === '(' && input[end + 1] === ')') {
      start--;
      end++;
    } else break;
  }
  const left = input[start - 1],
    right = input[end + 1];
  const onLeft = comparisons.has(right) && (start === 0 || starts.has(left));
  const onRight =
    comparisons.has(left) &&
    (right === undefined || ends.has(right) || (python && comparisons.has(right)));
  if (!(onLeft || onRight)) return;
  const key = limitKey(input[i], sign, python);
  if (key !== undefined) return { start, end, key };
}

export function markLimits(input: string[], python: boolean) {
  const tokens: string[] = [];
  for (let i = 0; i < input.length; i++) {
    const literal = input[i];
    const match = /^[\d.]/.test(literal) && operand(input, i, python);
    if (!match) {
      tokens.push(literal);
      continue;
    }
    tokens.length -= i - match.start;
    tokens.push(marker + match.key);
    i = match.end;
  }
  return tokens;
}

const boundStart = new Set(['return', 'if', 'elif', 'while', '=>', '=', '(', '[', ',', '?', ':']);
const boundEnd = new Set([')', ']', '}', ',', ':', '?', ';']);
const connectors = new Set(['&&', '||', 'and', 'or']);

function boundSubject(tokens: string[], at: number) {
  if (at < 0 || at + 2 >= tokens.length || !comparisons.has(tokens[at + 1])) return;
  const first = tokens[at],
    last = tokens[at + 2];
  const name = isLimit(first) ? last : isLimit(last) ? first : undefined;
  if (name && /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(name)) return name;
}

// Reversing two whole bounds on one name changes neither limit. Require
// adjacent triples, optionally wrapped in matching parentheses, with the
// same surrounding tokens. Exclude calls, member reads and mixed logic.
export function swappedBounds(before: string[], after: string[], first: number) {
  for (let left = first - 2; left <= first; left++) {
    const name = boundSubject(before, left);
    if (!name) continue;
    const wrapped =
      before[left - 1] === '(' && before[left + 3] === ')' && before[left + 5] === '(';
    const join = left + (wrapped ? 4 : 3);
    const right = join + (wrapped ? 2 : 1);
    if (!connectors.has(before[join]) || boundSubject(before, right) !== name) continue;
    const start = left - (wrapped ? 1 : 0);
    const end = right + (wrapped ? 4 : 3);
    if (wrapped && before[right + 3] !== ')') continue;
    if (start > 0 && !boundStart.has(before[start - 1])) continue;
    if (end < before.length && !boundEnd.has(before[end])) continue;
    return before.every((token, i) => {
      if (i >= left && i < left + 3) return token === after[right + (i - left)];
      if (i >= right && i < right + 3) return token === after[left + (i - right)];
      return token === after[i];
    });
  }
  return false;
}
