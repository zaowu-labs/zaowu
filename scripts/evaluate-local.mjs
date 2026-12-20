// Independent end-to-end checks. All sources are synthetic. No user data,
// project configuration, existing Git index or model endpoint is needed.
import './isolate-fixture-git.mjs';
import { enterFixtureHome } from './fixture-environment.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { executeCli } from '../packages/cli/dist/run.js';
import { compareCommittedReview, documentAnalysis } from './evaluation/workflows.mjs';
import { pythonChecks, pagedTables } from './evaluation/continuations.mjs';
import { untrackedParity, revisionParity } from './evaluation/revisions.mjs';
import { numAcc } from './evaluation/numacc.mjs';
import { XLSX } from './evaluation/formats.mjs';

const root = mkdtempSync(join(tmpdir(), 'zw-synthetic-'));
const write = (name, content) => writeFileSync(join(root, name), content);
const failures = [];
async function invoke(...args) {
  const result = await executeCli([...args, '--json'], { cwd: root });
  if (result.exitCode || result.stderr) throw new Error(result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

async function callers() {
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '--quiet');
  // Each case has an incompatible edit and a compatible alternative with the
  // same consumer. Half reach the consumer via an extra re-export.
  const cases = [
    [
      'function f(n:number){}',
      'function f(n:string){}',
      'function f(n:number|string){}',
      'f(2);',
      2345,
    ],
    ['function f(){}', 'function f(n:number){}', 'function f(n=1){}', 'f();', 2554],
    ['const f=1', 'const g=1', 'const f=2', 'void f;', 2305],
    ['const f={key:1}', 'const f={value:1}', 'const f={key:2}', 'void f.key;', 2339],
    ['const f=1', 'const f="a"', 'const f=2', 'const x:number=f;', 2322],
    [
      'class f{read(){}}',
      'class f{write(){}}',
      'class f{read(){return 1}}',
      'new f().read();',
      2339,
    ],
    [
      'interface f {a:number}',
      'interface f {a:number;b:number}',
      'interface f {a:number;b?:number}',
      'const x:f={a:1};',
      2741,
    ],
    ['const f=()=>2', 'const f=2', 'const f=()=>3', 'f();', 2349],
    ['const f=[1]', 'const f=["a"]', 'const f=[2]', 'const x:number=f[0];', 2322],
    [
      'const f=Promise.resolve(1)',
      'const f=Promise.resolve("a")',
      'const f=Promise.resolve(2)',
      'const x:number=await f;',
      2322,
    ],
    ['type f="a"|"b"', 'type f="b"', 'type f=string', 'const x:f="a";', 2322],
    [
      'function f(...x:number[]){}',
      'function f(...x:string[]){}',
      'function f(...x:unknown[]){}',
      'f(1);',
      2345,
    ],
  ];
  const expected = new Map(),
    edits = new Map();
  /** @type {Record<string, {types: string}>} */
  const subpaths = {};
  for (const [i, [initial, broken, compatible, usage, code]] of cases.entries()) {
    for (const bad of [false, true]) {
      const id = i + (bad ? '-changed' : '-compatible');
      const api = 'api-' + id,
        consumer = 'consumer-' + id + '.ts';
      const barrel = i % 2 ? 'barrel-' + id : api;
      const specifier = i % 3 === 0 ? '@synthetic/checks/' + id : './' + barrel + '.js';
      if (i % 3 === 0) subpaths['./' + id] = { types: './' + barrel + '.ts' };
      write(api + '.ts', 'export ' + initial);
      if (i % 2) write(barrel + '.ts', 'export * from "./' + api + '.js";');
      write(
        consumer,
        'import {f} from "' + specifier + '";\n' + usage + '\nconst existing:boolean=123;\n'
      );
      edits.set(api + '.ts', 'export ' + (bad ? broken : compatible));
      if (bad) expected.set(consumer, code);
    }
  }
  write('package.json', JSON.stringify({ name: '@synthetic/checks', exports: subpaths }));
  git('add', '--', '*.ts', 'package.json');
  for (const [name, content] of edits) write(name, content);
  const { impact } = await invoke('dev', 'review', '--worktree', '--impact');
  const missing = new Map(expected);
  let unexpected = 0;
  for (const { filePath, line, code } of impact.issues) {
    if (line === (code === 2305 ? 1 : 2) && missing.get(filePath) === code)
      missing.delete(filePath);
    else {
      unexpected++;
      failures.push({ unexpected: filePath, line, code });
    }
  }
  if (
    missing.size ||
    impact.omitted ||
    impact.workspaceImports !== 8 ||
    impact.unresolvedWorkspaceImports ||
    impact.unresolvedRelativeImports ||
    impact.incompleteConsumers
  )
    failures.push({
      missing: [...missing],
      omitted: impact.omitted,
      workspaceImports: impact.workspaceImports,
      unresolvedWorkspaceImports: impact.unresolvedWorkspaceImports,
      unresolved: impact.unresolvedRelativeImports,
      incomplete: impact.incompleteConsumers,
    });
  return {
    committed: await compareCommittedReview({ git, invoke, write, impact, failures }),
    broken: expected.size,
    compatible: cases.length,
    workspaceImports: impact.workspaceImports,
    detected: expected.size - missing.size,
    unexpected,
  };
}

function distance(a, b) {
  let prior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const c of a) {
    const row = [prior[0] + 1];
    for (let j = 1; j <= b.length; j++)
      row.push(Math.min(prior[j] + 1, row[j - 1] + 1, prior[j - 1] + Number(b[j - 1] !== c)));
    prior = row;
  }
  return prior[b.length];
}
async function document() {
  const pdf = fileURLToPath(new URL('../examples/docs/scan.pdf', import.meta.url));
  const args = ['doc', 'scan', pdf, '--focus', '周五'];
  const preview = await invoke(...args, '--dry-run');
  if (preview.status !== 'preview' || preview.pages || preview.operationPlan.network.length)
    failures.push({ preview: preview.status });
  if (process.platform !== 'darwin')
    return { preview: preview.status, recognition: 'skipped', reason: 'requires macOS' };
  const scan = await invoke(
    ...args,
    '--yes',
    '--plan-fingerprint',
    preview.operationPlan.fingerprint
  );
  const reference = [
    'First column Review the maps Keep this record Second column Read both notes Check the target',
    '结论：周五完成样本复核。',
  ];
  const normalize = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\p{P}\s]/gu, '');
  const errorRates = reference.map((text, i) => {
    const value = normalize(scan.pages[i]?.lines.map((l) => l.text).join('') ?? '');
    const truth = normalize(text);
    return distance(value, truth) / truth.length;
  });
  const focused = scan.evidence.some(
    (e) =>
      e.page === 2 &&
      e.text.includes('周五') &&
      scan.pages[1].lines.some((l) => l.line === e.line && l.text === e.text)
  );
  if (
    scan.pages.length !== 2 ||
    scan.pages[0].order !== 'columns' ||
    !focused ||
    errorRates.some((n) => n > 0.1)
  )
    failures.push({ errorRates, focused });
  return { pages: scan.pages.length, focused, normalizedCharacterErrorRates: errorRates };
}

