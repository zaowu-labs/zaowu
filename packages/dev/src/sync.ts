import type { DevStatusResult, DevCommandRunner, DevSyncResult } from './contracts.js';
import { type ResetTarget, readBranch, readResetTarget } from './reset-target.js';
import {
  ZaoWuError,
  hashOperationContent,
  createOperationPlan,
  assertOperationPlanFingerprint,
} from '@zaowu-labs/core';
import { runGit } from './git.js';

export interface DevSyncOptions {
  cwd?: string;
  yes?: boolean;
  discardLocal?: boolean;
  expectedPlanFingerprint?: string;
}

const getDiscardRisks = (status: DevStatusResult, target: ResetTarget | undefined): string[] => [
  ...(status.staged.length > 0 ? [`${status.staged.length} staged file(s)`] : []),
  ...(status.unstaged.length > 0 ? [`${status.unstaged.length} unstaged file(s)`] : []),
  ...(target && target.ahead > 0
    ? [`${target.ahead} local commit(s) ahead of origin/${status.branch}`]
    : []),
  ...(target?.collisions.size
    ? [`${target.collisions.size} untracked or ignored path(s) obstructing the reset`]
    : []),
];

const requireDiscardConfirmation = (risks: string[], discardLocal?: boolean): void => {
  if (risks.length > 0 && !discardLocal) {
    throw new ZaoWuError({
      code: 'GIT_SYNC_DISCARD_CONFIRMATION_REQUIRED',
      message: 'Local Git changes require explicit discard confirmation.',
      why: `ZaoWu found local state that would be discarded by the hard reset: ${risks.join(', ')}.`,
      fix: 'Review a fresh preview. If discarding that local state is intended, re-run with `--yes --discard-local --plan-fingerprint <hash>`.',
    });
  }
};

