import type { DevReviewFinding } from './contracts.js';
import { ahead, afterPair, type ScriptLine } from './script-fragments.js';
import { category } from './script-imports.js';
import { scopedImports } from './script-bindings.js';

type Category = DevReviewFinding['category'];

const expressionEnd = /^[\p{L}\p{M}\p{N}_$]+$|^(?:\)|\]|\?\.)$/u;
const modifiers = new Set([
  '{',
  '}',
  ',',
  ';',
  'public',
  'private',
  'protected',
  'abstract',
  'static',
  'async',
  'get',
  'set',
  'readonly',
  'override',
  '*',
]);

// Distinguish (fetch)(x) from wrap(fetch)(x). Only unwrap a bare
// identifier or a simple member with a visible grouping parenthesis.
function grouped(tokens: string[], start: number) {
  if (tokens[start - 1] !== '(') return false;
  const before = tokens[start - 2];
  return (
    !before || ['return', 'void', 'await', 'yield'].includes(before) || !expressionEnd.test(before)
  );
}

function called(
  lines: ScriptLine[],
  row: number,
  index: number,
  member: boolean,
  computed: boolean
) {
  const current = lines[row].tokens;
  const last = lines[row - 1]?.tokens.at(-1);
  const prev = current[index - 1] ?? (last === '?' || last === 'function' ? last : undefined);
  if (prev === 'function' || (prev === '*' && current[index - 2] === 'function')) return false;
  const start = index + (computed ? 2 : 1);
  const next = current[start];
  if (next !== undefined && !['(', '?.', '<', '!', ')'].includes(next)) return false;
  const tokens = ahead(lines, row, start);
  let open = tokens[0] === '!' ? 1 : 0;
  if (tokens[open] === ')' && grouped(current, index - (member ? 2 : 0))) open++;
  const optional = tokens[open] === '?.';
  if (optional) open++;
  if (tokens[open] === '<') open = afterPair(tokens, open, '<', '>');
  if (tokens[open] !== '(') return false;
  if (member || optional || (prev && !modifiers.has(prev))) return true;
  const end = afterPair(tokens, open, '(', ')');
  if (end < 0) return true;
  // A method may have an explicit return type or a body. A standalone
  // call can be followed by an unrelated block on the next line.
  if (tokens[end] === ':') return false;
  return tokens[end] !== '{' || (!prev && last !== '{' && end >= current.length - start);
}

function memberLiteral(tokens: string[], i: number) {
  if (tokens[i - 1] !== '[' || tokens[i + 1] !== ']' || i < 2) return;
  const receiver = tokens[i - 2];
  if (!expressionEnd.test(receiver)) return;
  return /^(['"`])(\w+)\1$/.exec(tokens[i])?.[2];
}

export function scriptCallInspector() {
  const alias = scopedImports();
  return (lines: ScriptLine[]) =>
    lines.map(({ tokens }, row) => {
      let calls: Set<Category> | undefined;
      for (const [i, token] of tokens.entries()) {
        const literal = memberLiteral(tokens, i);
        const imported = alias(lines, row, i, literal);
        const member = !!literal || tokens[i - 1] === '.' || tokens[i - 1] === '?.';
        const kind = imported ?? category(literal ?? token, member);
        if (kind && called(lines, row, i, member, !!literal)) (calls ??= new Set()).add(kind);
      }
      return calls;
    });
}