// Compare with exact integer sums of products. Production uses floating
// point centering and rescaling. Keep the two calculations independent.
function referenceCorrelation(points) {
  let sx = 0n,
    sy = 0n,
    xx = 0n,
    yy = 0n,
    xy = 0n;
  for (const [a, b] of points) {
    const x = BigInt(a),
      y = BigInt(b);
    sx += x;
    sy += y;
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  const n = BigInt(points.length);
  return Number(n * xy - sx * sy) / Math.sqrt(Number((n * xx - sx * sx) * (n * yy - sy * sy)));
}
async function measurements() {
  let state = 0x1f3a;
  const draw = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state % 1001) - 500;
  };
  let maxError = 0;
  const runs = 128;
  for (let i = 0; i < runs; i++) {
    const points = Array.from({ length: 13 + (i % 31) }, () => [
      draw() + (i % 2 ? 1e12 : 0),
      draw() - (i % 3 ? 0 : 1e12),
    ]);
    const sheet = XLSX.utils.aoa_to_sheet([
      ['x', 'y', 'day'],
      ...points.map(([x, y], j) => [x, y, (i % 2 ? 43830 : 45292) + (j % 3)]),
      [1, 'bad', null],
      ['', 3, 45292],
      [2, null, 'bad'],
    ]);
    for (let j = 2; j < 2 + points.length; j++) sheet['C' + j].z = 'm/d/yy';
    const book = XLSX.utils.book_new();
    book.Workbook = { WBProps: { date1904: !!(i % 2) } };
    XLSX.utils.book_append_sheet(book, sheet, 'Readings');
    write('observations.xlsx', XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }));
    const { trend, correlation } = await invoke(
      'data',
      'analyze',
      'observations.xlsx',
      '--metric',
      'x',
      '--correlate',
      'y',
      '--trend',
      'day'
    );
    const error =
      correlation.coefficient === null
        ? Infinity
        : Math.abs(correlation.coefficient - referenceCorrelation(points));
    maxError = Math.max(maxError, error);
    const dates =
      trend.points.length === 3 &&
      trend.points.every(({ key, count, average }, k) => {
        const series = points.filter((_, j) => j % 3 === k);
        return (
          key === '2024-01-0' + (k + 1) &&
          count === series.length &&
          average === series.reduce((sum, [x]) => sum + x, 0) / count
        );
      });
    const reasons = [trend, correlation].every(
      ({ excluded, exclusions: e }) =>
        excluded === 3 && e.missingMetric === 1 && e.invalidKey === 1 && e.missingKey === 1
    );
    if (!dates || !reasons || correlation.pairs !== points.length || !(error <= 1e-12))
      failures.push({ series: i, dates, reasons, error });
  }
  return { runs, maxAbsoluteCorrelationError: maxError };
}

const restoreHome = enterFixtureHome(root);
try {
  const result = {
    scope: 'synthetic',
    review: await callers(),
    untracked: await untrackedParity(root),
    revisions: await revisionParity({ root, invoke, write }),
    python: await pythonChecks(root),
    paged: await pagedTables({ root, invoke, write }),
    tables: await documentAnalysis({ root, invoke, write, failures }),
    scan: await document(),
    analysis: await measurements(),
    numAcc: await numAcc({ write, invoke, failures }),
    failures,
  };
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (failures.length) process.exitCode = 1;
} finally {
  restoreHome();
  rmSync(root, { recursive: true, force: true });
}
