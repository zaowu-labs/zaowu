import type { AutomationPlanStep, AutomationPlanResult } from './contracts.js';
import { createStepOperationPlan, resolveWorkflowWritePath } from './operations.js';
import { validateWorkflowContent, getStepActionCount } from './validation.js';
import {
  SUPPORTED_WORKFLOW_VERSION,
  MAX_WRITE_FILE_CHARACTERS,
  AUTO_RESULT_SCHEMA_VERSION,
} from './policy.js';
import { getMissingVariables, substituteVariables } from './variables.js';
import { checkShellSafety } from './shell-safety.js';
import { hashOperationContent } from '@zaowu-labs/core';
import { readWorkflowFile } from './workflow-file.js';
import { checkWriteTargets } from './write-targets.js';

/**
 * Builds one plan step plus its embedded operation plan from a single set of
 * fields, so the step and the plan the user confirms can never disagree.
 */
const createPlanStep = (
  index: number,
  name: string,
  fields: {
    action: AutomationPlanStep['action'];
    preview: string;
    blocked: boolean;
    reason?: string;
    requiredPermission?: AutomationPlanStep['requiredPermission'];
    targetPath?: string;
    contentLength?: number;
    contentSha256?: string;
  }
): AutomationPlanStep => ({
  index: index + 1,
  name,
  action: fields.action,
  preview: fields.preview,
  targetPath: fields.targetPath,
  contentLength: fields.contentLength,
  contentSha256: fields.contentSha256,
  blocked: fields.blocked,
  requiredPermission: fields.requiredPermission,
  policyDecision: fields.blocked ? 'blocked' : 'allowed',
  reason: fields.reason,
  operationPlan: createStepOperationPlan(fields),
});

export function planSteps(
  validation: Pick<AutomationPlanResult, 'workflow' | 'sandbox' | 'policy'>
) {
  return validation.workflow.steps.map((step, index): AutomationPlanStep => {
    if (validation.workflow.version !== SUPPORTED_WORKFLOW_VERSION)
      return createPlanStep(index, step.name, {
        action: 'unsupported',
        preview: '',
        blocked: true,
        reason: 'Unsupported workflow version; use version: 1.',
      });
    const missingVariables = getMissingVariables(step, validation.workflow.variables);
    const actionCount = getStepActionCount(step);

    if (actionCount > 1) {
      return createPlanStep(index, step.name, {
        action: 'unsupported',
        preview: '',
        blocked: true,
        reason: 'Step declares multiple actions; choose exactly one action.',
      });
    }

    if (missingVariables.length > 0) {
      const action = step.run
        ? 'shell'
        : step.message
          ? 'message'
          : step.writeFile
            ? 'writeFile'
            : 'unsupported';

      return createPlanStep(index, step.name, {
        action,
        preview: step.message ?? step.run ?? step.writeFile?.path ?? '',
        blocked: true,
        reason: `Missing variable(s): ${missingVariables.join(', ')}`,
        requiredPermission: step.run ? 'shell' : step.writeFile ? 'fileWrites' : undefined,
      });
    }

    if (step.run) {
      const preview = substituteVariables(step.run, validation.workflow.variables);
      const safetyError = checkShellSafety(preview);
      const isBlocked = validation.policy.shell === 'blocked' || !!safetyError;

      return createPlanStep(index, step.name, {
        action: 'shell',
        preview,
        blocked: isBlocked,
        reason: safetyError
          ? safetyError
          : isBlocked
            ? 'Shell execution is disabled in this foundation version.'
            : undefined,
        requiredPermission: 'shell',
      });
    }

    if (step.message) {
      return createPlanStep(index, step.name, {
        action: 'message',
        preview: substituteVariables(step.message, validation.workflow.variables),
        blocked: false,
      });
    }

    if (step.writeFile) {
      const requestedPath = substituteVariables(step.writeFile.path, validation.workflow.variables);
      const contentPreview = substituteVariables(
        step.writeFile.content,
        validation.workflow.variables
      );
      const resolvedPath = resolveWorkflowWritePath(
        validation.sandbox.workflowDirectory,
        requestedPath
      );
      const contentTooLarge = contentPreview.length > MAX_WRITE_FILE_CHARACTERS;
      const isBlocked =
        validation.policy.fileWrites !== 'prompt' ||
        Boolean(resolvedPath.reason) ||
        contentTooLarge;

      return createPlanStep(index, step.name, {
        action: 'writeFile',
        preview: `write ${requestedPath} (${contentPreview.length} chars)`,
        targetPath: resolvedPath.targetPath,
        contentLength: contentPreview.length,
        contentSha256: hashOperationContent(contentPreview),
        blocked: isBlocked,
        reason:
          resolvedPath.reason ??
          (contentTooLarge
            ? `writeFile.content exceeds the ${MAX_WRITE_FILE_CHARACTERS}-character limit.`
            : undefined) ??
          (isBlocked
            ? validation.workflow.permissions.fileWrites === 'prompt'
              ? 'File writes are blocked for an invalid workflow version.'
              : 'File writes require permissions.fileWrites: prompt.'
            : undefined),
        requiredPermission: 'fileWrites',
      });
    }

    return createPlanStep(index, step.name, {
      action: 'unsupported',
      preview: '',
      blocked: true,
      reason: 'Step has no supported action.',
    });
  });
}

export const planWorkflowContent = (
  content: string,
  filePath = 'workflow.yml'
): AutomationPlanResult => {
  const validation = validateWorkflowContent(content, filePath);
  const steps = planSteps(validation);
  return {
    schemaVersion: AUTO_RESULT_SCHEMA_VERSION,
    status: 'ok',
    filePath,
    workflow: validation.workflow,
    policy: validation.policy,
    sandbox: validation.sandbox,
    steps,
    warnings: validation.warnings,
  };
};

export const planWorkflowFile = async (filePath: string): Promise<AutomationPlanResult> => {
  const plan = planWorkflowContent(await readWorkflowFile(filePath), filePath);
  const targets = await checkWriteTargets(plan, 'preview');
  for (const step of plan.steps) {
    const resolved = targets.get(step.index);
    if (resolved) step.resolvedTargetPath = resolved;
  }
  return plan;
};
