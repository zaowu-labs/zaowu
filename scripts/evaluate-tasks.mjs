import './isolate-fixture-git.mjs';
import { enterFixtureHome } from './fixture-environment.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { executeCli } from '../packages/cli/dist/run.js';
import { historyTasks } from './evaluation/history.mjs';
import { reviewTasks } from './evaluation/review.mjs';
import { docTasks } from './evaluation/doc.mjs';
import { dataTasks } from './evaluation/data.mjs';

const args = process.argv.slice(2);
const splits = args.filter((v) => ['--development', '--held-out', '--history'].includes(v));
if (splits.length > 1 || args.some((v) => !['--json', ...splits].includes(v)))
  throw new Error('Usage: pnpm eval:tasks [--development | --held-out | --history] [--json]');
const split = (held) => !splits.length || held === (splits[0] === '--held-out');
const root = mkdtempSync(path.join(tmpdir(), 'zw-evaluation-'));
const failures = [];
const ids = new Set();
/** @type {Record<string,number[]>} */
const timings = { dev: [], doc: [], data: [] };
const totals = Object.fromEntries(
  Object.keys(timings).map((k) => [k, { passed: 0, total: 0, calls: 0, p50ms: 0, p95ms: 0 }])
);
let expected = 0,
  reported = 0,
  hits = 0,
  negative = 0,
  falseAlarms = 0;

async function run(domain, params, cwd = root, commandRunner) {
  const start = performance.now();
  const result = await executeCli([domain, ...params, '--json'], { cwd, commandRunner });
  timings[domain].push(performance.now() - start);
  if (result.stdout && result.stderr)
    throw new Error('Mixed output for ' + domain + ' ' + params[0]);
  const value = JSON.parse(result.stdout || result.stderr);
  if (result.exitCode !== 0 && value.status === 'ok') throw new Error('Inconsistent exit status');
  return value;
}
function check(domain, id, ok, want, got, review) {
  const key = domain + '/' + id;
  if (ids.has(key)) throw new Error('Duplicate task ' + key);
  ids.add(key);
  totals[domain].total++;
  if (ok) totals[domain].passed++;
  else failures.push({ id: key, want, got: got ?? null });
  if (review) {
    hits += review.hits;
    expected += review.expected;
    reported += review.reported;
    if (!review.expected) {
      negative++;
      if (review.reported) falseAlarms++;
    }
  }
}
const restoreHome = enterFixtureHome(root);
try {
  for (const suite of splits[0] === '--history'
    ? [historyTasks]
    : [reviewTasks, docTasks, dataTasks])
    await suite({ root, run, check, split });
  const size = splits[0] === '--development' ? 80 : splits[0] === '--held-out' ? 20 : 100;
  for (const [domain, times] of Object.entries(timings)) {
    const required = domain === 'dev' && splits[0] !== '--history' ? 2 * size : size;
    if (totals[domain].total !== required)
      throw new Error(
        'Unexpected task count for ' + domain + '. Check the corpus before updating expectations.'
      );
    times.sort((a, b) => a - b);
    const ms = (p) => Number(times[Math.ceil(times.length * p) - 1].toFixed(2));
    Object.assign(totals[domain], { calls: times.length, p50ms: ms(0.5), p95ms: ms(0.95) });
  }
  const review = expected
    ? {
        hits,
        expected,
        reported,
        precision: reported ? hits / reported : null,
        recall: hits / expected,
        falseAlarms,
        negative,
        falsePositiveRate: falseAlarms / negative,
      }
    : undefined;
  const report = {
    version: 1,
    split: splits[0]?.slice(2) ?? 'all',
    totals,
    review,
    mode: 'local',
    failures,
  };
  const lines = Object.entries(totals).map(
    ([k, v]) =>
      k +
      ' ' +
      v.passed +
      '/' +
      v.total +
      ' | ' +
      v.calls +
      ' calls | p50 ' +
      v.p50ms +
      ' ms | p95 ' +
      v.p95ms +
      ' ms'
  );
  process.stdout.write(
    (args.includes('--json')
      ? JSON.stringify(report, null, 2)
      : [
          ...lines,
          ...(review ? ['review ' + JSON.stringify(review)] : []),
          ...failures.slice(0, 10).map((f) => JSON.stringify(f)),
          ...(failures.length
            ? ['Failed ' + failures.length + ' tasks. Run with --json for all IDs.']
            : []),
        ].join('\n')) + '\n'
  );
  if (failures.length) process.exitCode = 1;
} finally {
  restoreHome();
  rmSync(root, { recursive: true, force: true });
}
