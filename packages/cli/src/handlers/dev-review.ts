import { reviewChecks } from '../review-findings.js';
import { formatReview } from '../review-output.js';
import {
  type DomainHandlerContext,
  hasFlag,
  getValue,
  type DomainActionHandler,
  createOperationPlan,
  result,
  withOperationPlan,
  assertOperationPlanFingerprint,
} from '../handler-utils.js';
import {
  type DevReviewMode,
  prepareDevReview,
  prepareBranchReview,
  reviewDevChanges,
  reviewWorktreeWithUntracked,
  reviewWithImpact,
  prepareDevAiReview,
  parseDevAiReviewFindings,
} from '@zaowu-labs/dev';
import { resolveAiProvider } from '../ai-selection.js';
import { buildAiOperationPlan, buildAiConfirmCommand, formatAiPreviewHuman } from './dev-ai.js';
import { diagnosticResult } from '../output.js';
import { askAI } from '@zaowu-labs/ai';

const resolveReviewMode = (
  context: DomainHandlerContext
): { mode: DevReviewMode; modeFlags: string[] } => {
  if (hasFlag(context.parsed, '--staged')) {
    return { mode: 'staged', modeFlags: ['--staged'] };
  }

  if (hasFlag(context.parsed, '--worktree')) {
    return { mode: 'worktree', modeFlags: ['--worktree'] };
  }

  return { mode: 'auto', modeFlags: [] };
};

async function selectReview(context: DomainHandlerContext, mode: DevReviewMode) {
  const { commandRunner: runner, cwd, parsed } = context;
  const base = getValue(parsed, '--base');
  const publicApi = hasFlag(parsed, '--public-api');
  if (hasFlag(parsed, '--ai')) {
    // Capture the exact patch once for the preview and approval digest.
    const snapshot =
      base === undefined
        ? prepareDevReview(runner, cwd, mode)
        : prepareBranchReview(runner, cwd, base, true);
    return { review: snapshot.result, snapshot };
  }
  if (hasFlag(parsed, '--include-untracked'))
    return { review: await reviewWorktreeWithUntracked(runner, cwd, { publicApi }) };
  if (publicApi || hasFlag(parsed, '--impact'))
    return {
      review: await reviewWithImpact(runner, cwd, base === undefined ? mode : { base }, {
        publicApi,
      }),
    };
  if (base !== undefined) return { review: prepareBranchReview(runner, cwd, base).result };
  return { review: reviewDevChanges(runner, { cwd, mode }) };
}

export const handleDevReview: DomainActionHandler = async (_args, context) => {
  const { mode, modeFlags } = resolveReviewMode(context);
  const { review, snapshot } = await selectReview(context, mode);
  const impact = review.impact;
  const reviewUsesWorktree = review.source === 'working-tree';
  const range = review.source === 'branch' ? review.range : undefined;
  const committed = range
    ? {
        reads: [
          'Local base ' + range.baseRef + ' at ' + range.baseCommit,
          'Committed patch from ' + range.mergeBase + ' to ' + range.headCommit,
        ],
        executes: [
          'git rev-parse --verify',
          'git merge-base --all',
          'git diff ' + range.mergeBase + ' ' + range.headCommit,
        ],
      }
    : undefined;
  let payload = review;
  let operationPlan = createOperationPlan({
    risk: 'low',
    reads: [
      ...(committed
        ? committed.reads
        : reviewUsesWorktree
          ? ['working-tree git diff', 'untracked git file list']
          : ['staged git diff']),
      ...(impact
        ? [
            'tracked JS/TS and Python sources, package.json manifests and tsconfig.json mappings from the selected scope',
          ]
        : []),
      ...(impact?.untracked
        ? [
            'nonignored, untracked local source files and project metadata (' +
              impact.untracked.included.length +
              ' included)',
          ]
        : []),
    ],
    executes: [
      ...(impact?.untracked?.included.length ? ['git rev-parse --show-toplevel'] : []),
      ...(committed
        ? committed.executes
        : reviewUsesWorktree
          ? ['git diff', 'git ls-files --others --exclude-standard --full-name -z -- :/']
          : ['git diff --cached']),
      ...(impact && committed
        ? ['git ls-tree -r', 'git cat-file --batch']
        : impact
          ? ['git ls-files --stage', 'git cat-file --batch', 'git diff --raw --patch']
          : []),
    ],
    notes: [
      'No Git state is modified.',
      ...(impact?.publicApi
        ? [
            'Compare local public package exports, values, type-only inputs and outputs, accepted argument counts and callable types using standard libraries selected by package metadata and tsconfig.json. No project code runs.',
          ]
        : []),
    ],
  });

  if (snapshot) {
    const { diffText } = snapshot;
    const { prompt, evidence, includedDiffCharacters } = prepareDevAiReview(diffText);
    const ai = await resolveAiProvider(context);

    operationPlan = buildAiOperationPlan(ai, prompt, context, {
      digest: snapshot.digest,
      committed,
      isReview: true,
      reviewUsesWorktree,
      diffCharacters: diffText.length,
      includedDiffCharacters,
    });

    if (ai.provider.network && !context.yes) {
      const confirmCommand = buildAiConfirmCommand(
        context,
        ['zw', 'dev', 'review', ...(range ? ['--base', range.baseRef] : modeFlags)],
        ai,
        operationPlan
      );
      const human = formatAiPreviewHuman(
        'ZaoWu Dev Review',
        ai,
        operationPlan,
        confirmCommand,
        review.summary
      );

      return result(
        context,
        withOperationPlan({ ...review, status: 'preview' as const }, operationPlan),
        human
      );
    }

    // The fingerprint must be verified before any provider request is sent.
    assertOperationPlanFingerprint(context, operationPlan);

    const response = await askAI({
      signal: context.signal,
      prompt,
      provider: ai.providerId,
      model: ai.requestedModel,
      expectedTarget: ai.target,
      allowNetwork: context.yes,
    });

    payload = {
      ...review,
      method: ai.providerId === 'echo' ? 'echo' : 'ai-assisted',
      findings:
        ai.providerId === 'echo'
          ? review.findings
          : [
              ...review.findings,
              ...parseDevAiReviewFindings(response.output, evidence).map((finding) => ({
                ...finding,
                origin: 'ai' as const,
              })),
            ],
    };
  } else {
    assertOperationPlanFingerprint(context, operationPlan);
  }

  const checks = reviewChecks(payload);
  const human = context.json ? '' : formatReview(payload, operationPlan, checks);
  const report = withOperationPlan(payload, operationPlan);
  if (!hasFlag(context.parsed, '--strict')) return result(context, report, human);
  const passed = Object.values(checks).every((count) => count === 0);
  return diagnosticResult(context, { ...report, reviewChecks: checks }, human, passed);
};
