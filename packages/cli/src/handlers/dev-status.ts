import {
  type DomainActionHandler,
  createOperationPlan,
  formatOperationPlan,
  result,
  withOperationPlan,
  hasFlag,
  formatConfirmation,
} from '../handler-utils.js';
import { getDevStatus, syncDevRepo, requiresLocalDiscard } from '@zaowu-labs/dev';

export const handleDevStatus: DomainActionHandler = async (_args, context) => {
  const status = getDevStatus(context.commandRunner, { cwd: context.cwd });
  const operationPlan = createOperationPlan({
    risk: 'low',
    reads: ['git status'],
    executes: ['git status --porcelain=v1 --branch --untracked-files=normal'],
    notes: ['No Git state is modified.'],
  });
  const human = [
    'ZaoWu Dev Status',
    '',
    `Branch: ${status.branch}`,
    ...(status.ahead || status.behind
      ? [`Upstream: ${status.ahead} ahead, ${status.behind} behind`]
      : []),
    `Clean: ${status.clean ? 'yes' : 'no'}`,
    '',
    `Staged: ${status.staged.length}`,
    ...status.staged.map((file) => `- ${file}`),
    '',
    `Unstaged: ${status.unstaged.length}`,
    ...status.unstaged.map((file) => `- ${file}`),
    '',
    `Untracked: ${status.untracked.length}`,
    ...status.untracked.map((file) => `- ${file}`),
    '',
    formatOperationPlan(operationPlan),
  ].join('\n');

  return result(context, withOperationPlan(status, operationPlan), human);
};

export const handleDevSync: DomainActionHandler = async (_args, context) => {
  const syncResult = syncDevRepo(context.commandRunner, {
    cwd: context.cwd,
    yes: context.yes,
    discardLocal: hasFlag(context.parsed, '--discard-local'),
    expectedPlanFingerprint: context.expectedPlanFingerprint,
  });
  const operationPlan = syncResult.operationPlan;
  const requiresDiscardLocal = requiresLocalDiscard(operationPlan);
  const confirmCommand = formatConfirmation(context.parsed, [
    'zw',
    'dev',
    'sync',
    '--yes',
    ...(requiresDiscardLocal ? ['--discard-local'] : []),
    '--plan-fingerprint',
    operationPlan.fingerprint,
  ]);

  const human = [
    'ZaoWu Dev Sync',
    '',
    `Status: ${syncResult.status}`,
    `Branch: ${syncResult.branch}`,
    `Previous commit: ${syncResult.previousCommit}`,
    `Current commit: ${syncResult.currentCommit}`,
    '',
    formatOperationPlan(operationPlan),
    ...(context.yes ? [] : ['', 'To execute exactly this plan, run:', `  ${confirmCommand}`]),
    '',
    syncResult.output,
  ].join('\n');

  return result(context, withOperationPlan(syncResult, operationPlan), human);
};
