import { hashOperationContent, publishTextFile, ZaoWuError } from '@zaowu-labs/core';
import type {
  AutomationExecutionReceipt,
  AutomationPlanResult,
  AutomationRunResult,
} from './contracts.js';
import { substituteVariables } from './variables.js';
import { createStepReceipt, executionFailure } from './receipts.js';
import { executionSnapshot } from './execution-snapshot.js';
import {
  checkWriteTargets,
  resolveSandboxedWriteTarget,
  workflowStepError,
  writeTargetError,
} from './write-targets.js';

/** Hash ordered actions, policy and payloads independently of their presentation. */
export const workflowPlanDigest = (plan: AutomationPlanResult): string =>
  hashOperationContent(
    JSON.stringify({
      policy: plan.policy,
      sandbox: plan.sandbox,
      steps: plan.steps.map((step) => ({
        index: step.index,
        name: step.name,
        action: step.action,
        blocked: step.blocked,
        permission: step.requiredPermission,
        decision: step.policyDecision,
        path: step.targetPath,
        resolved: step.resolvedTargetPath,
        content: step.contentSha256,
        input:
          step.action === 'writeFile'
            ? plan.workflow.steps[step.index - 1]?.writeFile?.path
            : step.preview,
      })),
    })
  );

export const runWorkflowPlan = async (
  plan: AutomationPlanResult,
  { yes }: { yes?: boolean } = {}
): Promise<AutomationRunResult> => {
  const executed: string[] = [];
  const skipped: string[] = [];
  const receipts: AutomationExecutionReceipt[] = [];

  const recordSkip = (
    step: AutomationPlanResult['steps'][number],
    status: 'blocked' | 'skipped',
    detail: string
  ): void => {
    skipped.push(`${step.name}: ${detail}`);
    receipts.push(createStepReceipt(step, status, detail));
  };

  // Check known destination conflicts before any confirmed step creates a file.
  // Each write still resolves the sandbox and uses exclusive creation at execution.
  if (yes) {
    plan = executionSnapshot(plan);
    await checkWriteTargets(plan, 'execute');
  }

  for (const step of plan.steps) {
    try {
      if (step.blocked) {
        recordSkip(step, 'blocked', step.reason ?? 'blocked');
        continue;
      }

      if (!yes) {
        recordSkip(step, 'skipped', 'dry-run');
        continue;
      }

      if (step.action === 'message') {
        executed.push(`${step.name}: ${step.preview}`);
        receipts.push({
          index: step.index,
          name: step.name,
          action: step.action,
          status: 'executed',
          detail: step.preview,
        });
      } else if (step.action === 'writeFile') {
        const workflowStep = plan.workflow.steps[step.index - 1];
        const writeFileAction = workflowStep?.writeFile;
        if (!step.targetPath || !writeFileAction || !step.contentSha256) {
          recordSkip(step, 'skipped', 'missing write target');
          continue;
        }
        const content = substituteVariables(writeFileAction.content, plan.workflow.variables);
        const sandboxedTarget = await resolveSandboxedWriteTarget(
          plan.sandbox.workflowDirectory,
          step.targetPath,
          step.name,
          step.resolvedTargetPath
        );

        try {
          await publishTextFile(sandboxedTarget, content, {
            beforePublish: async () => {
              await resolveSandboxedWriteTarget(
                plan.sandbox.workflowDirectory,
                step.targetPath!,
                step.name,
                sandboxedTarget
              );
            },
          });
        } catch (error) {
          if (error instanceof ZaoWuError) throw error;
          const code = (error as NodeJS.ErrnoException).code;
          if (code === 'ENOSPC' || code === 'EDQUOT')
            throw workflowStepError(
              step.name,
              'The destination is out of space or over quota.',
              'Free disk space or choose another destination.'
            );
          if (code === 'ENOTSUP' || code === 'EPERM')
            throw workflowStepError(
              step.name,
              'The filesystem refused to publish the complete file.',
              'Check permissions and use a filesystem that supports hard links.'
            );
          throw writeTargetError(step, code === 'EEXIST');
        }

        executed.push(`${step.name}: wrote ${step.targetPath}`);
        receipts.push(createStepReceipt(step, 'executed', `wrote ${step.targetPath}`));
      }
    } catch (error) {
      if (!(error instanceof ZaoWuError)) throw error;
      throw executionFailure(error, plan, step, receipts);
    }
  }

  return {
    schemaVersion: 1,
    status: yes ? 'ok' : 'preview',
    filePath: plan.filePath,
    workflow: plan.workflow,
    policy: plan.policy,
    sandbox: plan.sandbox,
    executed,
    skipped,
    receipts,
    plannedSteps: plan.steps,
  };
};
