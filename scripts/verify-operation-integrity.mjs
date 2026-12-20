import { withFixtureHome, fixtureEnvironment } from './fixture-environment.mjs';
import './isolate-fixture-git.mjs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { executeCli } from '../packages/cli/dist/run.js';

const fixture = async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'zw-integrity-')));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
};
const invoke = async (cwd, args, options = {}) => {
  const result = await withFixtureHome(cwd, () =>
    executeCli([...args, '--json'], { cwd, ...options })
  );
  return JSON.parse(result.stdout || result.stderr);
};
const confirm = (args, plan) => [
  ...args,
  '--yes',
  '--plan-fingerprint',
  plan.operationPlan.fingerprint,
];
/**
 * @template {'lstat' | 'open' | 'link'} K
 * @param {K} key
 */
async function intercept(key, wrap, action) {
  const saved = fs[key];
  try {
    fs[key] = wrap(saved);
    syncBuiltinESMExports();
    return await action();
  } finally {
    fs[key] = saved;
    syncBuiltinESMExports();
  }
}

for (const action of ['set', 'migrate'])
  test('reject a nearer identical config during ' + action, async (t) => {
    const dir = await fixture(t),
      cwd = path.join(dir, 'child'),
      file = path.join(dir, 'zw.yml'),
      nearer = path.join(cwd, 'zw.yml');
    await fs.mkdir(cwd);
    const input = 'project:\n  name: original\n';
    await fs.writeFile(file, input);
    const args = ['config', action, ...(action === 'set' ? ['project.name', 'changed'] : [])];
    const preview = await invoke(cwd, args);
    let seen = 0;
    const result = await intercept(
      'lstat',
      (stat) =>
        async (p, ...rest) => {
          if (p === nearer && ++seen === 2) await fs.writeFile(nearer, input, { flag: 'wx' });
          return stat(p, ...rest);
        },
      () => invoke(cwd, confirm(args, preview))
    );
    assert.equal(result.error?.code, 'OPERATION_PLAN_MISMATCH');
    assert.equal(await fs.readFile(file, 'utf8'), input);
    assert.equal(await fs.readFile(nearer, 'utf8'), input);
  });

async function diskFullOnWrite(index, action) {
  let writes = 0;
  return intercept(
    'open',
    (open) =>
      async (p, flags, ...rest) => {
        const handle = await open(p, flags, ...rest);
        if (flags === 'wx' && ++writes === index)
          handle.writeFile = async () => {
            await handle.write('partial');
            throw Object.assign(new Error('injected write failure'), { code: 'ENOSPC' });
          };
        return handle;
      },
    action
  );
}
test('interrupted exports never appear as completed files', async (t) => {
  const cwd = await fixture(t);
  await fs.writeFile(path.join(cwd, 'data.csv'), 'item,qty\nbook,2\n');
  const args = ['data', 'clean', 'data.csv', '--output', 'out.csv'];
  const confirmed = confirm(args, await invoke(cwd, args));
  const result = await diskFullOnWrite(1, () => invoke(cwd, confirmed));
  assert.equal(result.error?.code, 'DATA_WRITE_FAILED');
  assert.match(result.error.fix, /space/i);
  assert.deepEqual(await fs.readdir(cwd), ['data.csv']);
  assert.equal((await invoke(cwd, confirmed)).wroteFile, true);
});
test('workflow interruption preserves only complete files and returns receipts', async (t) => {
  const cwd = await fixture(t);
  const steps = ['one', 'two', 'three'].map((name) => ({
    name,
    writeFile: { path: name + '.txt', content: name },
  }));
  await fs.writeFile(
    path.join(cwd, 'job.yml'),
    JSON.stringify({ name: 'job', permissions: { fileWrites: 'prompt' }, steps })
  );
  const args = ['auto', 'run', 'job.yml'];
  const confirmed = confirm(args, await invoke(cwd, args));
  const result = await diskFullOnWrite(2, () => invoke(cwd, confirmed));
  assert.equal(result.error?.code, 'WORKFLOW_STEP_FAILED');
  assert.match(result.error.fix, /space/i);
  assert.deepEqual(
    result.error.receipts.map((r) => r.status),
    ['executed', 'failed', 'not-run']
  );
  assert.deepEqual((await fs.readdir(cwd)).sort(), ['job.yml', 'one.txt']);
  assert.equal(await fs.readFile(path.join(cwd, 'one.txt'), 'utf8'), 'one');
});

