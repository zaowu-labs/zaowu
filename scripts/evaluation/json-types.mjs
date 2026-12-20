// Simulate a producer replacing typed fields with text. A consumer of a
// JSON contract distinguishes all of these even when a CSV export cannot.
export function jsonTypes({ put, check }) {
  const a = 'readings.json',
    b = 'readings.ndjson';
  const old = [
    { id: 1, value: 0, active: false, unit: null, extra: { x: 1 }, labels: ['ok'], code: ' x ' },
    { id: 2, note: '' },
  ];
  put(a, JSON.stringify(old));
  put(
    b,
    '{"run":2,"note":null}\n\n' +
      JSON.stringify({
        run: 1,
        value: '0',
        active: 'false',
        unit: '',
        extra: '{"x":1}',
        labels: '["ok"]',
        code: 'x',
        note: '',
      }) +
      '\n'
  );
  const flags = ['data', 'compare', a, b, '--map-column', 'id=run', '--key', 'id', '--strict'];
  const typed = [...flags, '--json-types'];
  check(
    'data',
    'preserve the parsed text comparison of two differently typed exports',
    flags,
    [true, 2, undefined],
    (r) => [r.identical, r.counts.unchanged, r.jsonTypes]
  );
  check(
    'data',
    'detect JSON type and presence changes hidden by text comparison',
    typed,
    [false, true, 8, 2, 3, 2, ['number'], ['number', 'boolean', 'null', 'object', 'array']],
    (r) => [
      r.strictPassed,
      r.jsonTypes,
      r.counts.changedCells,
      r.counts.changed,
      r.examples.changed[0].after.location.start,
      r.examples.changed[0].omittedCells,
      r.examples.changed[0].keyTypes,
      r.examples.changed[0].cells.map((c) => c.beforeType),
    ],
    { exit: 1 }
  );
  check(
    'data',
    'retain every changed type and value in JSON Lines',
    [...typed, '--jsonl'],
    [true, ['missing', 'string', '', ''], ['string', 'null', '', 'null'], 8, false],
    (rows) => [
      rows[0].jsonTypes,
      ...rows.slice(1, -1).map((r) => {
        const c = r.cells.at(-1);
        return [c.beforeType, c.afterType, c.before, c.after];
      }),
      rows.at(-1).counts.changedCells,
      rows.at(-1).strictPassed,
    ],
    { exit: 1 }
  );
  put(
    b,
    old
      .slice()
      .reverse()
      .map(({ id, ...row }) => JSON.stringify({ ...row, run: id }))
      .join('\n')
  );
  check(
    'data',
    'accept restored types with reordered rows and a mapped identifier',
    typed,
    [true, true, 2],
    (r) => [r.strictPassed, r.jsonTypes, r.counts.unchanged]
  );
  put(b, '{"run":1}\n{"run":2,"item":{"key":1,"\\u006bey":2}}\n');
  check(
    'data',
    'reject ambiguous nested names on the final line before streaming',
    [...typed, '--jsonl'],
    'DATA_READ_FAILED',
    (rows) => rows.length === 1 && rows[0].error.code,
    { exit: 1, error: true }
  );
}
