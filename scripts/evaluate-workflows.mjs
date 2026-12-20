import { fieldContract } from './evaluation/field-contract.mjs';
import { jsonTypes } from './evaluation/json-types.mjs';
import { fixtureEnvironment } from './fixture-environment.mjs';
import './isolate-fixture-git.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { isDeepStrictEqual } from 'node:util';
import { URL, fileURLToPath } from 'node:url';
import { batches } from './evaluation/weighted.mjs';
import { packageChanges } from './evaluation/public-api.mjs';
import { forwarding } from './evaluation/forwarding.mjs';
import { statusMigration } from './evaluation/status.mjs';
import { shapeChanges, publicReads } from './evaluation/public-shapes.mjs';
import { inputIntegrity } from './evaluation/input-integrity.mjs';
import { headingChecks } from './evaluation/worksheet-headers.mjs';
import { callSites } from './evaluation/call-sites.mjs';
import { mergedChecks } from './evaluation/merged-cells.mjs';
import { migration } from './evaluation/migration.mjs';
import { differenceEvidence } from './evaluation/difference-evidence.mjs';
import { columnNames } from './evaluation/column-names.mjs';
import { exactValues } from './evaluation/exact-values.mjs';
import { createPdfFixture } from './evaluation/formats.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = path.join(root, 'packages/cli/dist/index.js');
const json = process.argv[2] === '--json';
if (process.argv.length > (json ? 3 : 2)) throw new Error('Usage: pnpm eval:workflows [--json]');
const cwd = mkdtempSync(path.join(tmpdir(), 'zw-calibration-'));
const put = (file, body) => writeFileSync(path.join(cwd, file), body);
const git = (...args) => execFileSync('git', args, { cwd, timeout: 15000 });
const tasks = [];
// Dropping a fixture or running the same named case twice cannot count as a pass.
const expectedChecks = new Map([
  ['dev', 41],
  ['doc', 21],
  ['data', 43],
]);
const ids = new Set();
/** @param {{input?:string,error?:boolean,exit?:number}} [options] */
const check = (domain, name, args, expected, select, options = {}) => {
  const id = domain + '/' + name;
  if (!expectedChecks.has(domain) || ids.has(id))
    throw new Error('Invalid or duplicate workflow: ' + id);
  ids.add(id);
  const { input, error = false, exit = 0 } = options;
  const lines = args.includes('--jsonl');
  const run = spawnSync(process.execPath, [cli, ...args, ...(lines ? [] : ['--json'])], {
    cwd,
    env: fixtureEnvironment(cwd),
    input,
    encoding: 'utf8',
    timeout: 45000,
  });
  const output = error ? run.stderr : run.stdout;
  const extra = error ? run.stdout : run.stderr;
  let observed;
  try {
    const records = lines
      ? output
          .trimEnd()
          .split('\n')
          .map((row) => JSON.parse(row))
      : JSON.parse(output);
    observed = select(records);
  } catch {
    observed = 'Unexpected output shape';
  }
  const passed = run.status === exit && !extra && isDeepStrictEqual(observed, expected);
  tasks.push({
    domain,
    name,
    passed,
    ...(!passed ? { exit: run.status, expected, observed } : {}),
  });
};

function review() {
  git('init', '-q');
  const write = (changed) => {
    put(
      'window.ts',
      [
        'export function accept(dt:number) {',
        '  return dt <= ' + (changed ? '1.5e-3' : '1.25e-3') + ';',
        '}',
        'export const above = (v:number) => ' + (changed ? '-.10' : '-1e-1') + ' < v;',
        '',
      ].join('\n')
    );
    put('offset.py', 'def accept(v):\n    return ' + (changed ? '-0.10' : '-0.15') + ' < v\n');
    put('control.js', 'export const caption = "dt > ' + (changed ? '1.4' : '1.3') + '";\n');
  };
  put('notes.py', '"""\nif sample > 1.25:\n"""\n');
  put('notes.ts', '/*\nif(sample > 1.25) {\n*/\n');
  write(false);
  git('add', '--', '.');
  write(true);
  put('notes.py', '"""\nif sample > 1.4:\n"""\n');
  put('notes.ts', '/*\nif(sample > 1.4) {\n*/\n');
  const warnings = (r) =>
    r.findings
      .filter((x) => x.severity === 'warning')
      .map((x) => [x.filePath, x.line, x.ruleId])
      .sort();
  check(
    'dev',
    'locate both changed limits',
    ['dev', 'review', '--worktree', '--strict'],
    [
      ['offset.py', 2, 'threshold'],
      ['window.ts', 2, 'threshold'],
    ],
    warnings,
    { exit: 1 }
  );
  git('add', '--', '.');
  put(
    'window.ts',
    readFileSync(path.join(cwd, 'window.ts'), 'utf8').replace('1.5e-3', '0.001_500')
  );
  check(
    'dev',
    'same decimal, no change in policy',
    ['dev', 'review', '--worktree', '--strict'],
    [],
    warnings
  );
}

