import { describe, it, expect } from 'vitest';
import { collectPage } from './pdf-tables.js';
import { components } from './pdf-lattice.js';
import { gridRules, type Rules, type TextRun } from './pdf-lines.js';
import { TableCollector } from './table-grid.js';

function matrix(offset = 0): Rules {
  return {
    horizontal: [0, 40, 80].map((at) => ({ start: offset, end: offset + 100, at })),
    vertical: [0, 50, 100].map((x) => ({ start: 0, end: 80, at: x + offset })),
  };
}
function run(x: number, y: number, text: string): TextRun {
  return { x, y, width: 10, height: 10, text };
}
function read(rules: Rules, ...runs: TextRun[]) {
  const collector = new TableCollector();
  collectPage(3, rules, runs, collector);
  return collector.tables;
}

describe('PDF geometry', () => {
  it('separates adjacent tables, joins split rules, orders fragments and keeps blank positions', () => {
    const r = matrix(),
      other = matrix(120);
    r.horizontal.splice(1, 1, { at: 40, start: 0, end: 49.9 }, { at: 40.1, start: 50, end: 100 });
    r.horizontal.push(...other.horizontal);
    r.vertical.push(...other.vertical);
    const tables = read(
      r,
      run(21, 12, 'B'),
      run(7, 12, 'A'),
      run(58, 10, 'unit'),
      run(7, 28, 'name'),
      run(125, 70, 'second')
    );
    expect(tables).toMatchObject([
      { page: 3, number: 1, headers: ['A B\nname', 'unit'], rows: [['', '']] },
      { page: 3, number: 2, headers: ['', ''], rows: [['second', '']] },
    ]);
  });
  it('does not infer cells from free text, isolated borders or empty graphic grids', () => {
    const rules = matrix();
    expect(read(rules)).toEqual([]);
    expect(read(rules, run(112, 20, 'other'))).toEqual([]);
    rules.vertical[0].start = 20;
    expect(read(rules, run(2, 25, 'no'))).toEqual([]);
  });
  it('refuses text on a divider and non-rectangular spans', () => {
    expect(() => read(matrix(), run(46, 25, 'broken'))).toThrow(/reconstruct/);
    expect(() => read(matrix(), { ...run(10, 25, 'rotated'), rotated: true })).toThrow(
      /reconstruct/
    );
    const r = matrix();
    r.horizontal[1].start = 50;
    r.vertical[1].start = 40;
    expect(() => read(r, run(2, 20, 'L'))).toThrow(/reconstruct/);
  });
  it('bounds crossings before allocating the grid', () => {
    const lines = Array.from({ length: 1500 }, (_, at) => ({ at, start: 0, end: 1500 }));
    expect(() => components({ horizontal: lines, vertical: lines })).toThrow(/complex/);
  });
  it('interprets only narrow, closed rectangles as filled rules and restores transforms', async () => {
    const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const { OPS } = pdf;
    const rect = (w: number, h: number) => [
      OPS.fill,
      [new Float32Array([0, 0, 0, 1, w, 0, 1, w, h, 1, 0, h, 3])],
    ];
    const rules = gridRules(
      pdf,
      {
        fnArray: [
          OPS.save,
          OPS.transform,
          OPS.constructPath,
          OPS.restore,
          OPS.constructPath,
          OPS.constructPath,
        ],
        argsArray: [[], [1, 0, 0, 1, 5, 11], rect(40, 1), [], rect(1, 80), rect(40, 80)],
      },
      [1, 0, 0, 1, 0, 0]
    );
    expect(rules).toEqual({
      horizontal: [{ at: 11.5, start: 5, end: 45 }],
      vertical: [{ at: 0.5, start: 0, end: 80 }],
    });
  });
});

describe('opt-in alignment inference', () => {
  const heading = [run(1, 100, 'team'), run(85, 100, 'score')];
  const rows = [
    ...heading,
    run(1, 112, 'A'),
    run(85, 112, '4'),
    run(1, 124, 'B'),
    run(85, 124, '6'),
  ];
  const infer = (input: TextRun[], rules: Rules = { horizontal: [], vertical: [] }) => {
    const output = new TableCollector(true);
    collectPage(7, rules, input, output);
    return output.tables;
  };
  it('keeps a sparse row and joins glyphs without silently reordering columns', () => {
    const source = [
      ...rows,
      run(1, 136, 'C'),
      run(1, 148, 'D'),
      run(85, 148, '1'),
      run(95, 148, '2'),
    ].reverse();
    expect(infer(source)).toMatchObject([
      {
        page: 7,
        inferred: true,
        headers: ['team', 'score'],
        rows: [
          ['A', '4'],
          ['B', '6'],
          ['C', ''],
          ['D', '12'],
        ],
      },
    ]);
    expect(read({ horizontal: [], vertical: [] }, ...source)).toEqual([]);
  });
  it('keeps ruled and unruled tables distinct in reading order', () => {
    const tables = infer([...rows, run(2, 17, 'header'), run(60, 70, '5')], matrix());
    expect(tables).toMatchObject([
      { number: 1, headers: ['header', ''], rows: [['', '5']] },
      { number: 2, inferred: true, headers: ['team', 'score'] },
    ]);
    expect(tables[0].inferred).toBeUndefined();
  });
  it('requires repeated positions and numerical evidence, excluding prose and ambiguous overlaps', () => {
    expect(infer(rows.slice(0, 4))).toEqual([]);
    expect(infer(rows.map((r) => ({ ...r, text: 'whole column' })))).toEqual([]);
    expect(infer(rows.map((r) => (r.text === '6' ? { ...r, x: 44 } : r)))).toEqual([]);
    expect(infer(rows.map((r) => (r.text === 'B' ? { ...r, width: 85 } : r)))).toEqual([]);
    expect(
      infer([
        ...heading,
        run(1, 112, 'A'),
        run(85, 112, 'note'),
        run(1, 124, 'B'),
        run(85, 124, 'more'),
      ])
    ).toEqual([]);
  });
});
