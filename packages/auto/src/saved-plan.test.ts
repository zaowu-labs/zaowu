import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, expectTypeOf, it } from 'vitest';
import {
  planWorkflowContent,
  runWorkflowPlan,
  type AutomationExecutionReceipt,
  type WorkflowExecutionError,
} from './index.js';

const folders: string[] = [];
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'zw-saved-'));
  folders.push(root);
  const workflow = JSON.stringify({
    permissions: { fileWrites: 'prompt' },
    steps: ['first', 'last'].map((name) => ({
      name,
      writeFile: { path: name + '.txt', content: name },
    })),
  });
  const build = () => planWorkflowContent(workflow, join(root, 'flow.json'));
  return { root, build };
}
afterEach(async () => {
  for (const dir of folders.splice(0)) await rm(dir, { recursive: true, force: true });
});

it.each([
  'previous format',
  'missing operation',
  'modified destination',
  'changed contents',
  'changed policy',
  'changed sandbox',
  'reordered steps',
])('rejects a saved workflow with %s before creating any file', async (change) => {
  const { root, build } = await setup();
  const plan = build();
  const later = plan.steps[1];
  if (change === 'previous format')
    Object.assign(later.operationPlan, { fingerprintAlgorithm: 'sha256-v1' });
  if (change === 'missing operation') Reflect.deleteProperty(later, 'operationPlan');
  if (change === 'modified destination') later.targetPath = join(root, 'other.txt');
  if (change === 'changed contents') plan.workflow.steps[1].writeFile!.content = 'revised';
  if (change === 'changed policy') plan.policy.fileWrites = 'blocked';
  if (change === 'changed sandbox') Object.assign(plan.sandbox, { network: 'prompt' });
  if (change === 'reordered steps') plan.steps.reverse();
  await expect(runWorkflowPlan(plan, { yes: true })).rejects.toMatchObject({
    code: change === 'changed contents' ? 'WORKFLOW_STEP_FAILED' : 'OPERATION_PLAN_MISMATCH',
  });
  expect(await readdir(root)).toEqual([]);
  const result = await runWorkflowPlan(build(), { yes: true });
  expect(result.receipts.map((item) => item.status)).toEqual(['executed', 'executed']);
});
it('runs a stable snapshot if the caller edits its object while the filesystem is being checked', async () => {
  const { root, build } = await setup();
  const plan = build();
  const confirmation = { yes: true };
  const operation = runWorkflowPlan(plan, confirmation);
  confirmation.yes = false;
  plan.steps[1].targetPath = join(root, 'changed.txt');
  plan.workflow.steps[1].writeFile!.content = 'different';
  const run = await operation;
  expect(await readFile(join(root, 'last.txt'), 'utf8')).toBe('last');
  expect(run.plannedSteps?.[1].targetPath).toBe(join(root, 'last.txt'));
  expect(run.receipts.map((r) => r.status)).toEqual(['executed', 'executed']);
});
it('keeps failure-only states on the error path', () => {
  expectTypeOf<AutomationExecutionReceipt['status']>().toEqualTypeOf<
    'executed' | 'skipped' | 'blocked'
  >();
  expectTypeOf<WorkflowExecutionError['receipts'][number]['status']>().toEqualTypeOf<
    'executed' | 'skipped' | 'blocked' | 'failed' | 'not-run'
  >();
});

it('accepts an unmodified current JSON plan and blocks a malformed input before executing', async () => {
  const { root, build } = await setup();
  const plan = JSON.parse(JSON.stringify(build()));
  await expect(
    runWorkflowPlan({ ...plan, workflow: undefined }, { yes: true })
  ).rejects.toMatchObject({ code: 'OPERATION_PLAN_MISMATCH' });
  expect(await readdir(root)).toEqual([]);
  expect((await runWorkflowPlan(plan, { yes: true })).executed).toHaveLength(2);
});