test('version, help and doctor survive unavailable document readers', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const cwd = await fixture(t);
  const blocker = path.join(cwd, 'block.mjs');
  const loader =
    "export function resolve(id,context,next){if(['jszip','@xmldom/xmldom','xlsx','saxes'].includes(id))throw new Error('parser unavailable');return next(id,context)}";
  await fs.writeFile(
    blocker,
    "import {register} from 'node:module';register(" +
      JSON.stringify('data:text/javascript,' + encodeURIComponent(loader)) +
      ');'
  );
  for (const flag of ['--version', '--help', 'doctor']) {
    const child = spawnSync(
      process.execPath,
      [
        '--import',
        pathToFileURL(blocker).href,
        path.resolve('packages/cli/dist/index.js'),
        flag,
        '--json',
      ],
      { cwd, encoding: 'utf8', env: fixtureEnvironment(cwd) }
    );
    assert.equal(child.status, 0, child.stderr);
    assert.ok(JSON.parse(child.stdout).schemaVersion);
  }
});

test('complete publication never replaces a concurrent writer or falls back to overwrite', async (t) => {
  for (const code of ['EEXIST', 'ENOTSUP']) {
    const cwd = await fixture(t);
    await fs.writeFile(path.join(cwd, 'input.csv'), 'name,score\nAda,7\n');
    const args = ['data', 'clean', 'input.csv', '--output', 'result.csv'];
    const confirmed = confirm(args, await invoke(cwd, args));
    const result = await intercept(
      'link',
      (link) => async (source, target) => {
        assert.equal(await fs.readFile(source, 'utf8'), 'name,score\nAda,7\n');
        if (code === 'ENOTSUP') throw Object.assign(new Error('unsupported'), { code });
        await fs.writeFile(target, 'another writer', { flag: 'wx' });
        return link(source, target);
      },
      () => invoke(cwd, confirmed)
    );
    if (code === 'EEXIST') {
      assert.equal(result.error?.code, 'DATA_OUTPUT_CONFLICT');
      assert.equal(await fs.readFile(path.join(cwd, 'result.csv'), 'utf8'), 'another writer');
    } else {
      assert.equal(result.error?.code, 'DATA_WRITE_FAILED');
      assert.match(result.error.fix, /hard links/i);
    }
    assert.deepEqual(
      (await fs.readdir(cwd)).sort(),
      code === 'EEXIST' ? ['input.csv', 'result.csv'] : ['input.csv']
    );
  }
});

test('failed workflow reports blocked steps and supports explicit recovery in a fresh preview', async (t) => {
  const cwd = await fixture(t);
  const input = path.join(cwd, 'steps.yml');
  const steps = [
    { name: 'save', writeFile: { path: 'kept.txt', content: 'first' } },
    { name: 'finish', writeFile: { path: 'next.txt', content: 'second' } },
    { name: 'blocked', run: 'echo no' },
  ];
  const write = (steps) =>
    fs.writeFile(
      input,
      JSON.stringify({ name: 'test', permissions: { fileWrites: 'prompt' }, steps })
    );
  await write(steps);
  const args = ['auto', 'run', 'steps.yml'];
  const original = await invoke(cwd, args);
  const failure = await diskFullOnWrite(2, () => invoke(cwd, confirm(args, original)));
  const { default: Ajv } = await import('ajv/dist/2020.js');
  const validate = new Ajv().compile(
    JSON.parse(await fs.readFile('schemas/zaowu.command.error.schema.json', 'utf8'))
  );
  assert.equal(validate(failure), true, JSON.stringify(validate.errors));
  assert.deepEqual(
    failure.error.receipts.map((r) => r.status),
    ['executed', 'failed', 'blocked']
  );
  await write(steps.slice(1));
  const stale = await invoke(cwd, confirm(args, original));
  assert.equal(stale.error?.code, 'OPERATION_PLAN_MISMATCH');
  const recovery = await invoke(cwd, confirm(args, await invoke(cwd, args)));
  assert.deepEqual(
    recovery.receipts.map((r) => r.status),
    ['executed', 'blocked']
  );
  assert.equal(await fs.readFile(path.join(cwd, 'kept.txt'), 'utf8'), 'first');
  assert.equal(await fs.readFile(path.join(cwd, 'next.txt'), 'utf8'), 'second');
});

test('standalone version needs no domain package', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const cwd = await fixture(t);
  const blocker = path.join(cwd, 'metadata.mjs');
  const loader =
    "export function resolve(id,context,next){if(id.startsWith('@zaowu-labs/')&&id!=='@zaowu-labs/core')throw new Error('unexpected domain import '+id);return next(id,context)}";
  await fs.writeFile(
    blocker,
    "import {register} from 'node:module';register(" +
      JSON.stringify('data:text/javascript,' + encodeURIComponent(loader)) +
      ');'
  );
  const child = spawnSync(
    process.execPath,
    [
      '--import',
      pathToFileURL(blocker).href,
      path.resolve('packages/cli/dist/index.js'),
      '-V',
      '--json',
    ],
    { cwd, encoding: 'utf8', env: fixtureEnvironment(cwd) }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.equal(
    JSON.parse(child.stdout).version,
    JSON.parse(await fs.readFile('packages/cli/package.json', 'utf8')).version
  );
});
