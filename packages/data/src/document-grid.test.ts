import { it, expect } from 'vitest';
import { analyzeDocumentTable } from './index.js';

const grid = {
  filePath: 'grid.md',
  headers: [' label ', 'score'],
  rows: [
    ['a', ' 5 '],
    ['b', 'pending'],
  ],
};
const source = { number: 1, format: 'markdown' as const, line: 3 };
it('normalizes a document grid without modifying its source or keeping mutable references', () => {
  const info = { ...source };
  const result = analyzeDocumentTable(grid, info, { metric: 'score', trace: true });
  info.line++;
  expect(grid.rows[0][1]).toBe(' 5 ');
  expect(result.documentTable?.line).toBe(3);
  expect(result.trace?.items[0].location).toEqual({
    kind: 'table',
    row: 3,
    column: 2,
    line: 6,
    table: 1,
  });
});
it('rejects inconsistent coordinates, label projections, ragged rows and header collisions', () => {
  for (const invalid of [
    { line: 0 },
    { page: 1 },
    { number: -1 },
    { filledColumn: 'score' },
    { line: Number.MAX_SAFE_INTEGER },
  ]) {
    expect(() => analyzeDocumentTable(grid, { ...source, ...invalid })).toThrow(
      /source information/
    );
  }
  for (const invalid of [{ rows: [['a']] }, { headers: ['label', ' label '] }]) {
    expect(() => analyzeDocumentTable({ ...grid, ...invalid }, source)).toThrow(/named columns/);
  }
});

it('preserves page-local rows including the first record of the next table', () => {
  const segments = [
    { number: 4, page: 7, firstRecord: 1, rowCount: 1 },
    { number: 5, page: 8, firstRecord: 2, rowCount: 1, inferred: true as const },
  ];
  const ref = { format: 'pdf' as const, number: 4, page: 7, inferred: true as const, segments };
  const result = analyzeDocumentTable(grid, ref, { metric: 'score', trace: true });
  expect(result.trace?.items[0]).toMatchObject({
    record: 2,
    reason: 'invalidNumber',
    location: { kind: 'table', table: 5, page: 8, row: 2, column: 2 },
  });
  for (const invalid of [
    { page: 7 },
    { firstRecord: 3 },
    { firstRecord: 1 },
    { rowCount: 2 },
    { number: 4 },
    { inferred: undefined },
  ]) {
    expect(() =>
      analyzeDocumentTable(grid, {
        ...ref,
        segments: [segments[0], { ...segments[1], ...invalid }],
      })
    ).toThrow(/source information/);
  }
  segments[1].page = 22;
  expect(result.documentTable?.segments?.[1].page).toBe(8);
  expect(() => analyzeDocumentTable(grid, { ...source, segments })).toThrow(/source information/);
});
