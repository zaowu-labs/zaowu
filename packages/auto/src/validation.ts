import type { AutomationStep, AutomationValidationResult } from './contracts.js';
import {
  MAX_WORKFLOW_CHARACTERS,
  SUPPORTED_WORKFLOW_VERSION,
  MAX_WRITE_FILE_CHARACTERS,
  createExecutionPolicy,
  AUTO_RESULT_SCHEMA_VERSION,
  createExecutionSandbox,
} from './policy.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { parseWorkflow, stripWorkflowMetadata } from './parse.js';
import { checkShellSafety } from './shell-safety.js';
import { getMissingVariables } from './variables.js';
import { readWorkflowFile } from './workflow-file.js';

export const getStepActionCount = (step: AutomationStep): number =>
  [step.message, step.run, step.writeFile].filter((value) => value !== undefined).length;

export const validateWorkflowContent = (
  content: string,
  filePath = 'workflow.yml'
): AutomationValidationResult => {
  if (content.length > MAX_WORKFLOW_CHARACTERS) {
    throw new ZaoWuError({
      code: 'WORKFLOW_PARSE_FAILED',
      message: 'Workflow file is too large.',
      why: `ZaoWu limits workflow files to ${MAX_WORKFLOW_CHARACTERS} characters, but \`${filePath}\` contains ${content.length}.`,
      fix: 'Split the workflow into smaller files and keep generated content in bounded writeFile steps.',
    });
  }

  const parsedWorkflow = parseWorkflow(content, filePath);
  const workflow = stripWorkflowMetadata(parsedWorkflow);
  const warnings: string[] = [];

  if (parsedWorkflow.versionWarning) {
    warnings.push(parsedWorkflow.versionWarning);
  }

  warnings.push(...parsedWorkflow.permissionWarnings);

  if (workflow.version !== SUPPORTED_WORKFLOW_VERSION) {
    warnings.push(
      `Workflow version ${workflow.version} is not supported; this foundation version expects ${SUPPORTED_WORKFLOW_VERSION}.`
    );
  }

  if (workflow.steps.length === 0) {
    warnings.push('Workflow has no steps.');
  }

  for (const step of workflow.steps) {
    if (!step.name.trim()) {
      warnings.push('A workflow step has an empty name.');
    }

    const actionCount = getStepActionCount(step);

    if (actionCount === 0) {
      warnings.push(`Step \`${step.name}\` has no supported action.`);
    }

    if (actionCount > 1) {
      warnings.push(`Step \`${step.name}\` declares multiple actions; choose exactly one action.`);
    }

    if (step.run) {
      const safetyError = checkShellSafety(step.run);
      if (safetyError) {
        warnings.push(`Step \`${step.name}\` safety violation: ${safetyError}`);
      }
      warnings.push(
        `Step \`${step.name}\` uses shell execution, which this first version will not run.`
      );
    }

    if (step.writeFile) {
      if (!step.writeFile.path.trim()) {
        warnings.push(`Step \`${step.name}\` writeFile.path is required.`);
      }
      if (workflow.permissions.fileWrites !== 'prompt') {
        warnings.push(
          `Step \`${step.name}\` writes a file, but permissions.fileWrites is not prompt.`
        );
      }
      if (step.writeFile.content.length > MAX_WRITE_FILE_CHARACTERS) {
        warnings.push(
          `Step \`${step.name}\` writeFile.content exceeds the ${MAX_WRITE_FILE_CHARACTERS}-character limit.`
        );
      }
    }

    for (const missingVariable of getMissingVariables(step, workflow.variables)) {
      warnings.push(`Step \`${step.name}\` references undefined variable \`${missingVariable}\`.`);
    }
  }

  const policy = createExecutionPolicy(workflow.permissions);
  if (parsedWorkflow.versionWarning || workflow.version !== SUPPORTED_WORKFLOW_VERSION)
    policy.fileWrites = 'blocked';

  return {
    schemaVersion: AUTO_RESULT_SCHEMA_VERSION,
    status: 'ok',
    filePath,
    workflow,
    policy,
    sandbox: createExecutionSandbox(filePath, policy),
    warnings,
  };
};

export const validateWorkflowFile = async (filePath: string): Promise<AutomationValidationResult> =>
  validateWorkflowContent(await readWorkflowFile(filePath), filePath);
