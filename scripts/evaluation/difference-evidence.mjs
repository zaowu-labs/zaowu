// Follow one change from a code guard to the long notes in two exports.
export function differenceEvidence({ put, git, check }) {
  const guard = 'range-check.ts';
  const rule = (condition) => 'export const accepts = (n: number) => ' + condition + ';\n';
  put(guard, rule('n >= 20 && n < 50'));
  git('add', '--', guard);
  const findings = (r) =>
    r.findings
      .filter((item) => item.filePath === guard && item.ruleId)
      .map((item) => [item.line, item.ruleId])
      .sort();
  put(guard, rule('n > 25 && n <= 49'));
  check(
    'dev',
    'report both changed bounds and both inclusivity edits on one line',
    ['dev', 'review', '--worktree'],
    [
      [1, 'boundary'],
      [1, 'threshold'],
    ],
    findings
  );
  put(guard, rule('n >= 2e1 && n < 50.0'));
  check('dev', 'keep equivalent endpoints quiet', ['dev', 'review', '--worktree'], [], findings);

  const prefix = '🔍' + 'x'.repeat(200);
  const line = (number) => prefix + number + ' days';
  for (const [file, limit] of [
    ['old', 50],
    ['new', 49],
  ]) {
    put(file + '.txt', 'stable\n' + line(limit) + '\ntail\n');
    put(file + '.csv', 'id,note\n01,' + line(limit) + '\n');
  }
  const difference = {
    before: { start: 202, count: 2, text: '50' },
    after: { start: 202, count: 2, text: '49' },
  };
  const doc = ['doc', 'compare', 'old.txt', 'new.txt', '--context', '1', '--strict'];
  check(
    'doc',
    'locate an edit beyond the start of a long source line',
    doc,
    [2, difference, false],
    (r) => [r.changes[3].after.line, r.changes[3].difference, r.strictPassed],
    { exit: 1 }
  );
  check(
    'doc',
    'stream the same character evidence with original text',
    [...doc, '--jsonl'],
    [difference, line(49), false],
    (rows) => [rows[4].difference, rows[4].after.text, rows.at(-1).strictPassed],
    { exit: 1 }
  );
  const data = ['data', 'compare', 'old.csv', 'new.csv', '--key', 'id', '--strict'];
  check(
    'data',
    'show the changed part of cells with identical previews',
    data,
    [true, difference, false],
    (r) => {
      const cell = r.examples.changed[0].cells[0];
      return [cell.truncated, cell.difference, r.strictPassed];
    },
    { exit: 1 }
  );
  check(
    'data',
    'retain complete source text for streamed cells',
    [...data, '--jsonl'],
    [line(50), line(49), false],
    (rows) => [rows[1].cells[0].before, rows[1].cells[0].after, rows.at(-1).strictPassed],
    { exit: 1 }
  );
}
