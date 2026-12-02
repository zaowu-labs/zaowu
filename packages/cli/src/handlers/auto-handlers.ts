import { diagnosticResult } from '../output.js';
import { planWorkflowFile, runWorkflowPlan, validateWorkflowFile } from '@zaowu-labs/auto';
import {
  assertOperationPlanFingerprint,
  createOperationPlan,
  hashOperationContent,
  formatConfirmation,
  formatLabeledList,
  formatOperationPlan,
  formatPolicy,
  formatSandbox,
  requireTarget,
  resolveFileTarget,
  result,
  withOperationPlan,
  type DomainActionHandler,
} from '../handler-utils.js';

export const handleAutoValidate: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw auto validate'));
  const validation = await validateWorkflowFile(target);
  const human = [
    'ZaoWu Auto Validate',
    '',
    `File: ${validation.filePath}`,
    `Workflow: ${validation.workflow.name}`,
    `Version: ${validation.workflow.version}`,
    `Steps: ${validation.workflow.steps.length}`,
    '',
    'Policy:',
    formatPolicy(validation.policy),
    '',
    'Sandbox:',
    formatSandbox(validation.sandbox),
    '',
    formatLabeledList('Warnings', validation.warnings),
  ].join('\n');

  return diagnosticResult(context, validation, human, validation.warnings.length === 0);
};

export const handleAutoRun: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw auto run'));
  const plan = await planWorkflowFile(target);
  const readySteps = plan.steps
    .filter(
      (step) =>
        (step.action === 'message' || step.action === 'shell' || step.action === 'writeFile') &&
        !step.blocked
    )
    .map((step) => step.name);
  const writeTargets = plan.steps
    .filter((step) => step.action === 'writeFile' && !step.blocked && step.targetPath)
    .map((step) => step.targetPath!);
  const writeSubjects = plan.steps
    .filter((step) => step.action === 'writeFile' && !step.blocked && step.contentSha256)
    .flatMap((step) => [
      `step:${step.name}`,
      `content-sha256:${step.contentSha256}`,
      `content-length:${step.contentLength ?? 0}`,
    ]);
  const blockedSteps = plan.steps
    .filter((step) => step.blocked)
    .map((step) => `${step.name}: ${step.reason ?? 'blocked'}`);
  const operationPlan = createOperationPlan({
    risk: writeTargets.length > 0 ? 'high' : 'medium',
    confirmationRequired: !context.yes,
    subjects: [
      `workflow:${plan.filePath}`,
      `steps-sha256:${hashOperationContent(JSON.stringify(plan.steps))}`,
      ...writeSubjects,
    ],
    reads: [plan.filePath],
    writes: writeTargets,
    notes: [
      'Workflow runs preview by default.',
      `Policy shell: ${plan.policy.shell}.`,
      `Policy fileWrites: ${plan.policy.fileWrites}.`,
      `Sandbox shellCommands: ${plan.sandbox.shellCommands}.`,
      `Sandbox fileWrites: ${plan.sandbox.fileWrites}.`,
      `Ready steps: ${readySteps.length > 0 ? readySteps.join(', ') : 'none'}.`,
      `Blocked steps: ${blockedSteps.length > 0 ? blockedSteps.join('; ') : 'none'}.`,
      'Shell steps remain blocked in this foundation version, including with --yes.',
      'writeFile steps can only create new files inside the workflow directory.',
    ],
  });
  assertOperationPlanFingerprint(context, operationPlan);

  const run = await runWorkflowPlan(plan, { yes: context.yes });
  const human = [
    'ZaoWu Auto Run',
    '',
    `Status: ${run.status}`,
    `Workflow: ${run.workflow.name}`,
    `Version: ${run.workflow.version}`,
    ...(!context.yes ? ['', 'Planned steps:', ...plan.steps.map(formatAutoPlanStep)] : []),
    '',
    'Sandbox:',
    formatSandbox(run.sandbox),
    '',
    formatOperationPlan(operationPlan),
    '',
    'Executed:',
    ...(run.executed.length > 0 ? run.executed.map((item) => `- ${item}`) : ['- none']),
    '',
    'Skipped:',
    ...(run.skipped.length > 0 ? run.skipped.map((item) => `- ${item}`) : ['- none']),
    '',
    'Receipts:',
    ...(run.receipts.length > 0
      ? run.receipts.map((receipt) => {
          const target = receipt.targetPath ? `; target: ${receipt.targetPath}` : '';
          const hash = receipt.contentSha256 ? `; sha256: ${receipt.contentSha256}` : '';
          const length =
            receipt.contentLength !== undefined ? `; length: ${receipt.contentLength}` : '';

          return `- ${receipt.index}. ${receipt.name} [${receipt.action}] ${receipt.status}: ${receipt.detail}${target}${hash}${length}`;
        })
      : ['- none']),
    ...(!context.yes && readySteps.length
      ? [
          '',
          'To run the ready steps, use:',
          '  ' +
            formatConfirmation(context.parsed, [
              'zw',
              'auto',
              'run',
              '--yes',
              '--plan-fingerprint',
              operationPlan.fingerprint,
              '--',
              plan.filePath,
            ]),
        ]
      : []),
  ].join('\n');

  return result(context, withOperationPlan(run, operationPlan), human);
};

const formatAutoPlanStep = (
  step: Awaited<ReturnType<typeof planWorkflowFile>>['steps'][number]
): string => {
  const state = step.blocked ? 'blocked' : 'ready';
  const confirmation = step.operationPlan.confirmationRequired ? 'yes' : 'no';
  const details = [
    step.targetPath ? `target: ${step.targetPath}` : undefined,
    step.resolvedTargetPath && step.resolvedTargetPath !== step.targetPath
      ? `resolved target: ${step.resolvedTargetPath}`
      : undefined,
    step.contentSha256 ? `sha256: ${step.contentSha256}` : undefined,
    step.contentLength !== undefined ? `length: ${step.contentLength}` : undefined,
    step.reason ? `reason: ${step.reason}` : undefined,
  ].filter((item): item is string => Boolean(item));
  const suffix = details.length > 0 ? `; ${details.join('; ')}` : '';

  return `${step.index}. ${step.name} [${step.action}] ${state} (${step.policyDecision}; risk: ${step.operationPlan.risk}; confirmation: ${confirmation}${suffix}) - ${step.preview}`;
};

export const handleAutoPlan: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw auto plan'));
  const plan = await planWorkflowFile(target);
  const human = [
    'ZaoWu Auto Plan',
    '',
    `File: ${plan.filePath}`,
    `Workflow: ${plan.workflow.name}`,
    `Version: ${plan.workflow.version}`,
    '',
    'Policy:',
    formatPolicy(plan.policy),
    '',
    'Sandbox:',
    formatSandbox(plan.sandbox),
    '',
    ...plan.steps.map((step) => formatAutoPlanStep(step)),
    '',
    formatLabeledList('Warnings', plan.warnings),
  ].join('\n');

  return diagnosticResult(
    context,
    plan,
    human,
    !plan.warnings.length && !plan.steps.some((step) => step.blocked)
  );
};
