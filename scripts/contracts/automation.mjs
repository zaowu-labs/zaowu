import { ok as assert } from 'node:assert/strict';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyAutomation({ root, assertValid, runCliJson, runCliErrorJson }) {
  const auto = await importBuiltPackage('auto');

  const workflowContent =
    'name: contract\nvars:\n  target: ZaoWu\nsteps:\n  - name: hello\n    message: Hello {{target}}\n';
  const validation = auto.validateWorkflowContent(workflowContent);
  const plan = auto.planWorkflowContent(workflowContent);
  const writePlan = await auto.planWorkflowFile(
    path.join(root, 'examples', 'workflows', 'write-file.yml')
  );
  const run = await auto.runWorkflowFile(path.join(root, 'examples', 'workflows', 'message.yml'));

  assert(validation.schemaVersion === 1, 'auto validation result schemaVersion must be 1.');
  assertValid('autoValidate', validation);
  assert(plan.schemaVersion === 1, 'auto plan result schemaVersion must be 1.');
  assert(plan.policy?.schemaVersion === 1, 'auto plan policy schemaVersion must be 1.');
  assert(plan.policy?.shell === 'blocked', 'auto plan policy must expose shell mode.');
  assert(plan.sandbox?.schemaVersion === 1, 'auto plan sandbox schemaVersion must be 1.');
  assert(
    path.isAbsolute(plan.sandbox?.workflowDirectory ?? ''),
    'auto plan sandbox must expose an absolute workflowDirectory.'
  );
  assert(plan.sandbox?.shellCommands === 'blocked', 'auto sandbox must block shell commands.');
  assert(
    !Object.hasOwn(plan.workflow.permissions, 'schemaVersion'),
    'workflow permissions must not be polluted with runtime schemaVersion.'
  );
  assert(
    plan.steps?.[0]?.policyDecision === 'allowed',
    'auto plan steps must expose policy decisions.'
  );
  assert(
    plan.steps?.[0]?.operationPlan?.risk === 'low',
    'auto plan message steps must expose low-risk step operation plans.'
  );
  assert(
    plan.steps?.[0]?.operationPlan?.executes?.length === 0,
    'auto plan message steps must not report shell execution.'
  );
  assertValid('autoPlan', plan);
  assert(writePlan.steps?.[0]?.action === 'writeFile', 'auto write plan must expose writeFile.');
  assert(
    writePlan.sandbox?.fileWrites === 'workflow-directory',
    'auto write plan must expose its workflow-directory sandbox.'
  );
  assert(
    path.isAbsolute(writePlan.steps?.[0]?.targetPath ?? ''),
    'auto write plan must expose an absolute target path.'
  );
  assertValid('autoPlan', writePlan);
  assert(run.schemaVersion === 1, 'auto run result schemaVersion must be 1.');
  assert(run.status === 'preview', 'auto run should preview by default.');
  assertValid('autoRun', run);

  const cliWorkflowPath = 'examples/workflows/message.yml';
  const cliWriteWorkflowPath = 'examples/workflows/write-file.yml';

  const cliValidation = runCliJson(['auto', 'validate', cliWorkflowPath]);
  const cliPlan = runCliJson(['auto', 'plan', cliWorkflowPath]);
  const cliWritePlan = runCliJson(['auto', 'plan', cliWriteWorkflowPath]);
  const cliRun = runCliJson(['auto', 'run', cliWorkflowPath]);

  assertValid('autoValidate', cliValidation);
  assertValid('autoPlan', cliPlan);
  assertValid('autoPlan', cliWritePlan);
  assert(
    cliWritePlan.steps?.[0]?.action === 'writeFile' &&
      path.isAbsolute(cliWritePlan.steps?.[0]?.targetPath ?? ''),
    'CLI auto write plan should expose an absolute structured target.'
  );
  assertValid('autoRun', cliRun);
  assert(cliRun.status === 'preview', 'CLI auto run should preview by default.');
  assert(
    Array.isArray(cliRun.receipts) &&
      cliRun.receipts.some((receipt) => receipt.status === 'skipped'),
    'CLI auto run should expose structured execution receipts.'
  );

  runCliErrorJson(['auto', 'plan'], 'TARGET_REQUIRED');
}
