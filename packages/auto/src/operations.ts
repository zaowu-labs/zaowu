import path from 'node:path';
import {
  isPathEscapingDirectory,
  type OperationPlan,
  createOperationPlan,
  hashOperationContent,
} from '@zaowu-labs/core';
import type { AutomationPlanStep } from './contracts.js';

export const resolveWorkflowWritePath = (
  workflowDirectory: string,
  requestedPath: string
): { targetPath?: string; reason?: string } => {
  const trimmedPath = requestedPath.trim();

  if (!trimmedPath) {
    return {
      reason: 'writeFile.path is required.',
    };
  }

  if (path.isAbsolute(trimmedPath)) {
    return {
      reason: 'writeFile.path must be relative to the workflow directory.',
    };
  }

  const targetPath = path.resolve(workflowDirectory, trimmedPath);
  const relativeTarget = path.relative(workflowDirectory, targetPath);

  if (!relativeTarget || isPathEscapingDirectory(workflowDirectory, targetPath)) {
    return {
      reason: 'writeFile.path must name a file inside the workflow directory.',
    };
  }

  return { targetPath };
};

export const createStepOperationPlan = (step: {
  action: AutomationPlanStep['action'];
  preview: string;
  targetPath?: string;
  contentLength?: number;
  contentSha256?: string;
  blocked: boolean;
  reason?: string;
}): OperationPlan => {
  const subjects = [`action:${step.action}`, `policy:${step.blocked ? 'blocked' : 'allowed'}`];
  const blockedNote = step.blocked ? [`Step is blocked: ${step.reason ?? 'blocked'}.`] : [];

  if (step.action === 'shell') {
    return createOperationPlan({
      risk: 'high',
      confirmationRequired: true,
      subjects,
      executes: step.preview ? [step.preview] : [],
      notes: blockedNote,
    });
  }

  if (step.action === 'message') {
    return createOperationPlan({
      risk: 'low',
      confirmationRequired: false,
      subjects: [...subjects, `message-sha256:${hashOperationContent(step.preview)}`],
      notes: [
        ...blockedNote,
        'Message steps do not read files, write files, run shell commands, or use network.',
      ],
    });
  }

  if (step.action === 'writeFile') {
    return createOperationPlan({
      risk: 'medium',
      confirmationRequired: true,
      subjects: [
        ...subjects,
        ...(step.contentSha256 ? [`content-sha256:${step.contentSha256}`] : []),
        ...(step.contentLength !== undefined ? [`content-length:${step.contentLength}`] : []),
      ],
      writes: step.targetPath ? [step.targetPath] : [],
      notes: [
        ...blockedNote,
        'writeFile steps can only create new files inside the workflow directory.',
        'Confirmed runs may check similar output names in a temporary directory beside the outputs.',
      ],
    });
  }

  return createOperationPlan({
    risk: 'low',
    confirmationRequired: false,
    subjects,
    notes: [...blockedNote, 'Unsupported steps have no executable action.'],
  });
};
