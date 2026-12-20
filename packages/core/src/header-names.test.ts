import { expect, it } from 'vitest';
import { resolveTableHeaders } from './index.js';

it('reserves literal suffixes and blank-column names across the entire row', () => {
  const raw = ['', 'column_1', 'x', 'x', 'x_2', 'column_1_2', 'x_4', 'x'];
  expect(resolveTableHeaders(raw, 27)).toEqual({
    headers: ['column_1_3', 'column_1', 'x', 'x_3', 'x_2', 'column_1_2', 'x_4', 'x_5'],
    headerAdjustments: [
      { column: 27, name: 'column_1_3', reason: 'blank' },
      { column: 30, name: 'x_3', reason: 'duplicate', original: 'x', keptColumn: 29 },
      { column: 34, name: 'x_5', reason: 'duplicate', original: 'x', keptColumn: 29 },
    ],
  });
});

it('keeps the first exact spelling or otherwise the first trimmed spelling', () => {
  const raw = [
    ' A',
    'A',
    'A',
    ' A ',
    'B ',
    ' B',
    'A_2',
    'B_2',
    '__proto__',
    '__proto__',
    '__proto___2',
  ];
  const { headers } = resolveTableHeaders(Object.freeze(raw));
  expect(headers).toEqual([
    'A_3',
    'A',
    'A_4',
    'A_5',
    'B',
    'B_3',
    'A_2',
    'B_2',
    '__proto__',
    '__proto___3',
    '__proto___2',
  ]);
  expect(resolveTableHeaders(headers)).toEqual({ headers });
});

it('assigns 1,024 unambiguous names without renaming any of the reserved suffixes', () => {
  const raw = Array.from({ length: 1024 }, (_, i) => (i % 2 === 0 ? 'x' : 'x_' + (i + 1)));
  const { headers, headerAdjustments } = resolveTableHeaders(raw);
  expect(new Set(headers).size).toBe(1024);
  expect(headerAdjustments?.length).toBe(511);
  expect(headers.every((name, i) => i % 2 === 0 || name === raw[i])).toBe(true);
  expect(resolveTableHeaders(headers).headerAdjustments).toBeUndefined();
});

it.each([0, -1, 1.2, NaN, Number.MAX_SAFE_INTEGER])(
  'rejects invalid or overflowing origins %s',
  (first) => {
    expect(() => resolveTableHeaders(['a', 'a'], first)).toThrow(/starting column/);
  }
);
