import { lstat, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isPathEscapingDirectory, ZaoWuError } from '@zaowu-labs/core';
import type { AutomationPlanResult, AutomationPlanStep } from './contracts.js';

export const workflowStepError = (stepName: string, why: string, fix: string): ZaoWuError =>
  new ZaoWuError({
    code: 'WORKFLOW_STEP_FAILED',
    message: `Workflow step \`${stepName}\` failed.`,
    why,
    fix,
  });

export const resolveSandboxedWriteTarget = async (
  workflowDirectory: string,
  targetPath: string,
  stepName: string,
  expectedTarget?: string
): Promise<string> => {
  let realWorkflowDirectory: string;
  let realTargetDirectory: string;

  try {
    [realWorkflowDirectory, realTargetDirectory] = await Promise.all([
      realpath(workflowDirectory),
      realpath(path.dirname(targetPath)),
    ]);
  } catch {
    throw workflowStepError(
      stepName,
      `ZaoWu could not resolve the real workflow or target directory for \`${targetPath}\`.`,
      'Use an existing directory inside the workflow directory, then try again.'
    );
  }

  if (isPathEscapingDirectory(realWorkflowDirectory, realTargetDirectory)) {
    throw workflowStepError(
      stepName,
      `ZaoWu refused to follow a linked directory outside the workflow sandbox for \`${targetPath}\`.`,
      'Choose a writeFile.path whose parent directory resolves inside the workflow directory.'
    );
  }

  const target = path.join(realTargetDirectory, path.basename(targetPath));
  if (expectedTarget !== undefined && expectedTarget !== target) {
    throw workflowStepError(
      stepName,
      'The physical output directory changed after planning.',
      'Preview the workflow again and check the resolved output paths.'
    );
  }
  return target;
};

export const writeTargetError = (step: AutomationPlanStep, exists: boolean): ZaoWuError =>
  workflowStepError(
    step.name,
    exists
      ? `ZaoWu refused to overwrite existing file \`${step.targetPath}\`.`
      : `ZaoWu could not access the write target \`${step.targetPath}\`.`,
    exists
      ? 'Choose a new writeFile.path or remove the existing file yourself first.'
      : 'Check the workflow directory permissions, then try again.'
  );

const duplicateWriteTarget = (step: AutomationPlanStep, target: string): ZaoWuError =>
  workflowStepError(
    step.name,
    `Several workflow steps target \`${target}\`.`,
    'Give each writeFile step a different output path.'
  );

export const checkWriteTargets = async (
  plan: AutomationPlanResult,
  phase: 'preview' | 'execute'
): Promise<Map<number, string>> => {
  const resolved = new Map<number, string>();
  const groups = new Map<string, Map<string, AutomationPlanStep>>();
  for (const step of plan.steps) {
    if (
      step.blocked ||
      step.action !== 'writeFile' ||
      !step.targetPath ||
      !step.contentSha256 ||
      !plan.workflow.steps[step.index - 1]?.writeFile
    )
      continue;
    const target = await resolveSandboxedWriteTarget(
      plan.sandbox.workflowDirectory,
      step.targetPath,
      step.name,
      step.resolvedTargetPath
    );
    resolved.set(step.index, target);
    const directory = path.dirname(target);
    const foldedName = path.basename(target).normalize('NFC').toLowerCase().toUpperCase();
    const key = path.join(directory, foldedName);
    const group = groups.get(key) ?? new Map<string, AutomationPlanStep>();
    if (group.has(target)) throw duplicateWriteTarget(step, target);
    group.set(target, step);
    groups.set(key, group);
    try {
      await lstat(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw writeTargetError(step, false);
    }
    throw writeTargetError(step, true);
  }

  if (phase === 'preview') return resolved;

  // Case and Unicode equivalence depend on the destination filesystem. Only
  // probe ambiguous names, under a private directory on that same filesystem.
  for (const [key, group] of groups) {
    if (group.size < 2) continue;
    const directory = path.dirname(key);
    let probe: string;
    try {
      probe = await mkdtemp(path.join(directory, '.zaowu-preflight-'));
    } catch {
      throw workflowStepError(
        group.values().next().value!.name,
        `ZaoWu could not check similar output names inside \`${directory}\`.`,
        'Check directory permissions or choose distinct writeFile names, then try again.'
      );
    }
    try {
      for (const [target, step] of group) {
        try {
          await writeFile(path.join(probe, path.basename(target)), '', { flag: 'wx' });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST')
            throw duplicateWriteTarget(step, target);
          throw writeTargetError(step, false);
        }
      }
    } finally {
      await rm(probe, { recursive: true, force: true });
    }
  }
  return resolved;
};
