import { expect, it } from 'vitest';
import { callerGraph } from './impact-graph.js';

it('matches exhaustive per-origin walks across revisions, cycles, edits and deletions', () => {
  let seed = 1234;
  const pick = (n: number) =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 < 1 / n;
  const names = Array.from({ length: 16 }, (_, i) => 'file' + i);
  const subset = (n: number) => names.filter(() => pick(n));
  const makeGraph = () => ({
    dependencies: new Map(names.map((name) => [name, new Set(subset(12))])),
    incomplete: new Set(subset(9)),
  });
  for (let round = 0; round < 128; round++) {
    const prior = makeGraph(),
      current = makeGraph();
    const changed = new Set(subset(3));
    const after = new Map(names.filter(() => !pick(6)).map((name) => [name, '']));
    const result = callerGraph(prior, current, changed, after);
    const expected = new Map<string, Set<string>>();
    for (const graph of [prior, current]) {
      const closure = (root: string) => {
        const reached = new Set([root]);
        for (const item of reached)
          for (const [name, deps] of graph.dependencies) if (deps.has(item)) reached.add(name);
        return reached;
      };
      const limited = new Set([...graph.incomplete].flatMap((root) => [...closure(root)]));
      expect(graph === prior ? result.previouslyLimited : result.limited).toEqual(limited);
      for (const root of changed) {
        for (const file of closure(root)) {
          if (root === file || !after.has(file)) continue;
          if (!expected.has(file)) expected.set(file, new Set());
          expected.get(file)!.add(root);
        }
      }
    }
    expect([...result.callers]).toEqual([...expected.keys()]);
    for (const file of after.keys())
      expect(result.sourcesFor(file)).toEqual([...(expected.get(file) ?? [file])].sort());
  }
});

it('keeps paths in their own revisions and ignores cycles back to a single change', () => {
  const graph = (edges: [string, string][]) => ({
    dependencies: new Map(edges.map(([from, to]) => [from, new Set([to])])),
    incomplete: new Set<string>(),
  });
  const data = callerGraph(
    graph([
      ['a', 'b'],
      ['b', 'a'],
    ]),
    graph([['c', 'b']]),
    new Set(['a']),
    new Map([
      ['a', ''],
      ['b', ''],
      ['c', ''],
    ])
  );
  expect([...data.callers]).toEqual(['b']);
  expect(data.sourcesFor('b')).toEqual(['a']);
});
