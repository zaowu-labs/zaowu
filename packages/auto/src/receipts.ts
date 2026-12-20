import { ZaoWuError } from '@zaowu-labs/core';
import type {
  AutomationExecutionReceipt,
  AutomationPlanResult,
  AutomationPlanStep,
  WorkflowErrorReceipt,
} from './contracts.js';

export class WorkflowExecutionError extends ZaoWuError {
  constructor(
    error: ZaoWuError,
    readonly receipts: WorkflowErrorReceipt[]
  ) {
    super({
      ...error.toJSON(),
      message: error.message,
      why: error.why,
      fix: [
        error.fix,
        'Keep completed files. Review their contents and preview only the remaining steps before retrying.',
      ]
        .filter(Boolean)
        .join(' '),
    });
  }
  override toJSON() {
    return { ...super.toJSON(), receipts: this.receipts };
  }
  override formatHuman() {
    return [
      super.formatHuman(),
      '',
      'Step results:',
      ...this.receipts.map(
        (r) => '- ' + r.name + ': ' + r.status + (r.targetPath ? ' (' + r.targetPath + ')' : '')
      ),
    ].join('\n');
  }
}

export const createStepReceipt = <S extends WorkflowErrorReceipt['status']>(
  step: AutomationPlanResult['steps'][number],
  status: S,
  detail: string
) => ({
  index: step.index,
  name: step.name,
  action: step.action,
  status,
  detail,
  targetPath: step.targetPath,
  contentSha256: step.contentSha256,
  contentLength: step.contentLength,
});

export function executionFailure(
  error: ZaoWuError,
  plan: AutomationPlanResult,
  step: AutomationPlanStep,
  done: AutomationExecutionReceipt[]
) {
  const receipts: WorkflowErrorReceipt[] = [...done];
  receipts.push(createStepReceipt(step, 'failed', error.why ?? error.message));
  for (const later of plan.steps.slice(receipts.length)) {
    receipts.push(
      createStepReceipt(
        later,
        later.blocked ? 'blocked' : 'not-run',
        later.blocked ? (later.reason ?? 'blocked') : 'Stopped at an earlier failure.'
      )
    );
  }
  return new WorkflowExecutionError(error, receipts);
}
