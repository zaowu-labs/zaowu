import { hashOperationContent, ZaoWuError } from '@zaowu-labs/core';
import type { BranchReviewResult, DevCommandRunner, ReviewRange } from './contracts.js';
import { runGit } from './git.js';
import { parseLocalPatch, localContext } from './local-patch.js';
import { parseGitPatch } from './diff.js';
import { summarizePatch, toPublicDiffHunks } from './changes.js';
import { createDevChangeFindings } from './findings.js';
import { getRecommendedChecks } from './recommendations.js';

const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
function resolveName(runner: DevCommandRunner, cwd: string, name: string, head: string): string {
  if (name === 'HEAD') return head;
  if (oid.test(name.toLowerCase())) return name.toLowerCase();
  // Git can silently prefer a tag over a branch of the same name.
  // Ambiguous names and abbreviated hashes both lack a symbolic result.
  const full = runGit(
    runner,
    ['rev-parse', '--symbolic-full-name', '--verify', '--end-of-options', name],
    cwd
  ).trim();
  if (full.startsWith('refs/') && !full.includes('\n')) return full;
  if (/^[a-f0-9]{4,63}$/i.test(name)) {
    const object = runGit(runner, ['rev-parse', '--disambiguate=' + name], cwd).trim();
    if (oid.test(object)) return object;
  }
  throw Error();
}

function resolveRange(runner: DevCommandRunner, cwd: string, baseRef: string): ReviewRange {
  // A single ref or object ID with optional ancestry suffixes. No paths,
  // reflog queries, revision ranges or option-like strings.
  if (
    !baseRef ||
    baseRef.length > 512 ||
    baseRef.startsWith('-') ||
    baseRef.includes('..') ||
    !/^[\p{L}\p{M}\p{N}_./+-]+(?:[~^]\d*)*$/u.test(baseRef)
  ) {
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid review base.',
      why: 'The base must identify one local commit.',
      fix: 'Use --base main, --base origin/main, --base HEAD~1 or a commit ID.',
    });
  }
  const resolve = (ref: string) =>
    runGit(runner, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], cwd).trim();
  try {
    const headCommit = resolve('HEAD');
    if (!oid.test(headCommit)) throw Error();
    const [name] = baseRef.split(/[~^]/, 1);
    const ref = resolveName(runner, cwd, name, headCommit);
    const baseCommit = resolve(ref + baseRef.slice(name.length));
    if (!oid.test(baseCommit)) throw Error();
    const mergeBase = runGit(runner, ['merge-base', '--all', baseCommit, headCommit], cwd).trim();
    if (!oid.test(mergeBase)) throw Error();
    return { baseRef, baseCommit, mergeBase, headCommit };
  } catch {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Cannot determine a unique local review base.',
      why: 'Git could not resolve both commits and one shared ancestor. History may be shallow, missing or ambiguous.',
      fix: 'Check local history. Use a full ref such as refs/heads/main or a known common ancestor to disambiguate. No fetch was attempted.',
    });
  }
}

export function collectBranch(
  runner: DevCommandRunner,
  cwd: string,
  baseRef: string,
  withContext = false
) {
  const range = resolveRange(runner, cwd, baseRef);
  // Only verified immutable object IDs enter the actual comparison.
  const diffText = runGit(
    runner,
    [
      'diff',
      '--no-renames',
      localContext,
      '--src-prefix=a/',
      '--dst-prefix=b/',
      range.mergeBase,
      range.headCommit,
      '--',
    ],
    cwd,
    { maxBuffer: 8 * 1024 * 1024 }
  );
  const { files, hunks } = withContext ? parseGitPatch(diffText) : parseLocalPatch(diffText);
  if (diffText.trim() && !files.length)
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not identify changed paths.',
      why: 'Git returned a nonempty patch with no recognizable file boundaries.',
      fix: 'Check the repository paths and Git diff settings.',
    });
  if (!files.length && withContext)
    throw new ZaoWuError({
      code: 'NO_CHANGES_TO_REVIEW',
      message: 'There is no committed patch for AI review.',
      why: 'This base and HEAD have identical content at the comparison points.',
      fix: 'Choose another base or run the local review without --ai.',
    });
  const summary = summarizePatch(files, hunks);
  return { range, summary, hunks, diffText };
}

export function branchResult({
  range,
  summary,
  hunks,
}: ReturnType<typeof collectBranch>): BranchReviewResult {
  return {
    source: 'branch',
    range,
    schemaVersion: 1,
    status: 'ok',
    method: 'heuristic',
    summary,
    diffHunks: toPublicDiffHunks(hunks),
    findings: summary.files.length
      ? createDevChangeFindings(summary, hunks, { includeSummary: true, includeUntracked: false })
      : [],
    recommendedChecks: getRecommendedChecks(summary, range),
  };
}
export function prepareBranchReview(
  runner: DevCommandRunner,
  cwd: string,
  baseRef: string,
  withContext = false
) {
  const patch = collectBranch(runner, cwd, baseRef, withContext);
  const { diffText, range } = patch;
  const result = branchResult(patch);
  return { result, diffText, digest: hashOperationContent(JSON.stringify([range, diffText])) };
}
