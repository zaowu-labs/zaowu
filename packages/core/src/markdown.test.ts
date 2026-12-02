import { expect, it } from 'vitest';
import { scanMarkdown } from './markdown';

it.each(['\n', '\r\n', '\r'])('reads report headings and prose with %j line endings', (eol) => {
  const doc = [
    '---',
    'owner: A',
    '---',
    'Quarterly report',
    '===',
    '',
    'Decisions',
    '---',
    '',
    'Approve the budget.',
    '',
    '---',
    '',
    '```',
    'Fake',
    '===',
    '```',
    '    example',
  ].join(eol);
  expect(scanMarkdown(doc)).toEqual({
    headings: [
      { level: 1, title: 'Quarterly report', line: 4 },
      { level: 2, title: 'Decisions', line: 7 },
    ],
    prose: ['Approve the budget.'],
    firstProseLine: 10,
    codeBlockCount: 1,
  });
});
