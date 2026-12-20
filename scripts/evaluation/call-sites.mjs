// Check a staged patch without importing or running its contents.
export function callSites({ put, git, check }) {
  const files = {
    'effects.mts': [
      "import cp from 'node:child_process';",
      "import * as files from 'node:fs/promises';",
      'export async function move(file, archive) {',
      '  await files.mkdir(archive);',
      '  cp.fork(file);',
      '  const expression = /move/.exec(file);',
      '  await files.rename(file, archive);',
      '  cp.exec(file);',
      '  await files.unlink(file);',
      '}',
    ],
    'declarations.ts': [
      'export interface Adapter {',
      '  fetch(name: string): Promise<string>',
      '  spawn(id: string): void',
      '}',
      'export function writeFile(data: string) { return data.trim() }',
    ],
    'calls.ts': [
      'export async function submit(client, fs, runner) {',
      "  await client.fetch?.('status')",
      "  await fs.writeFile?.('report.txt','ready')",
      "  runner.spawn?.('example')",
      '}',
    ],
    'renamed.ts': [
      "import { writeFile as save } from 'node:fs/promises'",
      "import { execFile as start } from 'node:child_process'",
      'export async function report(content: string) {',
      "  await save('out.txt', content)",
      "  start('example', [])",
      '}',
    ],
  };
  const paths = Object.keys(files);
  for (const [file, lines] of Object.entries(files)) put(file, lines.join('\n') + '\n');
  git('add', '--', ...paths);
  const locations = (r, file) =>
    r.findings
      .filter(
        (f) => f.filePath === file && ['execution', 'filesystem', 'network'].includes(f.category)
      )
      .flatMap((f) => (f.lineEvidence?.lines ?? [f.line]).map((n) => [f.category, n]))
      .sort((a, b) => a[1] - b[1]);
  const command = ['dev', 'review', '--staged'];
  for (const [name, file, expected] of [
    ['skip method signatures and functions', 'declarations.ts', []],
    [
      'locate repeated calls without mistaking a regular expression for a process',
      'effects.mts',
      [
        ['filesystem', 4],
        ['execution', 5],
        ['filesystem', 7],
        ['execution', 8],
        ['filesystem', 9],
      ],
    ],
    [
      'locate optional calls',
      'calls.ts',
      [
        ['network', 2],
        ['filesystem', 3],
        ['execution', 4],
      ],
    ],
    [
      'locate renamed Node imports',
      'renamed.ts',
      [
        ['filesystem', 4],
        ['execution', 5],
      ],
    ],
  ])
    check('dev', name, command, expected, (r) => locations(r, file));
  const context = files['effects.mts'].join('\n') + '\n' + '// unchanged context\n'.repeat(9);
  put('effects.mts', context);
  git('add', '--', 'effects.mts');
  put(
    'effects.mts',
    context +
      [
        "cp.fork('file');",
        "const alternative=files=>files.mkdir('path');",
        "files.rename('old','new');",
        "const parser=/file/.exec('file');",
      ].join('\n') +
      '\n'
  );
  check(
    'dev',
    'resolve distant imports without counting local substitutes',
    ['dev', 'review', '--worktree', '--impact'],
    [
      ['execution', 20],
      ['filesystem', 22],
    ],
    (r) => locations(r, 'effects.mts')
  );
}
