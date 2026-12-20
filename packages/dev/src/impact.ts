import type { ParsedDiffHunk } from './diff.js';
import { annotatePatch } from './impact-patch.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { comparePublicApi, type PublicApiImpact } from './public-api.js';
import { program } from './impact-compiler.js';
import { callerGraph } from './impact-graph.js';
import { isConfig } from './impact-layout.js';
import type ts from 'typescript';
import type { DevCommandRunner, DevReviewResult } from './contracts.js';
import { isManifest } from './impact-packages.js';
import { impactSnapshot, branchSnapshot } from './impact-snapshot.js';

export interface ImpactIssue {
  filePath: string;
  line: number;
  column?: number;
  code: number;
  kind:
    | 'import'
    | 'arguments'
    | 'assignment'
    | 'property'
    | 'comparison'
    | 'declaration'
    | 'syntax'
    | 'nullability'
    | 'return';
  sources: string[];
}
export interface ReviewImpact {
  untracked?: { included: string[]; listedOnly: number };
  publicApi?: PublicApiImpact;
  python?: import('./python-impact.js').PythonImpact;
  files: number;
  consumers: number;
  directChecks?: number;
  standaloneChecks?: number;
  changedSources: number;
  issues: ImpactIssue[];
  omitted: number;
  unresolvedRelativeImports: number;
  incompleteConsumers: number;
  incompleteFiles: string[];
  manifests: number;
  changedManifests: number;
  workspaceImports: number;
  unresolvedWorkspaceImports: number;
  project?: {
    configs: number;
    changedConfigs: number;
    aliasImports: number;
    unresolvedAliases: number;
    mappedOutputs: number;
    ignoredConfigs: number;
  };
}
type Compiler = typeof ts;
function counts(after: Map<string, string>, changed: Set<string>) {
  const manifests = [...after.keys()].filter(isManifest).length;
  const changedManifests = [...changed].filter(isManifest).length;
  return {
    files: after.size - manifests - [...after.keys()].filter(isConfig).length,
    manifests,
    changedManifests,
    changedSources: changed.size - changedManifests - [...changed].filter(isConfig).length,
  };
}
export function compareImpact(
  compiler: Compiler,
  before: Map<string, string>,
  after: Map<string, string>,
  changed: Set<string>,
  options: ImpactOptions = {},
  hunks?: ParsedDiffHunk[]
): ReviewImpact {
  const prior = program(compiler, before, changed),
    current = program(compiler, after, changed);
  if (hunks) annotatePatch(compiler, current, hunks, prior);
  const { callers, limited, previouslyLimited, sourcesFor } = callerGraph(
    prior,
    current,
    changed,
    after
  );
  // An edited caller can violate an unchanged local contract. Include
  // local imports in either revision, even when the import was removed.
  // Keep the upstream path if the reverse walk already reached the file.
  let directChecks = 0;
  for (const file of changed) {
    if (!after.has(file) || callers.has(file)) continue;
    const local = [prior, current].some(
      (g) => g.dependencies.get(file)?.size || g.incomplete.has(file)
    );
    if (!local) continue;
    callers.add(file);
    directChecks++;
  }
  // Standalone code can break a local contract without importing a module.
  // Use the same diagnostic subtraction and cap, preserving consumer counts.
  const consumers = callers.size;
  for (const file of changed) {
    if (after.has(file) && !isManifest(file) && !isConfig(file) && !callers.has(file))
      callers.add(file);
  }
  const standaloneChecks = callers.size - consumers;
  const issues: ImpactIssue[] = [];
  const incompleteFiles: string[] = [];
  let omitted = 0,
    incompleteConsumers = 0;
  for (const file of callers) {
    let sources: string[] | undefined;
    // Missing relative modules can lead to spurious downstream type narrowing.
    // Only report directly broken imports when a consumer lacks such context.
    // A broken baseline cannot establish whether current type errors
    // are new. A clean repaired file has no such ambiguity.
    const diagnostics = current.diagnostics(file, prior.imports);
    const incomplete =
      limited.has(file) ||
      (previouslyLimited.has(file) &&
        diagnostics.some((d) => d.kind !== 'import' && d.kind !== 'syntax'));
    if (incomplete) {
      incompleteConsumers++;
      if (incompleteFiles.length < 10) incompleteFiles.push(file);
    }
    const existing = new Map<string, number>();
    for (const { key } of prior.diagnostics(file)) existing.set(key, (existing.get(key) ?? 0) + 1);
    for (const { key, ...issue } of diagnostics) {
      if (
        incomplete &&
        issue.kind !== 'import' &&
        issue.kind !== 'syntax' &&
        issue.kind !== 'declaration'
      )
        continue;
      const count = existing.get(key) ?? 0;
      if (count) {
        existing.set(key, count - 1);
        continue;
      }
      if (issues.length >= 50) {
        omitted++;
        continue;
      }
      sources ??= sourcesFor(file);
      issues.push({ ...issue, sources: [...sources] });
    }
  }
  return {
    ...counts(after, changed),
    ...(options.publicApi ? { publicApi: comparePublicApi(compiler, prior, current) } : {}),
    project: { ...current.project, changedConfigs: [...changed].filter(isConfig).length },
    workspaceImports: current.workspace.size,
    unresolvedWorkspaceImports: current.missingWorkspace.size,
    consumers,
    ...(standaloneChecks ? { standaloneChecks } : {}),
    directChecks,
    issues,
    omitted,
    incompleteConsumers,
    incompleteFiles,
    unresolvedRelativeImports: current.unresolved.size,
  };
}

