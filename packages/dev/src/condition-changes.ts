import {
  comparisons,
  isLimit,
  limitShape,
  markLimits,
  swappedBounds,
} from './comparison-limits.js';
import type { DevReviewFinding } from './contracts.js';
type Rule = NonNullable<DevReviewFinding['ruleId']>;
interface Change {
  rule: Rule;
  change: string;
}

const operators = new Set(['>=', '<=', '>', '<', '===', '!==', '==', '!=', '&&', '||', '??']);

export function expression(raw: string[], code: string, python: boolean) {
  const tokens = markLimits(raw, python);
  const shape = tokens.map((t) => {
    if (operators.has(t) || (python && ['and', 'or'].includes(t))) return null;
    return isLimit(t) ? limitShape(t) : t;
  });
  const key = JSON.stringify(shape.filter((t) => t !== 'await'));
  return { tokens, code, key };
}

const ruleFor = (before: string, after: string): Rule | undefined => {
  if (
    (before === '>' && after === '>=') ||
    (before === '<' && after === '<=') ||
    (after === '>' && before === '>=') ||
    (after === '<' && before === '<=')
  )
    return 'boundary';
  if (['===', '!==', '==', '!='].includes(before) && ['===', '!==', '==', '!='].includes(after))
    return 'equality';
  if ([before, after].every((t) => t === 'and' || t === 'or')) return 'logic';
  if ([before, after].every((t) => t === '||' || t === '&&')) return 'logic';
  if ([before, after].every((t) => t === '||' || t === '??')) return 'fallback';
};

function changedToken(left: string, right: string): Change | undefined {
  if (isLimit(left) && isLimit(right) && limitShape(left) === limitShape(right))
    return { rule: 'threshold', change: 'Numeric limit changed' };
  const rule =
    comparisons.has(left) && comparisons.has(right) && left[0] !== right[0]
      ? 'direction'
      : ruleFor(left, right);
  if (rule) return { rule, change: left + ' → ' + right };
}

// Compare only a unique expression pair. A partial explanation can hide an
// operand rewrite, so every differing token must have an understood role.
// Aggregate per line and rule to keep evidence bounded even on minified code.
export function compareExpressions(before: string[], after: string[]): Change[] {
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  if (i === before.length) return [];
  if (
    before.length === after.length + 1 &&
    before[i] === 'await' &&
    after[i] &&
    before[i - 1] !== '.' &&
    after.slice(i).every((t, j) => t === before[i + j + 1])
  )
    return [{ rule: 'await', change: 'The call now proceeds without waiting' }];
  if (before.length !== after.length || swappedBounds(before, after, i)) return [];
  const groups = new Map<Rule, { count: number; first: Change }>();
  for (; i < before.length; i++) {
    if (before[i] === after[i]) continue;
    const change = changedToken(before[i], after[i]);
    if (!change) return [];
    const prior = groups.get(change.rule);
    if (prior) prior.count++;
    else groups.set(change.rule, { count: 1, first: change });
  }
  return [...groups.values()].map(({ count, first }) => {
    if (count === 1) return first;
    const change =
      first.rule === 'threshold'
        ? count + ' numeric limits changed'
        : count + ' operators changed, including ' + first.change;
    return { rule: first.rule, change };
  });
}
