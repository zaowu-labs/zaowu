import { groupedSheet } from '../evaluation/worksheet-headers.mjs';
import { mergedWorkbook } from '../evaluation/merged-cells.mjs';
import { ok as assert } from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import {
  createAlignedPdfFixture,
  createRuledPdfFixture,
  formulaWorkbook,
} from '../evaluation/formats.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyTables({
  root,
  fixture,
  validators,
  assertValid,
  runCliJson,
  runLines,
}) {
  const packageFixture = await fixture('tables');
  const sources = ['initial.json', 'revised.jsonl'].map((f) => path.join(packageFixture, f));
  await writeFile(sources[0], '[{"id":1,"code":1},{"id":"2","code":null},{"id":3}]');
  await writeFile(sources[1], '{"run":1,"code":"1"}\n{"run":2}\n{"run":3,"code":""}\n');
  const typedArgs = [
    'data',
    'compare',
    ...sources,
    '--key',
    'id',
    '--map-column',
    'id=run',
    '--json-types',
  ];
  const typed = runCliJson(typedArgs);
  assertValid('dataCompare', typed);
  const typedRows = runLines('dataCompareLines', typedArgs);
  const [head, change, removed, missing, added] = typedRows;
  assert(
    typed.jsonTypes &&
      head.jsonTypes &&
      typed.counts.changedCells === 2 &&
      change.cells[0].beforeType === 'number' &&
      change.cells[0].afterType === 'string'
  );
  assert(
    removed.keyTypes[0] === 'string' &&
      added.keyTypes[0] === 'number' &&
      added.valueTypes[1] === 'missing' &&
      missing.cells[0].beforeType === 'missing'
  );
  assert(
    !validators.dataCompare({ ...typed, jsonTypes: undefined }) &&
      !validators.dataCompare({ ...typed, formulas: true })
  );
  for (const invalid of [
    { ...head, formulas: true },
    { ...head, baseline: { ...head.baseline, format: 'csv' } },
    { ...removed, valueTypes: undefined },
    { ...added, keyTypes: ['null'] },
    { ...missing, cells: [{ ...missing.cells[0], afterType: undefined }] },
    { ...change, cells: [{ ...change.cells[0], beforeType: 'numeric' }] },
    { ...change, keyTypes: undefined },
  ])
    assert(!validators.dataCompareLines(invalid), 'Invalid JSON type evidence.');

  const pair = ['old-note', 'new-note'].map((name) => path.join(packageFixture, name + '.csv'));
  await writeFile(pair[0], 'id,note\n1,' + '文'.repeat(200));
  await writeFile(pair[1], 'id,note\n1,' + '文'.repeat(200) + '!');
  const argsLong = ['data', 'compare', ...pair, '--key', 'id'];
  const reportLong = runCliJson(argsLong);
  assertValid('dataCompare', reportLong);
  const cellLong = reportLong.examples.changed[0].cells[0];
  assert(
    cellLong.truncated &&
      cellLong.difference.before.count === 0 &&
      cellLong.difference.after.text === '!'
  );
  assert(!runLines('dataCompareLines', argsLong)[1].cells[0].difference);
  delete cellLong.truncated;
  assert(!validators.dataCompare(reportLong), 'Only truncated previews carry a difference span.');

  const headers = path.join(packageFixture, 'headers.csv');
  await writeFile(headers, 'x,x,x_2,,column_4\n1,99,7,5,ok\n');
  for (const action of ['inspect', 'schema', 'sample', 'analyze', 'clean']) {
    const report = runCliJson(['data', action, headers]);
    const key = 'data' + action[0].toUpperCase() + action.slice(1);
    assertValid(key, report);
    const [duplicate, blank] = report.headerAdjustments;
    assert(duplicate.name === 'x_3' && duplicate.column === 2 && duplicate.keptColumn === 1);
    assert(blank.reason === 'blank' && blank.name === 'column_4_2' && blank.column === 4);
    assert(!validators[key]({ ...report, headerAdjustments: [{ ...duplicate, keptColumn: 0 }] }));
    assert(!validators[key]({ ...report, headerAdjustments: [{ ...blank, reason: 'duplicate' }] }));
    assert(!validators[key]({ ...report, headerAdjustments: [{ ...blank, keptColumn: 2 }] }));
  }
  const grouped = path.join(packageFixture, 'grouped.xlsx');
  await writeFile(grouped, groupedSheet());
  const hint = runCliJson(['data', 'inspect', grouped]);
  assertValid('dataInspect', hint);
  assert(hint.mergedHeader === 'AA4:AA5');
  for (const action of ['inspect', 'sample', 'schema', 'analyze', 'clean']) {
    const result = runCliJson(['data', action, grouped, '--header-rows', '2']);
    assertValid('data' + action[0].toUpperCase() + action.slice(1), result);
    assert(result.headerRows === 2 && !result.mergedHeader);
    if (action === 'inspect')
      assert(
        result.headerGrid.length === 2 && result.headerGrid[1][3] === 'end' && result.rowCount === 3
      );
    if (action === 'clean')
      assert(result.content.startsWith('team,run,phase / start,phase / end\n'));
  }
  const exception = path.join(packageFixture, 'pending.xlsx');
  await writeFile(exception, groupedSheet('pending'));
  const traced = runCliJson([
    'data',
    'analyze',
    exception,
    '--header-rows',
    '2',
    '--metric',
    'phase / end',
    '--trace',
  ]);
  assertValid('dataAnalyze', traced);
  const item = traced.trace.items[0];
  assert(
    item.reason === 'invalidNumber' &&
      item.record === 2 &&
      item.location.row === 8 &&
      item.location.column === 30
  );
  const groupedCompare = [
    'data',
    'compare',
    grouped,
    grouped,
    '--header-rows',
    '2',
    '--against-header-rows',
    '2',
    '--key',
    'team',
    '--key',
    'run',
    '--fill-merged',
    'team',
  ];
  const repeated = runCliJson(groupedCompare);
  assertValid('dataCompare', repeated);
  assert(
    repeated.identical &&
      repeated.baseline.headerRows === 2 &&
      runLines('dataCompareLines', groupedCompare)[0].revision.headerRows === 2
  );
  const oldFile = path.join(packageFixture, 'old.xlsx'),
    newFile = path.join(packageFixture, 'new.xlsx');
  await writeFile(oldFile, formulaWorkbook('2+1'));
  await writeFile(newFile, formulaWorkbook('2-1', 1));
  const sparse = path.join(packageFixture, 'offset.xlsx');
  await writeFile(sparse, mergedWorkbook());
  const selection = ['data', 'analyze', sparse, '--metric', 'score', '--group-by', 'team'];
  const original = runCliJson(selection);
  const expanded = runCliJson([...selection, '--fill-merged', 'team']);
  assertValid('dataAnalyze', original);
  assertValid('dataAnalyze', expanded);
  assert(
    original.mergedCells.unfilledGroup === 'team' &&
      expanded.mergedCells.filledRecords === 1 &&
      expanded.mergedCells.first.column === 27 &&
      expanded.grouping.groups[0].average === 20,
    'Keep merge counts and physical columns in the analysis.'
  );
  const match = [
    'data',
    'compare',
    sparse,
    sparse,
    '--key',
    'team',
    '--key',
    'run',
    '--fill-merged',
    'team',
  ];
  const projectedKey = runCliJson(match);
  assertValid('dataCompare', projectedKey);
  assert(
    projectedKey.identical &&
      runLines('dataCompareLines', match)[0].revision.mergedCells.filledRecords === 1,
    'Keep the projected key in comparison metadata.'
  );
  const trials = path.join(root, 'examples/docs/trials.html');
  const levels = runCliJson(['doc', 'tables', trials, '--header-rows', '2']);
  assertValid('docTables', levels);
  assert(
    levels.tables[0].headerGrid.length === 2 && levels.tables[0].rows.length === 4,
    'Keep original header cells and count body records separately.'
  );
  const stats = runCliJson([
    'data',
    'analyze',
    trials,
    '--table',
    '1',
    '--header-rows',
    '2',
    '--metric',
    'phase / end',
    '--trace',
  ]);
  assertValid('dataAnalyze', stats);
  assert(
    stats.documentTable.headerRows === 2 && stats.trace.items[0].location.row === 6,
    'Preserve source rows across header projection.'
  );
  const repeat = [
    'data',
    'compare',
    trials,
    trials,
    '--table',
    '1',
    '--header-rows',
    '2',
    '--against-table',
    '1',
    '--against-header-rows',
    '2',
    '--key',
    'series',
    '--key',
    'run',
    '--fill-merged',
    'series',
  ];
  const check = runCliJson(repeat);
  assertValid('dataCompare', check);
  assert(
    check.identical &&
      runLines('dataCompareLines', repeat)[0].baseline.documentTable.headerRows === 2,
    'Use the same header semantics in both modes.'
  );
  const compositeArgs = [
    'data',
    'compare',
    path.join(root, 'examples/data/measurements-before.csv'),
    path.join(root, 'examples/docs/measurements.html'),
    '--against-table',
    '1',
    '--key=series',
    '--key',
    'day',
    '--fill-merged',
    'series',
  ];
  const compound = runCliJson(compositeArgs);
  assertValid('dataCompare', compound);
  const events = runLines('dataCompareLines', compositeArgs);
  assert(
    compound.key.join('/') === 'series/day' &&
      compound.examples.changed[0].key.join('/') === 'A/2024-02-29' &&
      events[1].before.location.end === 4 &&
      events[1].after.location.row === 3 &&
      events[0].revision.documentTable.filledColumn === 'series' &&
      events.at(-1).counts.changedCells === 1,
    'Compound identities must survive document projection and streaming.'
  );
  assert(
    !validators.dataCompare({ ...compound, key: ['day', 'day'] }) &&
      !validators.dataCompareLines({ ...events[1], key: ['one'] }) &&
      !validators.dataCompareLines({ ...events[1], key: ['A', ''] }),
    'Composite keys require distinct names and at least two nonempty parts.'
  );
  const calculation = runCliJson([
    'data',
    'compare',
    oldFile,
    newFile,
    '--formulas',
    '--key',
    'id',
  ]);
  assertValid('dataCompare', calculation);
  const cells = runLines('dataCompareLines', [
    'data',
    'compare',
    oldFile,
    newFile,
    '--formulas',
    '--key',
    'id',
  ]);
  assert(
    cells[0].layout.baseline.firstColumn === 27 &&
      cells[1].cells[0].beforeFormula &&
      cells[1].cells[0].afterFormula &&
      cells[1].cells[0].afterColumn === 28,
    'Missing formula coordinates.'
  );
  assert(
    !validators.dataCompareLines({ ...cells[1], cells: [] }),
    'A changed record must include changed cells.'
  );
  const changes = runLines('dataCompareLines', [
    'data',
    'compare',
    path.join(root, 'examples/data/readings-before.csv'),
    path.join(root, 'examples/docs/readings-after.md'),
    '--against-table',
    '1',
    '--key',
    'id',
  ]);
  assert(
    changes.map((r) => r.type).join(',') === 'start,changed,removed,added,summary',
    'Unexpected comparison sequence.'
  );
  assert(
    calculation.baseline.cellEvidence.uncached === 1 &&
      calculation.examples.changed[0].cells[0].beforeFormula,
    'Formula evidence is required.'
  );
  for (const name of ['inspect', 'schema', 'analyze', 'sample', 'clean']) {
    const report = runCliJson(['data', name, name === 'clean' ? newFile : oldFile]);
    assertValid('data' + name[0].toUpperCase() + name.slice(1), report);
    assert(
      report.cellEvidence.examples[0].address === 'AB6',
      'Use physical cell addresses in every worksheet command.'
    );
  }

  const comparison = runCliJson([
    'data',
    'compare',
    path.join(root, 'examples/data/readings-before.csv'),
    path.join(root, 'examples/docs/readings-after.md'),
    '--against-table',
    '1',
    '--key',
    'id',
  ]);
  assertValid('dataCompare', comparison);
  assert(
    comparison.counts.changedCells === 1 &&
      comparison.examples.changed[0].after.location.line === 6,
    'Compare CLI locates changed readings in the revision.'
  );

  const alignedRoot = await fixture('layout');
  const file = path.join(alignedRoot, 'readings.pdf');
  await writeFile(file, createAlignedPdfFixture());
  const preview = runCliJson(['doc', 'tables', file, '--borderless']);
  assertValid('docTables', preview);
  assert(
    preview.tables[0]?.inferred && preview.tables[0].page === 2,
    'Identify an alignment-based table on page two.'
  );
  const data = runCliJson([
    'data',
    'analyze',
    file,
    '--borderless',
    '--table',
    '1',
    '--metric',
    'score',
    '--trend',
    'day',
    '--group-by',
    'bench',
    '--sequence',
    '--trace',
  ]);
  assertValid('dataAnalyze', data);
  assert(
    data.documentTable?.inferred &&
      data.trend.byGroup?.reversal &&
      data.trend.byGroup.effects.withinGroups === 10 &&
      data.trend.byGroup.effects.mix === -140 / 3 &&
      data.trend.change.difference === -110 / 3 &&
      data.sequence.reason === 'gaps' &&
      data.trace.items.some(
        (item) => item.location.page === 2 && item.location.row === 14 && item.location.column === 3
      ),
    'Verify grouped trends and original coordinates from the aligned PDF.'
  );
  const noBase = path.join(alignedRoot, 'zero.csv');
  await writeFile(noBase, 'day,v\n2024-02-27,0\n2024-03-01,3');
  const zero = runCliJson(['data', 'analyze', noBase, '--metric', 'v', '--trend', 'day']);
  assertValid('dataAnalyze', zero);
  assert(
    zero.trend.change.percentUnavailable === 'zeroBaseline' && zero.trend.change.missingDays === 2,
    'Explain a missing percentage and leap day.'
  );
  delete zero.trend.change.percentUnavailable;
  assert(!validators.dataAnalyze(zero), 'Do not allow an unexplained null percentage.');
  const paged = path.join(alignedRoot, 'pages.pdf');
  await writeFile(paged, createRuledPdfFixture(['value', 'value']));
  assertValid('docTables', runCliJson(['doc', 'tables', paged, '--table', '1-2']));
  assertValid(
    'dataAnalyze',
    runCliJson(['data', 'analyze', paged, '--table', '1-2', '--metric', 'value', '--trace'])
  );
}