export interface ImpactOptions {
  publicApi?: boolean;
}

type ImpactScope = DevReviewResult['source'] | import('./contracts.js').ReviewRange;
export async function reviewImpact(
  runner: DevCommandRunner,
  cwd: string,
  source: ImpactScope,
  options: ImpactOptions = {}
): Promise<ReviewImpact> {
  return analyzeImpact(runner, cwd, source, options);
}

export async function analyzeImpact(
  runner: DevCommandRunner,
  cwd: string,
  source: ImpactScope,
  options: ImpactOptions = {},
  hunks?: ParsedDiffHunk[]
): Promise<ReviewImpact> {
  return analyzeSnapshot(
    typeof source === 'object'
      ? branchSnapshot(runner, cwd, source, options.publicApi)
      : impactSnapshot(runner, cwd, source),
    options,
    hunks
  );
}

export async function analyzeSnapshot(
  { before, after, changed }: ReturnType<typeof impactSnapshot>,
  options: ImpactOptions = {},
  hunks?: ParsedDiffHunk[]
): Promise<ReviewImpact> {
  const pythonChanges = new Set([...changed].filter((file) => /\.py$/i.test(file)));
  const separate = (files: Map<string, string>) => {
    const py = new Map<string, string>();
    for (const [name, text] of files)
      if (/\.py$/i.test(name)) {
        py.set(name, text);
        files.delete(name);
      }
    return py;
  };
  const oldPython = separate(before),
    newPython = separate(after);
  for (const name of pythonChanges) changed.delete(name);
  try {
    const impact: ReviewImpact =
      changed.size || options.publicApi
        ? compareImpact(
            (await import('typescript')).default,
            before,
            after,
            changed,
            options,
            hunks
          )
        : {
            ...counts(after, changed),
            workspaceImports: 0,
            unresolvedWorkspaceImports: 0,
            consumers: 0,
            issues: [],
            omitted: 0,
            incompleteConsumers: 0,
            incompleteFiles: [],
            unresolvedRelativeImports: 0,
          };
    if (pythonChanges.size) {
      const { comparePython } = await import('./python-impact.js');
      impact.python = comparePython(oldPython, newPython, pythonChanges);
    }
    return impact;
  } catch {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not complete the local caller check.',
      why: 'The local analyzer could not process the selected Git snapshots.',
      fix: 'Run the project type checker and retry on a smaller change, or omit --impact to review the patch alone.',
    });
  }
}
