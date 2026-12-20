import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import path from 'node:path';

// Frozen TS fragments from packages/<domain>/src at 27fd780. These are
// mutations of real code, not confirmed bugs from a defect tracker.
const cases = JSON.parse(readFileSync(new URL('./review-cases.json', import.meta.url), 'utf8'));

const control = (original, changed, i) => {
  switch (i % 5) {
    case 0:
      return [original, '  ' + original + '  '];
    case 1:
      return ['// ' + original, '// ' + changed];
    case 2:
      return [original, original + ' // fetch(url) in an example'];
    case 3:
      return [original, 'const label = "test.only(example)";\n' + original];
    default:
      return [original, original + ' // see notes'];
  }
};

export async function reviewTasks({ root, run, check, split }) {
  const tasks = cases
    .flatMap(([source, original, from, to, rule], i) => {
      const changed = original.replace(from, to);
      return [
        { id: 'mutant/' + source, lines: [original, changed], rule },
        { id: 'control/' + source, lines: control(original, changed, i) },
      ].map((t) => ({ ...t, held: (i + Math.floor(i / 5)) % 5 === 4 }));
    })
    .filter((t) => split(t.held));
  // Each batch measures one real Git review. The unit scored is a labeled file.
  for (let start = 0; start < tasks.length; start += 10) {
    const batch = tasks.slice(start, start + 10);
    const cwd = path.join(root, 'batch-' + start);
    mkdirSync(cwd);
    const git = (...args) => execFileSync('git', args, { cwd });
    git('init', '--quiet');
    const write = (side) =>
      batch.forEach(({ lines }, i) =>
        writeFileSync(path.join(cwd, i + '.ts'), '// unchanged\n' + lines[side] + '\n')
      );
    write(0);
    git('add', '--', '.');
    write(1);
    const result = await run('dev', ['review', '--worktree'], cwd);
    for (const [i, task] of batch.entries()) {
      const found =
        result.findings?.filter((f) => f.filePath === i + '.ts' && f.severity === 'warning') ?? [];
      const ok =
        result.status === 'ok' &&
        result.summary?.files.includes(i + '.ts') &&
        (task.rule
          ? found.length === 1 &&
            found[0].ruleId === task.rule &&
            found[0].line === 2 &&
            found[0].detail.length > 20
          : !found.length);
      check(
        'dev',
        task.id,
        ok,
        task.rule || 'no warning',
        found.map((f) => [f.ruleId ?? f.title, f.line]),
        {
          expected: task.rule ? 1 : 0,
          reported: found.length,
          hits: task.rule && found.some((f) => f.ruleId === task.rule && f.line === 2) ? 1 : 0,
        }
      );
    }
  }
}
