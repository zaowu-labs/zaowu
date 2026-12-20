import { it, expect } from 'vitest';
import { orderPage, type RecognitionBox } from './layout.js';

const box = (
  text: string,
  x: number,
  y: number,
  width = 0.23,
  confidence = 0.96
): RecognitionBox => ({ text, x, y, width, height: 0.03, confidence });
it('reads two-column bands independently between spanning headings', () => {
  const input = [
    box('Title', 0.1, 0.1, 0.8),
    box('A', 0.1, 0.2),
    box('B', 0.1, 0.3),
    box('C', 0.61, 0.21),
    box('D', 0.61, 0.31),
    box('Section', 0.1, 0.4, 0.8),
    box('E', 0.1, 0.55),
    box('F', 0.1, 0.6),
    box('G', 0.6, 0.5),
    box('H', 0.6, 0.62),
  ].reverse();
  const result = orderPage(input, 'auto');
  expect(result.order).toBe('columns');
  expect(result.lines.map((b) => b.text)).toEqual([
    'Title',
    'A',
    'B',
    'C',
    'D',
    'Section',
    'E',
    'F',
    'G',
    'H',
  ]);
  expect(orderPage(input, 'rows').lines[1].text).toBe('A\tC');
});
it('preserves aligned numeric rows and carries the lower confidence and union bounds', () => {
  const input = [
    box('A', 0.07, 0.1),
    box('19', 0.6, 0.102, 0.1, 0.43),
    box('B', 0.07, 0.2),
    box('25', 0.6, 0.202),
  ];
  const result = orderPage(input, 'auto');
  expect(result.order).toBe('rows');
  expect(result.lines[0]).toMatchObject({ text: 'A\t19', x: 0.07, y: 0.1, confidence: 0.43 });
  expect(result.lines[0].width).toBeCloseTo(0.63);
  expect(orderPage(input, 'columns').lines.map((b) => b.text)).toEqual(['A', 'B', '19', '25']);
  expect(orderPage([], 'auto').lines).toEqual([]);
});
