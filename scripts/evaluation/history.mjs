import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

// Full clones only. Pin the source so new commits never change the sample.
// No checkouts, revision scripts, or repository content are executed.
const revision = '27fd7807448ff93735083d611ac8086361881253';
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 15000 });
function history() {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true')
    throw new Error(
      'Historical evaluation requires a full Git clone. Use pnpm eval:tasks for the portable suite.'
    );
  const output = git(
    'log',
    '--format=@%H %cs',
    '--no-renames',
    '--numstat',
    '--no-ext-diff',
    '--no-textconv',
    revision
  );
  const changes = [];
  const series = new Map();
  let sha, day;
  for (const line of output.split('\n')) {
    if (line.startsWith('@')) {
      [sha, day] = line.slice(1).split(' ');
      continue;
    }
    const [added, removed, file] = line.split('\t');
    if (!file || added === '-') continue;
    const row = { file, sha, day, added: Number(added), removed: Number(removed) };
    if (!series.has(file)) series.set(file, []);
    series.get(file).push(row);
    changes.push(row);
  }
  return { changes, series };
}

async function documents({ root, run, check }, changes) {
  const blobs = new Set();
  for (const row of changes) {
    if (!row.file.endsWith('.md') || !row.added) continue;
    const body = git('show', row.sha + ':' + row.file);
    const hash = createHash('sha256').update(body).digest('hex');
    if (blobs.has(hash)) continue;
    blobs.add(hash);
    const file = path.join(root, 'source.md');
    writeFileSync(file, body);
    const lines = body.split(/\r\n?|\n/);
    const result = await run('doc', ['summary', file]);
    const quotes = result.evidence ?? [];
    const valid =
      quotes.length > 0 &&
      quotes.length <= 3 &&
      quotes.every(
        (e, i) =>
          e.text.trim() &&
          !/^\[?!\[/.test(e.text) &&
          e.line > 0 &&
          e.line >= (quotes[i - 1]?.line ?? 1) &&
          lines
            .slice(e.line - 1, e.endLine ?? e.line)
            .join('\n')
            .includes(e.text)
      ) &&
      quotes.map((q) => q.text).join(' ') === result.summary;
    check(
      'doc',
      row.sha.slice(0, 8) + '/' + row.file,
      valid,
      '1 to 3 verifiable, ordered source excerpts',
      quotes
    );
    if (blobs.size === 100) return;
  }
  throw new Error('Expected 100 distinct Markdown blobs. Check your Git history.');
}

async function tables({ root, run, check }, series) {
  let n = 0;
  for (const [file, rows] of series) {
    if (rows.length < 4) continue;
    const input = path.join(root, 'changes.csv');
    writeFileSync(
      input,
      ['day,added,removed', ...rows.map((r) => [r.day, r.added, r.removed].join(','))].join('\n')
    );
    const result = await run('data', [
      'analyze',
      input,
      '--metric',
      'added',
      '--trend',
      'day',
      '--correlate',
      'removed',
    ]);
    const sorted = rows.map((r) => r.added).sort((a, b) => a - b);
    const mid = Math.floor(rows.length / 2);
    const median = (sorted[mid] + sorted[rows.length - 1 - mid]) / 2;
    const daily = [...new Set(rows.map((r) => r.day))].sort().map((day) => {
      const items = rows.filter((r) => r.day === day);
      return {
        key: day,
        count: items.length,
        average: items.reduce((t, r) => t + r.added, 0) / items.length,
      };
    });
    // Independent reference on small, integral Git counts.
    const sum = (f) => rows.reduce((t, r) => t + f(r), 0);
    const length = rows.length;
    const sx = sum((r) => r.added),
      sy = sum((r) => r.removed);
    const denominator = Math.sqrt(
      (length * sum((r) => r.added ** 2) - sx ** 2) *
        (length * sum((r) => r.removed ** 2) - sy ** 2)
    );
    const correlation = denominator
      ? (length * sum((r) => r.added * r.removed) - sx * sy) / denominator
      : null;
    const observed = result.correlation?.coefficient;
    const ok =
      result.distributions?.[0]?.median === median &&
      result.trend?.points.length === daily.length &&
      daily.every((p, i) => {
        const q = result.trend.points[i];
        return p.key === q.key && p.count === q.count && p.average === q.average;
      }) &&
      (correlation === null
        ? observed === null
        : typeof observed === 'number' && Math.abs(observed - correlation) < 1e-10);
    check(
      'data',
      file,
      ok,
      { median, daily, correlation },
      {
        median: result.distributions?.[0]?.median,
        daily: result.trend?.points,
        correlation: observed,
      }
    );
    if (++n === 100) return;
  }
  throw new Error('Expected 100 actual file histories with at least four observations.');
}

async function patches({ run, check, root }, changes) {
  let count = 0;
  for (const row of changes) {
    if (!row.file.endsWith('.ts') || row.file.endsWith('.test.ts') || !row.added || !row.removed)
      continue;
    const { file, sha, added, removed } = row;
    // Substitute only the revision pair and path for the live index.
    const runner = (command, args) => {
      if (command !== 'git' || args[0] !== 'diff' || !args.includes('--cached'))
        throw new Error('Unexpected Git operation');
      return git(
        ...args.filter((v) => v !== '--cached'),
        '--no-renames',
        sha + '^',
        sha,
        '--',
        file
      );
    };
    const result = await run('dev', ['review', '--staged'], root, runner);
    const hunks = result.diffHunks ?? [];
    const valid =
      result.summary?.files.length === 1 &&
      result.summary.files[0] === file &&
      result.summary.additions === added &&
      result.summary.deletions === removed &&
      hunks.reduce((n, h) => n + h.addedLines, 0) === added &&
      hunks.reduce((n, h) => n + h.removedLines, 0) === removed &&
      result.findings.every(
        (f) =>
          !f.line ||
          (f.filePath === file &&
            hunks.some(
              (h) => h.header === f.hunkHeader && f.line >= h.startLine && f.line <= h.endLine
            ))
      );
    check(
      'dev',
      sha.slice(0, 8) + '/' + file,
      valid,
      { added, removed },
      result.summary ?? result.error
    );
    if (++count === 100) return;
  }
  throw new Error('Expected 100 changed TypeScript patches.');
}
export async function historyTasks(api) {
  const { changes, series } = history();
  await patches(api, changes);
  await documents(api, changes);
  await tables(api, series);
}
