import '../isolate-fixture-git.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { homedir } from 'node:os';
import { withWorkspace } from './runner.mjs';
import { checkStrictReview, readLines, checkLines } from './semantics.mjs';
import { checkLineEvidence } from './review-locations.mjs';
import { checkWeightedAnalysis } from './weighted.mjs';
import { loadContracts } from './schemas.mjs';

const cli = fileURLToPath(new URL('../../packages/cli/dist/index.js', import.meta.url));
function command(cwd, args, preload) {
  const result = spawnSync(
    process.execPath,
    [...(preload ? ['--require', preload] : []), cli, ...args],
    { encoding: 'utf8', cwd, timeout: 30000 }
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

test('read a real isolated Git configuration even with a broken user configuration', async () => {
  await withWorkspace(async (root) => {
    const config = process.env.GIT_CONFIG_GLOBAL;
    assert(config && path.isAbsolute(config));
    await writeFile(path.join(root, '.gitconfig'), '[invalid section\n');
    const result = spawnSync('git', ['config', '--global', '--get', 'core.autocrlf'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, HOME: root, USERPROFILE: root },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'false');
  });
});

test('isolate preferences and restore the environment after an early failure', async () => {
  const oldHome = homedir(),
    oldModel = process.env.OPENAI_MODEL;
  let directory = '';
  try {
    process.env.OPENAI_MODEL = 'fixture-only';
    await assert.rejects(
      withWorkspace(async (root, fixture) => {
        directory = await fixture('cleanup');
        assert(existsSync(directory));
        assert.notEqual(homedir(), oldHome);
        assert.equal(process.env.OPENAI_MODEL, undefined);
        assert(existsSync(path.join(root, 'examples/docs/report.md')));
        throw new Error('forced failure');
      }),
      /forced failure/
    );
    assert(!existsSync(directory));
    assert.equal(homedir(), oldHome);
    assert.equal(process.env.OPENAI_MODEL, 'fixture-only');
  } finally {
    if (oldModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = oldModel;
  }
});

test('reject inconsistent streams even when individual records pass their schema', () =>
  withWorkspace(async (root) => {
    const { assertValid, assertComplete } = await loadContracts();
    assert.throws(assertComplete, /No positive/);
    const search = command(
      root,
      [
        'doc',
        'search',
        'examples/docs/wrapped.md',
        '发布日期',
        '--join-lines',
        '--context',
        '1',
        '--jsonl',
      ],
      null
    );
    assert.equal(search.status, 0);
    const rows = readLines(search.stdout, { validate: (r) => assertValid('docSearchLines', r) });
    const start = rows[0],
      end = rows.at(-1),
      body = rows.slice(1, -1);
    const context = body.find((item) => item.type === 'context');
    assert.throws(() => readLines(search.stdout.trimEnd()), /LF/);
    assert.throws(() => checkLines([start, ...body, end, end]), /boundary/);
    assert.throws(() => checkLines([start, start, ...body, end]), /boundary/);
    assert.throws(() => checkLines([start, ...body, context, end]), /unique/);
    assert.throws(
      () => checkLines([start, ...body.filter((r) => r.type !== 'match'), end]),
      /Match count/
    );

    const changes = command(
      root,
      [
        'data',
        'compare',
        'examples/data/readings-before.csv',
        'examples/docs/readings-after.md',
        '--key',
        'id',
        '--against-table',
        '1',
        '--strict',
        '--jsonl',
      ],
      null
    );
    assert.equal(changes.status, 1);
    const events = readLines(changes.stdout, {
      strict: true,
      exit: 1,
      validate: (r) => assertValid('dataCompareLines', r),
    });
    assert.throws(() => checkLines(events, true, 0), /exit/);
    const totals = events.at(-1);
    for (const altered of [
      { ...totals, counts: { ...totals.counts, changedCells: 0 } },
      { ...totals, identical: true },
      { ...totals, strictPassed: true },
    ]) {
      assertValid('dataCompareLines', altered);
      assert.throws(() => checkLines([...events.slice(0, -1), altered], true, 1));
    }
    assert.throws(
      () =>
        checkLines(
          events.filter((row) => row.type !== 'changed'),
          true,
          1
        ),
      /totals/
    );
    assert.throws(
      () => checkLines([events[0], events[1], ...events.slice(1)], true, 1),
      /Duplicate/
    );
  }));

test('strict review checks all scopes, omitted issues and the process exit', () => {
  const report = {
    findings: [{ severity: 'warning' }],
    impact: {
      issues: [],
      omitted: 1,
      python: { checkedCalls: 1, skippedCalls: 0, issues: [{}], incompleteConsumers: 1 },
    },
    reviewChecks: { warnings: 1, callerErrors: 2, incompleteConsumers: 1 },
    strictPassed: false,
  };
  checkStrictReview(report, 1);
  assert.throws(() => checkStrictReview(report, 0), /exit/);
  assert.throws(() => checkStrictReview({ ...report, strictPassed: true }, 1), /decision/);
  for (const field of Object.keys(report.reviewChecks)) {
    assert.throws(
      () =>
        checkStrictReview({ ...report, reviewChecks: { ...report.reviewChecks, [field]: 0 } }, 1),
      /totals/
    );
  }
});

test('review checks reconcile dynamic, exact and skipped calls', () => {
  const python = {
    checkedCalls: 2,
    skippedCalls: 0,
    dynamicCallsChecked: 1,
    issues: [{ dynamicArguments: true }, {}],
  };
  const check = (change) =>
    checkStrictReview(
      {
        findings: [],
        impact: { issues: [], python: { ...python, ...change } },
        reviewChecks: { warnings: 0, callerErrors: 2, incompleteConsumers: 0 },
        strictPassed: false,
      },
      1
    );
  check({});
  assert.throws(() => check({ dynamicCallsChecked: 0 }), /dynamic call/);
  assert.throws(() => check({ dynamicCallsChecked: 3 }), /dynamic call/);
  assert.throws(() => check({ dynamicCallsChecked: 2 }), /fixed call/);
  assert.throws(() => check({ omitted: 1 }), /issue count/);
  assert.throws(() => check({ skippedCalls: 1 }), /skipped call/);
});

test('reconcile weighted populations, exclusions and endpoint totals', () => {
  const result = command(path.resolve(path.dirname(cli), '../../..'), [
    'data',
    'analyze',
    'examples/data/bench-batches.csv',
    '--weight=samples',
    '--metric',
    'score',
    '--trend',
    'day',
    '--group-by',
    'bench',
    '--json',
  ]);
  const report = JSON.parse(result.stdout);
  checkWeightedAnalysis(report);
  const reject = (change) => {
    const copy = globalThis.structuredClone(report);
    change(copy);
    assert.throws(() => checkWeightedAnalysis(copy));
  };
  reject((r) => delete r.weighted);
  reject((r) => (r.trend.weight = 'wrong'));
  reject((r) => delete r.grouping.groups[0].weightSum);
  reject((r) => r.weighted.exclusions.zeroWeight++);
  reject((r) => r.trend.points[0].count++);
  reject((r) => delete r.trend.rowDirection);
  reject((r) => delete r.trend.points[0].rowAverage);
  reject((r) => r.trend.byGroup.groups[0].last.count++);
});

test('report destination failures through stderr and preserve completed files', () =>
  withWorkspace(async (root) => {
    const preload = path.join(root, 'sink.cjs');
    // Simulate a full destination in the executable process. No actual disk is filled.
    await writeFile(
      preload,
      `process.stdout._write=(_chunk,_encoding,cb)=>cb(Object.assign(new Error('private diagnostic'),{code:'ENOSPC'}));`
    );
    const git = (...args) => assert.equal(spawnSync('git', args, { cwd: root }).status, 0);
    git('init', '--quiet');
    git('add', 'README.md');
    await writeFile(path.join(root, 'zw.yml'), 'defaults:\n  output: json\n');
    for (const args of [
      ['doc', 'search', 'examples/docs/report.md', 'ZaoWu', '--json'],
      ['doc', 'search', 'examples/docs/report.md', 'ZaoWu', '--jsonl'],
      ['data', 'analyze', 'examples/data/sales.csv'],
      ['dev', 'review', '--staged', '--json'],
      ['ai', 'ask', 'saved once', '--provider', 'echo', '--output', 'saved.md', '--yes', '--json'],
    ]) {
      const result = command(root, args, preload);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.equal(JSON.parse(result.stderr).error.code, 'OUTPUT_WRITE_FAILED');
      assert(!result.stderr.includes('private diagnostic'));
    }
    assert.match(await readFile(path.join(root, 'saved.md'), 'utf8'), /saved once/);
    const human = command(root, ['data', 'sample', 'examples/data/sales.csv', '--human'], preload);
    assert.equal(human.status, 1);
    assert.match(human.stderr, /free space/);
    assert(!human.stderr.includes('private diagnostic'));
  }));

test('reject reordered, incomplete or contradictory document edits even with valid records', () =>
  withWorkspace(async (root) => {
    const { assertValid } = await loadContracts();
    const result = command(
      root,
      [
        'doc',
        'compare',
        'examples/docs/status.md',
        'examples/docs/status-revised.md',
        '--jsonl',
        '--context',
        '1',
        '--strict',
      ],
      null
    );
    assert.equal(result.status, 1);
    assert.equal(result.stderr, '');
    const validate = (row) => assertValid('docCompareLines', row);
    const rows = readLines(result.stdout, { strict: true, exit: 1, validate });
    const [start, hunk, first, removed, added, last, summary] = rows;
    for (const invalid of [
      [start, hunk, first, added, last, summary],
      [start, hunk, last, removed, added, first, summary],
      [
        start,
        { ...hunk, before: { ...hunk.before, count: 2 } },
        first,
        removed,
        added,
        last,
        summary,
      ],
      [
        start,
        hunk,
        first,
        removed,
        added,
        { ...last, after: { ...last.after, text: 'changed' } },
        summary,
      ],
      [...rows.slice(0, -1), { ...summary, unchanged: 12 }],
      [...rows.slice(0, -1), { ...summary, hunks: 2 }],
    ]) {
      invalid.forEach(validate);
      assert.throws(() => checkLines(invalid, true, 1));
    }
    assert.throws(() => checkLines(rows, true, 0));
  }));

test('reject incorrect public API evidence, counts and strict status', () => {
  const item = {
    entry: 'clock',
    exportName: 'read',
    kind: 'call-arity',
    argumentCount: 0,
    before: { filePath: 'index.ts', line: 1, column: 1 },
    after: { filePath: 'index.ts', line: 2, column: 1 },
  };
  const report = {
    strictPassed: false,
    findings: [],
    impact: {
      issues: [],
      publicApi: {
        entries: [
          {
            entry: 'clock',
            before: 'index.ts',
            after: 'index.ts',
            checkedExports: 1,
            typeEnvironment: 'es2022',
          },
        ],
        checkedEntries: 1,
        checkedExports: 1,
        checkedCallables: 0,
        checkedTypes: 0,
        checkedValues: 0,
        issues: [item],
        omitted: 0,
        gaps: 0,
        examples: [],
      },
    },
    reviewChecks: {
      warnings: 0,
      callerErrors: 0,
      incompleteConsumers: 0,
      apiBreaks: 1,
      apiGaps: 0,
    },
  };
  checkStrictReview(report, 1);
  const api = report.impact.publicApi;
  const field = {
    ...item,
    kind: 'lost-member',
    argumentCount: undefined,
    memberPath: ['rows', '[]', 'tag'],
    additionalMemberPaths: [['rows', '[]', 'unit']],
    memberDeclarations: [{ path: ['rows', '[]', 'tag'], before: item.before }],
  };
  checkStrictReview(
    { ...report, impact: { issues: [], publicApi: { ...api, issues: [field] } } },
    1
  );
  for (const faulty of [
    ...[
      [],
      [{ path: field.memberPath }],
      [{ path: ['different'], before: item.before }],
      [{ path: field.memberPath, before: item.before, afterType: item.after }],
      [{ path: field.memberPath, before: item.before, after: item.after }],
      [{ path: field.memberPath, before: { ...item.before, column: 0 } }],
      [{ path: field.memberPath, before: { ...item.before, filePath: '/before/row.ts' } }],
      [...field.memberDeclarations, ...field.memberDeclarations],
      [{ path: field.additionalMemberPaths[0], before: item.before }, ...field.memberDeclarations],
    ].map((memberDeclarations) => ({ issues: [{ ...field, memberDeclarations }] })),
    { issues: [{ ...item, memberDeclarations: field.memberDeclarations }] },
    { issues: [{ ...field, memberPath: undefined }] },
    { issues: [{ ...field, additionalMemberPaths: [field.memberPath] }] },
    { issues: [{ ...field, additionalMemberPaths: [['private name']] }] },
    { issues: [{ ...field, additionalMemberPaths: [['x', '[]']] }] },
    { issues: [{ ...field, additionalMemberPaths: [Array(9).fill('x')] }] },
    { issues: [{ ...field, additionalMemberPaths: [['a'], ['b'], ['c'], ['d'], ['e']] }] },
    { issues: [{ ...field, memberPathsTruncated: true }] },

    { issues: [{ ...item, argumentCount: undefined }] },
    { issues: [{ ...item, after: undefined }] },
    { omitted: 3 },
    { gaps: 1 },
    { checkedEntries: 0 },
    { checkedCallables: 2 },
    { checkedTypes: 1, checkedValues: 1 },
    { checkedTypes: -1 },
    { checkedValues: 0.5 },
    { entries: [{ ...api.entries[0], typeEnvironment: undefined }] },
    { entries: [{ ...api.entries[0], after: undefined }] },
    { issues: [{ ...item, memberPath: ['id'] }] },
    {
      issues: [
        { ...item, kind: 'return-type', argumentCount: undefined, memberPath: ['arbitrary key'] },
      ],
    },
    { issues: [{ ...item, kind: 'lost-member', argumentCount: undefined }] },
    { issues: [{ ...item, kind: 'type-constraint', argumentCount: undefined }] },
    { issues: [{ ...item, kind: 'type-arity', argumentCount: undefined }] },
    { issues: [{ ...item, parameter: 1 }] },
    { issues: [{ ...item, kind: 'parameter-type', argumentCount: undefined, parameter: 0 }] },
    { issues: [{ ...item, kind: 'parameter-type', argumentCount: undefined }] },
  ])
    assert.throws(() =>
      checkStrictReview({ ...report, impact: { issues: [], publicApi: { ...api, ...faulty } } }, 1)
    );
  assert.throws(() => checkStrictReview({ ...report, strictPassed: true }, 0));
  assert.throws(() =>
    checkStrictReview({ ...report, reviewChecks: { ...report.reviewChecks, apiBreaks: 0 } }, 1)
  );
});

test('resolve platform declarations from the CLI without opening project-installed types or plugins', () =>
  withWorkspace(async (root, fixture) => {
    const cwd = await fixture('platform');
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    };
    const put = (file, text) => writeFile(path.join(cwd, file), text);
    git('init', '--quiet');
    await put('.gitignore', 'node_modules/\nprivate/\n');
    await put(
      'package.json',
      JSON.stringify({
        name: 'fixtures',
        exports: './index.ts',
        devDependencies: { '@types/node': 'file:./private' },
      })
    );
    await put(
      'tsconfig.json',
      JSON.stringify({
        extends: './private/base.json',
        compilerOptions: { typeRoots: ['./private'], plugins: [{ name: './private/plugin.cjs' }] },
      })
    );
    const source = 'export declare function read(input:NodeJS.ProcessEnv):Buffer;';
    await put('index.ts', source);
    git('add', '--', '.');
    await put('index.ts', source.replace('Buffer', 'Uint8Array'));
    await mkdir(path.join(cwd, 'node_modules/@types/node'), { recursive: true });
    await mkdir(path.join(cwd, 'private'));
    await put('node_modules/@types/node/index.d.ts', 'type Buffer=Uint8Array;');
    await put('private/base.json', '{"compilerOptions":{"types":[]}}');
    await put('private/plugin.cjs', 'throw new Error("must not load")');
    const guard = path.join(root, 'platform-guard.cjs');
    const marker = path.join(root, 'unexpected-read');
    await writeFile(
      guard,
      `
      const fs=require('node:fs'), path=require('node:path');
      const forbidden=['private','node_modules'].map(dir=>path.resolve(dir));
      for(const api of [fs,fs.promises]){
        for(const method of ['readFile','readFileSync','readdir','readdirSync']){
          const original=api[method];
          if(!original)continue;
          api[method]=function(file,...args){
            if(typeof file==='string'&&forbidden.some(dir=>path.resolve(file).startsWith(dir+path.sep)))
              fs.writeFileSync(${JSON.stringify(marker)},method);
            return original.call(this,file,...args);
          };
        }
      }
      require('node:module').syncBuiltinESMExports();
    `
    );
    const result = command(
      cwd,
      ['dev', 'review', '--worktree', '--public-api', '--strict', '--json'],
      guard
    );
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stderr, '');
    assert(!existsSync(marker));
    const api = JSON.parse(result.stdout).impact.publicApi;
    assert.equal(api.entries[0].typeEnvironment, 'node20');
    assert.deepEqual(
      api.issues.map((i) => i.kind),
      ['return-type']
    );
    assert.equal(api.gaps, 0);
  }));

test('match repeated evidence to the correct hunk and count omitted lines', () => {
  const location = {
    filePath: 'module.ts',
    hunkHeader: '@@ -0,0 +3,80 @@',
    line: 3,
    severity: 'warning',
  };
  const h = {
    filePath: location.filePath,
    header: location.hunkHeader,
    startLine: 3,
    endLine: 82,
    addedLines: 80,
  };
  const lines = Array.from({ length: 49 }, (_, i) => i + 3).concat(82);
  const evidence = { lines, total: 80, omitted: 30 };
  const report = (lineEvidence, changes = {}) => ({
    findings: [{ ...location, lineEvidence, ...changes }],
    diffHunks: [h],
  });
  checkLineEvidence(report(evidence));
  for (const item of [
    report(evidence, { line: 4 }),
    report(evidence, { origin: 'ai' }),
    report(evidence, { filePath: 'other.ts' }),
    report({ ...evidence, omitted: 31 }),
    report({ ...evidence, lines: lines.slice(0, 49) }),
    report({ total: 3, lines: [3, 4, 4], omitted: 0 }),
    report({ total: 2, lines: [3, 83], omitted: 0 }),
    report({ ...evidence, lines: lines.slice(0, 49).concat(81) }),
  ])
    assert.throws(() => checkLineEvidence(item));
});

test('reject typed row streams with key or source metadata inconsistent across records', () =>
  withWorkspace(async (root) => {
    const { assertValid } = await loadContracts();
    await writeFile(path.join(root, 'a.json'), '[{"id":1,"n":"1"},{"id":"1","n":true}]');
    await writeFile(path.join(root, 'b.json'), '[{"id":1,"n":1},{"id":2,"n":null}]');
    const r = command(
      root,
      ['data', 'compare', 'a.json', 'b.json', '--key', 'id', '--json-types', '--jsonl'],
      null
    );
    assert.equal(r.status, 0);
    const validate = (entry) => assertValid('dataCompareLines', entry);
    const rows = readLines(r.stdout, { validate });
    const [head, change, remove, add] = rows;
    for (const [index, modified] of [
      [0, { ...head, jsonTypes: undefined }],
      [1, { ...change, keyTypes: ['number', 'boolean'] }],
      [1, { ...change, cells: [{ ...change.cells[0], beforeType: 'number' }] }],
      [2, { ...remove, keyTypes: ['number'] }],
      [3, { ...add, valueTypes: ['number'] }],
      [3, { ...add, keyTypes: ['string'] }],
      [3, { ...add, values: ['5', 'null'] }],
      [3, { ...add, valueTypes: ['number', 'missing'] }],
    ]) {
      validate(modified);
      const altered = [...rows];
      altered[index] = modified;
      assert.throws(() => checkLines(altered, false, 0));
    }
  }));
