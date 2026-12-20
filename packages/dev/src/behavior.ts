import { scriptCallInspector } from './script-calls.js';
import { compareExpressions, expression } from './condition-changes.js';
import { scriptScanner } from './script-fragments.js';
import { pythonScanner } from './python-fragments.js';
import type { DevReviewFinding } from './contracts.js';
import type { ParsedDiffHunk } from './diff.js';

type Rule = NonNullable<DevReviewFinding['ruleId']>;
const advice: Record<Rule, [string, string]> = {
  threshold: [
    'Threshold changed',
    'Test the old limit, the new limit and a value between them. Check the intended units.',
  ],
  direction: [
    'Comparison direction reversed',
    'Test a value below and above the threshold. Verify the new branch for each input.',
  ],
  boundary: [
    'Comparison boundary changed',
    'Check whether equality should be included. Test each endpoint and values on either side.',
  ],
  equality: [
    'Equality check changed',
    'Test matching and nonmatching inputs, including null and undefined. Check which branch now runs.',
  ],
  logic: [
    'Logical condition changed',
    'Test with only the left condition true, then only the right. Verify any short-circuited calls.',
  ],
  fallback: [
    'Fallback behavior changed',
    'Try 0, false, an empty string and null. Only ?? preserves all non-nullish values.',
  ],
  await: [
    'Await removed',
    'Verify completion order and rejection handling. Test a delayed result and a rejected promise.',
  ],
};
interface SourceLine {
  calls?: ReadonlySet<DevReviewFinding['category']>;
  tokens: string[];
  code: string;
  key: string;
}
const script = /\.[cm]?[jt]sx?$/i;

function byExpression(lines: SourceLine[]) {
  const groups = new Map<string, SourceLine | null>();
  for (const source of lines) groups.set(source.key, groups.has(source.key) ? null : source);
  return groups;
}

function scanner(python: boolean, inspectCalls = false) {
  if (!python) {
    const scan = scriptScanner();
    const inspect = inspectCalls ? scriptCallInspector() : undefined;
    return (lines: string[], context: string[] = []): SourceLine[] => {
      const all = scan([...context, ...lines]);
      const calls = inspect?.(all);
      return all.slice(context.length).map(({ tokens, code }, i) => ({
        ...expression(tokens, code, false),
        calls: calls?.[context.length + i],
      }));
    };
  }
  const scan = pythonScanner();
  return (lines: string[], context?: string[]): SourceLine[] =>
    scan(lines, context).map((tokens) => expression(tokens, '', true));
}

// A local Git context window can contain several separately reported
// ranges. Keep two independent lexical states, reset at each new window.
export function behaviorInspector() {
  let scans:
    | { oldScan: ReturnType<typeof scanner>; newScan: ReturnType<typeof scanner> }
    | undefined;
  return function inspectBehavior(
    hunk: ParsedDiffHunk,
    inspectEdit?: (before: SourceLine[], after: SourceLine[], firstAdded: number) => void
  ) {
    const findings: DevReviewFinding[] = [];
    const code = hunk.addedText.slice();
    const python = /\.py$/i.test(hunk.filePath);
    const calls = script.test(hunk.filePath)
      ? new Map<number, ReadonlySet<DevReviewFinding['category']>>()
      : undefined;
    if (python || calls) {
      if (!scans || !hunk.continuesPrevious)
        scans = { oldScan: scanner(python), newScan: scanner(python, !hunk.resolvedCalls) };
      const { oldScan, newScan } = scans;
      for (const { removed, firstAdded, endAdded, context } of hunk.edits) {
        const added = newScan(hunk.addedText.slice(firstAdded, endAdded), context);
        const previousLines = oldScan(removed, context);
        inspectEdit?.(previousLines, added, firstAdded);
        const prior = byExpression(previousLines);
        const current = byExpression(added);
        for (const [offset, line] of added.entries()) {
          const index = firstAdded + offset;
          code[index] = line.code;
          const detected = hunk.resolvedCalls ? hunk.resolvedCalls.get(index) : line.calls;
          if (detected) calls?.set(index, detected);
          const previous = prior.get(line.key);
          if (!previous || !current.get(line.key)) continue;
          if (
            previous.tokens.length === line.tokens.length &&
            previous.tokens.every((t, j) => t === line.tokens[j])
          ) {
            calls?.delete(index);
            code[index] = '';
            continue;
          }
          const changes = compareExpressions(previous.tokens, line.tokens);
          if (!changes.length) continue;
          // The operands and calls are already present on the removed side.
          calls?.delete(index);
          code[index] = '';
          for (const diff of changes) {
            const [title, defaultAdvice] = advice[diff.rule];
            const adviceText =
              python && diff.rule === 'equality'
                ? 'Test matching and nonmatching values, including None.'
                : python && diff.rule === 'await'
                  ? 'Test a delayed coroutine and check how exceptions propagate.'
                  : defaultAdvice;
            findings.push({
              ruleId: diff.rule,
              severity: 'warning',
              priority: 'medium',
              category: 'quality',
              title,
              detail: diff.change + '. ' + adviceText,
              filePath: hunk.filePath,
              hunkHeader: hunk.header,
              line: hunk.addedLineNumbers[index],
            });
          }
        }
      }
    }
    return { findings, code, calls };
  };
}
