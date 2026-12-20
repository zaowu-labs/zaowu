import { type ResolvedAiProvider, providerSetupHint } from '../ai-selection.js';
import {
  type DomainHandlerContext,
  type OperationPlan,
  createOperationPlan,
  createContentOperationSubjects,
  formatConfirmation,
  formatOperationPlan,
} from '../handler-utils.js';
import type { GitChangeSummary } from '@zaowu-labs/dev';

/**
 * Operation plan for an AI-assisted dev command. The exact prompt (instructions
 * plus the truncated diff) is folded into the plan subjects, so the preview
 * fingerprint only authorizes a confirmed run that sends identical content —
 * a diff staged between preview and confirm invalidates the plan.
 */
export const buildAiOperationPlan = (
  ai: ResolvedAiProvider,
  prompt: string,
  context: DomainHandlerContext,
  options: {
    digest: string;
    committed?: { reads: string[]; executes: string[] };
    isReview: boolean;
    reviewUsesWorktree: boolean;
    diffCharacters: number;
    includedDiffCharacters: number;
  }
): OperationPlan => {
  const actionName = options.isReview ? 'review' : 'suggestion';

  return createOperationPlan({
    risk: ai.provider.network ? 'medium' : 'low',
    confirmationRequired: ai.provider.network && !context.yes,
    subjects: [
      'git-snapshot:' + options.digest,
      `ai:${ai.providerId}`,
      `model:${ai.resolvedModel}`,
      ...createContentOperationSubjects(prompt),
    ],
    reads:
      options.committed?.reads ??
      (options.isReview
        ? options.reviewUsesWorktree
          ? ['working-tree git diff', 'untracked git file list']
          : ['staged git diff']
        : ['staged git diff', 'staged git diff hunks']),
    executes:
      options.committed?.executes ??
      (options.isReview
        ? options.reviewUsesWorktree
          ? ['git diff', 'git ls-files --others --exclude-standard --full-name -z -- :/']
          : ['git diff --cached']
        : ['git diff --cached']),
    network: ai.networkTarget ? [ai.networkTarget] : [],
    secrets: ai.provider.requiredEnv,
    notes: [
      `AI diff context: ${options.includedDiffCharacters} of ${options.diffCharacters} characters.${options.includedDiffCharacters < options.diffCharacters ? ' Remaining changes are not sent; stage a smaller change for full coverage.' : ''}`,
      ai.provider.network
        ? `AI ${actionName} sends the diff context to the ${ai.providerId} provider and requires --yes.`
        : `AI ${actionName} was generated using the ${ai.providerId} provider.`,
    ],
  });
};

export const buildAiConfirmCommand = (
  context: DomainHandlerContext,
  commandParts: readonly string[],
  ai: ResolvedAiProvider,
  operationPlan: OperationPlan
): string =>
  formatConfirmation(context.parsed, [
    ...commandParts,
    '--ai',
    '--provider',
    ai.providerId,
    ...(ai.requestedModel ? ['--model', ai.requestedModel] : []),
    '--yes',
    '--plan-fingerprint',
    operationPlan.fingerprint,
  ]);

export const formatAiPreviewHuman = (
  title: string,
  ai: ResolvedAiProvider,
  operationPlan: OperationPlan,
  confirmCommand: string,
  summary: GitChangeSummary
): string => {
  const untracked = new Set(summary.untrackedFiles);
  return [
    title,
    '',
    'Status: preview',
    `Provider: ${ai.providerId} (${ai.provider.name})`,
    `Model: ${ai.resolvedModel}`,
    `Endpoint: ${ai.networkTarget ?? 'local'}`,
    '',
    'Tracked changes before any prompt truncation: +' +
      summary.additions +
      '/-' +
      summary.deletions,
    ...summary.files
      .filter((file) => !untracked.has(file))
      .map((file) => '  - ' + JSON.stringify(file)),
    ...(untracked.size ? ['Excluded untracked paths: ' + untracked.size] : []),
    '',
    formatOperationPlan(operationPlan),
    '',
    'No provider request was sent.',
    ...providerSetupHint(ai.provider),
    '',
    'To send exactly this AI request, run:',
    `  ${confirmCommand}`,
  ].join('\n');
};
