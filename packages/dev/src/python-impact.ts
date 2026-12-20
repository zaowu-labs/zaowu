import { pythonModules, type Target } from './python-modules.js';
import { bind, type CallShape } from './python-signature.js';

export interface PythonIssue {
  filePath: string;
  line: number;
  column: number;
  source: string;
  kind: Exclude<ReturnType<typeof bind>, undefined | 'unknown'> | 'removed-export';
  dynamicArguments?: true;
}
export interface SkippedCall {
  filePath: string;
  line: number;
  column: number;
  reason: 'shadowed' | 'dynamicArguments' | 'unresolved';
}

export interface PythonImpact {
  files: number;
  changedSources: number;
  consumers: number;
  checkedCalls: number;
  dynamicCallsChecked?: number;
  skippedCalls: number;
  skippedExamples?: SkippedCall[];
  issues: PythonIssue[];
  omitted: number;
  incompleteConsumers: number;
  incompleteFiles: string[];
}

// Compare the shape and failure, excluding expression text and line numbers.
// A reordered keyword list or a different variable supplying a spread should
// not cause a pre-existing error to be reported as new.
function failureKey(target: Target, args: CallShape, failure: PythonIssue['kind']) {
  return JSON.stringify([
    target.source,
    target.name,
    args.positional,
    [...args.keywords].sort(),
    args.openPositional,
    args.openKeywords,
    args.possibleDuplicate,
    failure,
  ]);
}

export function comparePython(
  before: Map<string, string>,
  after: Map<string, string>,
  changed: Set<string>
): PythonImpact {
  const old = pythonModules(before),
    current = pythonModules(after, old);
  const issues: PythonIssue[] = [];
  const incomplete = new Set<string>();
  const skippedExamples: SkippedCall[] = [];
  let checkedCalls = 0,
    dynamicCallsChecked = 0,
    skippedCalls = 0,
    omitted = 0,
    consumers = 0;
  for (const [file, mod] of current.parsed) {
    if (!mod) {
      incomplete.add(file);
      continue;
    }
    const edited = changed.has(file);
    const baseline = new Map<string, number>();
    // Count call shapes rather than lines. Adding a comment must not re-report
    // an existing error. Adding another copy of that error must still fail.
    if (edited)
      for (const { path, args, local } of old.parsed.get(file)?.calls ?? []) {
        if (!args) continue;
        const target = old.resolve(file, path, local);
        if (!target || !('sig' in target)) continue;
        const failure = bind(target.sig, args);
        if (failure && failure !== 'unknown') {
          const id = failureKey(target, args, failure);
          baseline.set(id, (baseline.get(id) ?? 0) + 1);
        }
      }
    let checked = false;
    for (const { path, args, line, column, shadowed, local } of mod.calls) {
      const target = current.resolve(file, path, local);
      const prior = old.resolve(file, path, local);
      if (target === undefined && prior === undefined) continue;
      const kind =
        args && target && ('removed' in target ? 'removed-export' : bind(target.sig, args));
      if (!target || !args || kind === 'unknown') {
        skippedCalls++;
        if (skippedExamples.length < 10)
          skippedExamples.push({
            filePath: file,
            line,
            column,
            reason: shadowed ? 'shadowed' : !target ? 'unresolved' : 'dynamicArguments',
          });
        continue;
      }
      if ('removed' in target && (!prior || !('sig' in prior))) continue;
      const dynamic = args.openPositional || args.openKeywords;
      if (dynamic) dynamicCallsChecked++;
      checked = true;
      checkedCalls++;
      if (!kind) continue;
      if (!edited && prior && 'sig' in prior && bind(prior.sig, args) === kind) continue;
      if (baseline.size && 'sig' in target) {
        const id = failureKey(target, args, kind);
        const count = baseline.get(id) ?? 0;
        if (count) {
          baseline.set(id, count - 1);
          continue;
        }
      }
      if (issues.length >= 50) {
        omitted++;
        continue;
      }
      issues.push({
        filePath: file,
        line,
        column,
        source: target.source,
        kind,
        ...(dynamic ? { dynamicArguments: true as const } : {}),
      });
    }
    if (checked) consumers++;
  }
  return {
    files: after.size,
    changedSources: changed.size,
    consumers,
    checkedCalls,
    ...(dynamicCallsChecked ? { dynamicCallsChecked } : {}),
    skippedCalls,
    ...(skippedCalls ? { skippedExamples } : {}),
    issues,
    omitted,
    incompleteConsumers: incomplete.size,
    incompleteFiles: [...incomplete].slice(0, 10),
  };
}
