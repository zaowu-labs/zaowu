import { assertOperationPlanFingerprint, ZaoWuError } from '@zaowu-labs/core';
import type { AutomationPlanResult } from './contracts.js';
import { createExecutionSandbox } from './policy.js';
import { planSteps } from './plan.js';
import { workflowStepError } from './write-targets.js';

function mismatch(): never {
  throw new ZaoWuError({
    code: 'OPERATION_PLAN_MISMATCH',
    message: 'The workflow plan is no longer current.',
    why: 'The saved steps, operations or file permissions no longer match the planned workflow. No step ran.',
    fix: 'Generate a fresh preview from the original workflow and confirm it again.',
  });
}

// Check every step before any destination probe or write. Reuse planning
// rules and keep caller mutations out of the asynchronous execution phase.
export function executionSnapshot(input: AutomationPlanResult): AutomationPlanResult {
  try {
    const plan = structuredClone(input);
    const { workflow, policy, sandbox, steps } = plan;
    const expectedSandbox = createExecutionSandbox(plan.filePath, policy);
    if (
      plan.schemaVersion !== 1 ||
      plan.status !== 'ok' ||
      policy.schemaVersion !== 1 ||
      (policy.fileWrites !== 'prompt' && policy.fileWrites !== 'blocked') ||
      sandbox.schemaVersion !== expectedSandbox.schemaVersion ||
      sandbox.root !== expectedSandbox.root ||
      sandbox.shellCommands !== expectedSandbox.shellCommands ||
      sandbox.network !== expectedSandbox.network ||
      policy.shell !== 'blocked' ||
      policy.network !== 'blocked' ||
      (policy.fileWrites === 'prompt' && workflow.permissions.fileWrites !== 'prompt') ||
      sandbox.workflowDirectory !== expectedSandbox.workflowDirectory ||
      sandbox.fileWrites !== expectedSandbox.fileWrites ||
      steps.length !== workflow.steps.length
    )
      mismatch();
    const expected = planSteps(plan);
    for (const [i, step] of steps.entries()) {
      const current = expected[i];
      if (
        step.index !== current.index ||
        step.name !== current.name ||
        step.action !== current.action ||
        step.blocked !== current.blocked ||
        step.policyDecision !== current.policyDecision ||
        step.requiredPermission !== current.requiredPermission
      )
        mismatch();
      if (step.action === 'writeFile' && step.contentSha256 !== current.contentSha256)
        throw workflowStepError(
          step.name,
          'The planned file content no longer matches its content fingerprint.',
          'Re-run the workflow preview and confirm the current operation plan.'
        );
      // A missing destination is an existing skip condition. Never restore it
      // from the workflow and accidentally turn a skipped step into a write.
      if (
        (step.targetPath !== undefined && step.targetPath !== current.targetPath) ||
        step.preview !== current.preview ||
        step.contentLength !== current.contentLength
      )
        mismatch();
      assertOperationPlanFingerprint(
        current.operationPlan.fingerprint,
        step.operationPlan,
        true,
        ZaoWuError
      );
    }
    return plan;
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;
    return mismatch();
  }
}