function document() {
  const text = 'Tolerance is 1.5 ms.';
  put(
    'manual.pdf',
    createPdfFixture(
      ['Setup', '', 'Series A\n' + text, 'Series B\n' + text, '-- 1 of 5 --'].join('\f')
    )
  );
  const search = ['doc', 'search', 'manual.pdf'];
  check(
    'doc',
    'repeated passage on two physical pages',
    [...search, 'tolerance'],
    [
      [3, text],
      [4, text],
    ],
    (r) => r.matches.map((m) => [m.page, m.text])
  );
  check('doc', 'original footer text only', [...search, 'of'], [[5, '-- 1 of 5 --']], (r) =>
    r.matches.map((m) => [m.page, m.text])
  );
  check(
    'doc',
    'context stays on each page',
    [...search, 'tolerance', '--context', '5', '--jsonl'],
    [
      [3, 'Series A'],
      [3, text],
      [4, 'Series B'],
      [4, text],
      ['ok', 2, 4],
    ],
    (rows) => [
      ...rows.filter((x) => x.type === 'context').map((m) => [m.page, m.text]),
      [rows.at(-1).status, rows.at(-1).matches, rows.at(-1).context],
    ]
  );
  check(
    'doc',
    'trace focused excerpt',
    ['doc', 'summary', 'manual.pdf', '--focus', 'tolerance'],
    true,
    (r) => r.evidence.some((m) => [3, 4].includes(m.page) && m.text.includes(text))
  );
}

function measurements() {
  const raw = readFileSync(path.join(root, 'examples/data/calibration.jsonl'), 'utf8').trimEnd();
  const log = raw.replaceAll('\n', '\r\n\r\n');
  put('samples.ndjson', log);
  const options = ['--metric', 'elapsed', '--group-by', 'rig', '--trace'];
  const expected = [
    [
      ['A', 2, 0.0013],
      ['B', 1, 0.00125],
    ],
    4,
    7,
  ];
  const values = (r) => [
    r.grouping.groups.map(({ key, count, average }) => [key, count, average]),
    r.quality.recordCount,
    r.trace.items.find((e) => e.reason === 'invalidNumber').location.start,
  ];
  check(
    'data',
    'group a log and cite its exception',
    ['data', 'analyze', 'samples.ndjson', ...options],
    expected,
    values
  );
  check(
    'data',
    'repeat on stdin',
    ['data', 'analyze', '--stdin', '--format', 'jsonl', ...options],
    expected,
    values,
    { input: log }
  );
  put('revised.jsonl', raw.replace('"pending"', '0.0011').split('\n').reverse().join('\n'));
  check(
    'data',
    'reconcile reordered runs',
    [
      'data',
      'compare',
      'samples.ndjson',
      'revised.jsonl',
      '--key',
      'rig',
      '--key',
      'run',
      '--strict',
      '--jsonl',
    ],
    [['B', '002'], 7, 1, '0.0011', 3, false],
    ([, change, end]) => [
      change.key,
      change.before.location.start,
      change.after.location.start,
      change.cells[0].after,
      end.counts.unchanged,
      end.strictPassed,
    ],
    { exit: 1 }
  );
  put('bad.json', '[{"elapsed":1,"elap\\u0073ed":2}]');
  check(
    'data',
    'one value for each field',
    ['data', 'analyze', 'bad.json'],
    'DATA_READ_FAILED',
    (r) => r.error.code,
    { exit: 1, error: true }
  );
  put('tail.jsonl', raw + '\n{"value":');
  check(
    'data',
    'validate past the sample',
    ['data', 'sample', 'tail.jsonl', '--rows', '1'],
    true,
    (r) => r.error.code === 'DATA_READ_FAILED' && /line 5\b/i.test(r.error.why),
    { exit: 1, error: true }
  );
}

try {
  review();
  document();
  measurements();
  mergedChecks({ put, check });
  headingChecks({ put, check });
  await migration({ cwd, git, put, check });
  statusMigration({ root, git, put, check });
  forwarding({ cwd, git, put, check });
  batches({ root, check });
  packageChanges({ cwd, git, put, check });
  callSites({ put, git, check });
  shapeChanges({ put, git, check });
  publicReads({ put, git, check });
  await inputIntegrity({ cwd, put, git, check });
  await exactValues({ cwd, put, git, check });
  columnNames({ put, check });
  differenceEvidence({ put, git, check });
  jsonTypes({ put, check });
  fieldContract({ put, git, check });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
const results = Array.from(expectedChecks, ([domain, count]) => {
  const selected = tasks.filter((t) => t.domain === domain);
  if (selected.length !== count)
    throw new Error(
      `Expected ${count} ${domain} workflow checks, found ${selected.length}. Check the scenario list.`
    );
  return {
    domain,
    passed: selected.every((t) => t.passed),
    checks: selected.length,
    failures: selected.filter((t) => !t.passed),
  };
});
const ok = results.every((r) => r.passed);
process.stdout.write(
  (json
    ? JSON.stringify({ schemaVersion: 1, status: ok ? 'ok' : 'failed', results })
    : results
        .map(
          (r) =>
            r.domain +
            ' ' +
            (r.passed ? 'passed' : 'failed') +
            ' (' +
            (r.checks - r.failures.length) +
            '/' +
            r.checks +
            ')' +
            r.failures.map((f) => '\n  ' + f.name).join('')
        )
        .join('\n')) + '\n'
);
if (!ok) process.exitCode = 1;
