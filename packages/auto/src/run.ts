import type { AutomationRunResult } from './contracts.js';
import { runWorkflowPlan } from './execution.js';
import { planWorkflowFile } from './plan.js';

export const runWorkflowFile = async (
  filePath: string,
  options: { yes?: boolean } = {}
): Promise<AutomationRunResult> => runWorkflowPlan(await planWorkflowFile(filePath), options);
