import { formatFindings } from '../review-findings.js';
import {
  type DomainActionHandler,
  hasFlag,
  createOperationPlan,
  result,
  withOperationPlan,
  assertOperationPlanFingerprint,
  formatCounts,
  formatList,
  formatOperationPlan,
} from '../handler-utils.js';
import {
  prepareDevCommit,
  previewDevCommit,
  buildDevAiCommitPrompt,
  DEV_AI_DIFF_CHARACTER_LIMIT,
  applyDevAiCommitSuggestion,
} from '@zaowu-labs/dev';
import { resolveAiProvider } from '../ai-selection.js';
import { buildAiOperationPlan, buildAiConfirmCommand, formatAiPreviewHuman } from './dev-ai.js';
import { askAI } from '@zaowu-labs/ai';

export const handleDevCommit: DomainActionHandler = async (_args, context) => {
  const snapshot = hasFlag(context.parsed, '--ai')
    ? prepareDevCommit(context.commandRunner, context.cwd)
    : undefined;
  const preview = snapshot?.result ?? previewDevCommit(context.commandRunner, { cwd: context.cwd });
  let payload = preview;
  let operationPlan = createOperationPlan({
    risk: 'low',
    reads: ['staged git diff', 'staged git diff hunks'],
    executes: ['git diff --cached'],
    notes: ['No Git state is modified.'],
  });

  if (snapshot) {
    const { diffText } = snapshot;
    const prompt = buildDevAiCommitPrompt(diffText);
    const ai = await resolveAiProvider(context);

    operationPlan = buildAiOperationPlan(ai, prompt, context, {
      digest: snapshot.digest,
      isReview: false,
      reviewUsesWorktree: false,
      diffCharacters: diffText.length,
      includedDiffCharacters: Math.min(diffText.length, DEV_AI_DIFF_CHARACTER_LIMIT),
    });

    if (ai.provider.network && !context.yes) {
      const confirmCommand = buildAiConfirmCommand(
        context,
        ['zw', 'dev', 'commit'],
        ai,
        operationPlan
      );
      const human = formatAiPreviewHuman(
        'ZaoWu Dev Commit',
        ai,
        operationPlan,
        confirmCommand,
        preview.summary
      );

      return result(
        context,
        withOperationPlan({ ...preview, status: 'preview' as const }, operationPlan),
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

    payload =
      ai.providerId === 'echo'
        ? { ...preview, method: 'echo' }
        : applyDevAiCommitSuggestion(preview, response.output);
  } else {
    assertOperationPlanFingerprint(context, operationPlan);
  }

  const human = [
    'ZaoWu Dev Commit',
    '',
    'No Git state was modified.',
    `Method: ${payload.method === 'ai-assisted' ? 'local heuristics + AI suggestion' : payload.method === 'echo' ? 'local heuristics; Echo is a diagnostic, not a model' : 'local heuristic rules'}`,
    '',
    `Files: ${payload.summary.files.length}`,
    `Changes: +${payload.summary.additions}/-${payload.summary.deletions}`,
    '',
    'Categories:',
    formatCounts(payload.summary.categories),
    '',
    'Suggested commit:',
    payload.message,
    '',
    'Suggested body:',
    formatList(payload.suggestion.body),
    '',
    'Findings:',
    ...formatFindings(payload.findings),
    '',
    'Recommended checks:',
    formatList(payload.recommendedChecks),
    '',
    formatOperationPlan(operationPlan),
  ].join('\n');

  return result(context, withOperationPlan(payload, operationPlan), human);
};