const readTrackedDiff = (runner: DevCommandRunner, cwd?: string): string =>
  JSON.stringify([
    runGit(runner, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-textconv'], cwd),
    runGit(runner, ['diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv'], cwd),
  ]);

const DISCARD_REQUIRED = 'git-discard-risk:yes';
export const requiresLocalDiscard = (plan: import('@zaowu-labs/core').OperationPlan): boolean =>
  plan.subjects.includes(DISCARD_REQUIRED);

export const syncDevRepoInternal = (
  commandRunner: DevCommandRunner,
  options: DevSyncOptions,
  getStatus: (runner: DevCommandRunner, options: { cwd?: string }) => DevStatusResult
): Required<DevSyncResult> => {
  const status = getStatus(commandRunner, options);
  const branch = readBranch(commandRunner, options.cwd);
  status.branch = branch;

  const fetchArgs = ['fetch', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`];
  const fetchCommand = `git ${fetchArgs.join(' ')}`;
  const resetCommand = 'git reset --hard <verified-origin-commit>';
  const gitDirectory = runGit(
    commandRunner,
    ['rev-parse', '--absolute-git-dir'],
    options.cwd
  ).trim();
  let originUrl: string | null;
  try {
    originUrl = runGit(commandRunner, ['remote', 'get-url', 'origin'], options.cwd).trim();
  } catch {
    // A local repository without an origin can still describe the sync preview.
    originUrl = null;
  }
  const previousCommit = runGit(commandRunner, ['rev-parse', 'HEAD'], options.cwd).trim();
  const trackedDiff = readTrackedDiff(commandRunner, options.cwd);
  const target = readResetTarget(commandRunner, branch, options.cwd);
  const discardRisks = getDiscardRisks(status, target);
  const hasDiscardRisk = discardRisks.length > 0;
  const statusFingerprint = hashOperationContent(
    JSON.stringify({
      branch: status.branch,
      head: previousCommit,
      staged: status.staged,
      unstaged: status.unstaged,
      untracked: status.untracked,
      ahead: status.ahead,
    })
  );
  const operationPlan = createOperationPlan({
    risk: 'high',
    confirmationRequired: !options.yes,
    subjects: [
      `git:${status.branch}`,
      `git-repository-sha256:${hashOperationContent(JSON.stringify([gitDirectory, originUrl]))}`,
      `git-head:${previousCommit}`,
      `git-target:${target?.commit ?? 'not-fetched'}`,
      `git-diff-sha256:${hashOperationContent(trackedDiff)}`,
      ...Array.from(target?.collisions.keys() ?? [], (file) => `git-obstructing-path:${file}`),
      ...(target?.collisions.size
        ? [
            `git-obstructing-content-sha256:${hashOperationContent(JSON.stringify([...target.collisions]))}`,
          ]
        : []),
      `git-status-sha256:${statusFingerprint}`,
      hasDiscardRisk ? DISCARD_REQUIRED : 'git-discard-risk:no',
    ],
    reads: [
      'current Git branch',
      'Git worktree identity and origin fetch URL',
      'current HEAD commit',
      'current Git status',
      'tracked Git diff',
      'origin branch history',
      'untracked and ignored reset collisions',
    ],
    executes: [fetchCommand, resetCommand],
    network: ['git remote origin'],
    notes: [
      `This command will fetch remote updates and hard-reset your local \`${status.branch}\` branch to \`origin/${status.branch}\`.`,
      'WARNING: Any local uncommitted changes or diverged local commits will be discarded.',
      'Discard risks are checked against origin/<branch> again after fetching, including untracked and ignored paths that obstruct the reset.',
      ...(target
        ? []
        : [
            'The origin branch is not available locally; discard risk will be verified after fetching.',
          ]),
      ...(hasDiscardRisk
        ? [
            `Local discard risk: ${discardRisks.join(', ')}.`,
            'Confirmed sync requires both --yes and --discard-local while local discard risk is present.',
          ]
        : ['No tracked local changes or local ahead commits detected.']),
      ...(status.untracked.length > 0
        ? [
            `Untracked files detected: ${status.untracked.length}; obstructing paths require --discard-local because git reset --hard can delete them.`,
          ]
        : []),
    ],
  });

  if (!options.yes) {
    return {
      schemaVersion: 1,
      status: 'preview',
      branch: status.branch,
      previousCommit,
      currentCommit: previousCommit,
      output: hasDiscardRisk
        ? `Preview: ZaoWu will run \`${fetchCommand}\` and \`${resetCommand}\`. Re-run with --yes --discard-local only if the local discard risk is acceptable.`
        : `Preview: ZaoWu will run \`${fetchCommand}\` and \`${resetCommand}\`.`,
      operationPlan,
    };
  }
  assertOperationPlanFingerprint(options.expectedPlanFingerprint, operationPlan, true, ZaoWuError);
  requireDiscardConfirmation(discardRisks, options.discardLocal);

  try {
    runGit(commandRunner, fetchArgs, options.cwd);
  } catch {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not fetch the branch from origin.',
      why: `Git could not fetch refs/heads/${branch} from the configured origin.`,
      fix: 'Check the remote branch name, repository access, and network connection before retrying.',
    });
  }
  const currentBranch = readBranch(commandRunner, options.cwd);
  const currentHead = runGit(commandRunner, ['rev-parse', 'HEAD'], options.cwd).trim();
  const currentStatus = getStatus(commandRunner, options);
  if (
    currentBranch !== branch ||
    currentHead !== previousCommit ||
    readTrackedDiff(commandRunner, options.cwd) !== trackedDiff ||
    JSON.stringify([currentStatus.staged, currentStatus.unstaged, currentStatus.untracked]) !==
      JSON.stringify([status.staged, status.unstaged, status.untracked])
  ) {
    throw new ZaoWuError({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'Local Git state changed during synchronization.',
      why: 'The branch, HEAD, or working tree changed while fetching remote updates.',
      fix: 'Review a fresh `zw dev sync` preview before retrying.',
    });
  }
  const fetchedTarget = readResetTarget(commandRunner, branch, options.cwd);
  if (!fetchedTarget) {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Origin branch was not found after fetching.',
      why: `ZaoWu could not resolve refs/remotes/origin/${branch}.`,
      fix: 'Check that the branch exists on origin and that the fetch refspec includes it.',
    });
  }
  requireDiscardConfirmation(getDiscardRisks(currentStatus, fetchedTarget), options.discardLocal);
  const changedCollision = Array.from(fetchedTarget.collisions).some(([file, digest]) => {
    const reviewed = target?.collisions.get(file);
    return reviewed ? digest !== reviewed : Boolean(options.expectedPlanFingerprint);
  });
  if (
    changedCollision ||
    (options.expectedPlanFingerprint &&
      target?.commit !== fetchedTarget.commit &&
      fetchedTarget.ahead > 0)
  ) {
    throw new ZaoWuError({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'Discard risk changed after fetching.',
      why: 'The fetched branch would discard local commits, paths, or file contents outside the reviewed plan.',
      fix: 'Preview the updated origin branch with `zw dev sync` and review its discard risks.',
    });
  }
  try {
    runGit(commandRunner, ['reset', '--hard', fetchedTarget.commit], options.cwd);
  } catch {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Git reset failed.',
      why: `Git could not reset the working tree to the verified commit ${fetchedTarget.commit}.`,
      fix: 'Inspect git status and working tree permissions before retrying.',
    });
  }
  const currentCommit = runGit(commandRunner, ['rev-parse', 'HEAD'], options.cwd).trim();
  return {
    schemaVersion: 1,
    status: 'ok',
    branch: status.branch,
    previousCommit,
    currentCommit,
    output: `Successfully synchronized branch \`${status.branch}\` to \`origin/${status.branch}\`.`,
    operationPlan,
  };
};
