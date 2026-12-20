import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { createRuledPdfFixture, writeDocxGrid } from './formats.mjs';

// Pin the staged baseline, then capture the exact worktree edits used by
// the existing caller oracle. An unrelated local change must have no effect.
export async function compareCommittedReview({ git, invoke, write, impact, failures }) {
  const command = (...args) =>
    git(...args)
      .toString()
      .trim();
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'synthetic');
  const commit = (...args) =>
    command('commit-tree', command('write-tree'), ...args, '-m', 'fixture');
  const base = commit();
  git('add', '--', '*.ts');
  const head = commit('-p', base);
  git('update-ref', 'HEAD', head);
  write('extra.ts', 'export const local=true;');
  git('add', '--', 'extra.ts');
  write('package.json', '{}');
  const report = await invoke('dev', 'review', '--base', base, '--impact');
  const equal =
    report.range?.mergeBase === base &&
    report.range.headCommit === head &&
    !report.summary.files.includes('extra.ts') &&
    !report.summary.files.includes('package.json') &&
    isDeepStrictEqual(report.impact, impact);
  if (!equal) failures.push({ scope: 'branch', expected: impact, actual: report.impact });
  return { sameAsWorktree: equal, detected: report.impact.issues.length };
}

export async function documentAnalysis({ root, invoke, write, failures }) {
  const rows = [
    ['series', 'value'],
    ['A', '3'],
    ['A', '7'],
    ['B', 'pending'],
  ];
  write('checks.pdf', createRuledPdfFixture());
  write(
    'checks.md',
    ['# Checks', '', rows[0].join('|'), '---|---', ...rows.slice(1).map((r) => r.join('|'))].join(
      '\n'
    )
  );
  await writeDocxGrid(join(root, 'checks.docx'), rows);
  write(
    'checks.html',
    '<table><tr><th>series</th><th>value</th></tr>' +
      '<tr><td rowspan="2">A</td><td>3</td></tr><tr><td>7</td></tr>' +
      '<tr><td>B</td><td>pending</td></tr></table>'
  );
  const matched = [];
  for (const format of ['markdown', 'docx', 'html', 'pdf']) {
    const fill = ['html', 'pdf'].includes(format) ? ['--fill-merged', 'series'] : [];
    const report = await invoke(
      'data',
      'analyze',
      'checks.' + (format === 'markdown' ? 'md' : format),
      '--table',
      '1',
      '--metric',
      'value',
      '--group-by',
      'series',
      '--trace',
      ...fill
    );
    const expected = {
      kind: 'table',
      table: 1,
      row: 4,
      column: 2,
      ...(format === 'pdf' ? { page: 2 } : {}),
      ...(format === 'markdown' ? { line: 7 } : {}),
    };
    const examples = report.trace.items;
    if (
      report.documentTable?.format === format &&
      report.quality.recordCount === 3 &&
      report.grouping.groups.length === 1 &&
      report.grouping.groups[0].key === 'A' &&
      report.grouping.groups[0].average === 5 &&
      report.grouping.groups[0].count === 2 &&
      examples.length === 1 &&
      examples[0]?.reason === 'invalidNumber' &&
      isDeepStrictEqual(examples[0].location, expected)
    )
      matched.push(format);
    else failures.push({ format, expected, examples, groups: report.grouping.groups });
  }
  return { matched };
}
