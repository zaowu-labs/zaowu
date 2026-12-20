import { groupedSheet } from '../evaluation/worksheet-headers.mjs';
import { ok as assert } from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  createAlignedPdfFixture,
  createRuledPdfFixture,
  formulaWorkbook,
} from '../evaluation/formats.mjs';
import { mergedWorkbook } from '../evaluation/merged-cells.mjs';
import { readLines } from '../contracts/semantics.mjs';
export function verifyData(zw, appDir, root) {
  writeFileSync(path.join(appDir, 'types.json'), '[{"id":1,"ms":0},{"id":"1","ms":null}]', {
    flag: 'wx',
  });
  writeFileSync(path.join(appDir, 'types.ndjson'), '{"id":"1","ms":""}\n{"id":1,"ms":"0"}\n', {
    flag: 'wx',
  });
  const typed = ['data', 'compare', 'types.json', 'types.ndjson', '--key', 'id', '--json-types'];
  const changesByType = JSON.parse(zw([...typed, '--json']));
  const typedStream = readLines(zw([...typed, '--jsonl']));
  assert(
    changesByType.jsonTypes &&
      changesByType.counts.changedCells === 2 &&
      typedStream[1].cells[0].beforeType === 'number' &&
      typedStream[2].cells[0].beforeType === 'null' &&
      typedStream[2].cells[0].afterType === 'string',
    'Installed comparison lost JSON types.'
  );

  writeFileSync(path.join(appDir, 'columns.csv'), 'id,ms,ms,ms_2\na,1,900,12\nb,2,800,14\n', {
    flag: 'wx',
  });
  const reservedMetric = JSON.parse(
    zw(['data', 'analyze', 'columns.csv', '--metric', 'ms_2', '--json'])
  );
  assert(
    reservedMetric.numericColumns[0].average === 13 &&
      reservedMetric.headerAdjustments[0].name === 'ms_3',
    'An assigned name must never replace a literal metric.'
  );
  writeFileSync(path.join(appDir, 'headings.xlsx'), groupedSheet(), { flag: 'wx' });
  const stats = JSON.parse(
    zw([
      'data',
      'analyze',
      'headings.xlsx',
      '--header-rows',
      '2',
      '--metric',
      'phase / end',
      '--where',
      'team=A',
      '--fill-merged',
      'team',
      '--trace',
      '--json',
    ])
  );
  assert(
    stats.headerRows === 2 &&
      stats.numericColumns[0].average === 20 &&
      stats.filter.examples[1].location.row === 8,
    'Keep grouped labels and physical worksheet rows after installation.'
  );
  writeFileSync(path.join(appDir, 'offset.xlsx'), mergedWorkbook(), { flag: 'wx' });
  const grouped = JSON.parse(
    zw([
      'data',
      'analyze',
      'offset.xlsx',
      '--metric',
      'score',
      '--group-by',
      'team',
      '--fill-merged',
      'team',
      '--json',
    ])
  );
  assert(
    grouped.mergedCells?.filledRecords === 1 &&
      grouped.mergedCells.first.column === 27 &&
      grouped.grouping.groups[0].average === 20 &&
      grouped.quality.recordCount === 3,
    'Installed CLI must repeat only selected worksheet labels and keep empty rows out.'
  );
  const weighted = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples/data/bench-batches.csv'),
      '--metric',
      'score',
      '--weight',
      'samples',
      '--trend',
      'day',
      '--group-by',
      'bench',
      '--json',
    ])
  );
  assert(
    weighted.weighted.weightSum === 12 &&
      weighted.trend.direction === 'down' &&
      weighted.trend.rowDirection === 'up' &&
      weighted.trend.byGroup.effects.withinGroups === 10,
    'Installed analysis must recover weighted means and explain a reversal.'
  );
  const selected = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples/data/status.csv'),
      '--where',
      'phase=active',
      '--metric',
      'ms',
      '--trace',
      '--json',
    ])
  );
  assert(
    selected.filter.matchedRecords === 4 &&
      selected.numericColumns[0].average === 12 &&
      selected.trace.items[0].location.start === 5,
    'Installed filtered analysis must preserve record locations.'
  );
  const filteredTable = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples/docs/trials.html'),
      '--table',
      '1',
      '--header-rows',
      '2',
      '--metric',
      'phase / end',
      '--where',
      'series=A',
      '--fill-merged',
      'series',
      '--json',
    ])
  );
  assert(
    filteredTable.filter.matchedRecords === 2 && filteredTable.numericColumns[0].average === 12,
    'Installed analysis must include both records with a shared label.'
  );
  writeFileSync(path.join(appDir, 'prior.csv'), 'sample_id,ms\nA,12\n');
  writeFileSync(path.join(appDir, 'revised.ndjson'), '{"duration":12,"run_id":"A"}\n');
  const migration = JSON.parse(
    zw([
      'data',
      'compare',
      'prior.csv',
      'revised.ndjson',
      '--key',
      'sample_id',
      '--map-column',
      'sample_id=run_id',
      '--map-column',
      'ms=duration',
      '--strict',
      '--json',
    ])
  );
  assert(
    migration.strictPassed &&
      migration.columns.mapped.length === 2 &&
      migration.counts.unchanged === 1,
    'Installed data comparison must align renamed fields explicitly.'
  );

  writeFileSync(
    path.join(appDir, 'orders.json'),
    '[{"id":9007199254740993,"quantity":"1,000"},{"id":9007199254740992,"quantity":"2,000"}]'
  );
  const sample = JSON.parse(zw(['data', 'sample', 'orders.json', '--json']));
  const analysis = JSON.parse(zw(['data', 'analyze', 'orders.json', '--json']));
  assert(
    sample.rows[0].id === '9007199254740993',
    'Installed data sample must retain the exact order ID.'
  );
  assert(
    analysis.precisionExcludedByColumn.id === 1 &&
      analysis.numericColumns.find((c) => c.column === 'quantity')?.average === 1500,
    'Installed analysis must report precision exclusions and aggregate grouped quantities.'
  );

  const observations = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples/data/calibration.jsonl'),
      '--metric',
      'elapsed',
      '--trace',
      '--json',
    ])
  );
  assert(
    observations.trace.items[0].location.start === 4,
    'Installed CLI must locate JSON Lines records.'
  );

  writeFileSync(path.join(appDir, 'old.xlsx'), formulaWorkbook('2+1'));
  writeFileSync(path.join(appDir, 'new.xlsx'), formulaWorkbook('2-1'));
  const formula = zw(['data', 'compare', 'old.xlsx', 'new.xlsx', '--key', 'id', '--formulas']);
  assert(
    formula.includes('AB6') && formula.includes('=2+1') && formula.includes('=2-1'),
    'Installed formula comparison must locate both expressions.'
  );

  const lines = (args) => readLines(zw([...args, '--jsonl']));
  const projected = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples/docs/trials.html'),
      '--table',
      '1',
      '--header-rows',
      '2',
      '--metric',
      'phase / end',
      '--trace',
      '--json',
    ])
  );
  assert(
    projected.quality.recordCount === 4 && projected.trace.items[0].location.row === 6,
    'Installed CLI must locate data below a merged header.'
  );
  const keyed = lines([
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
  ]);
  assert(
    keyed[0].key.join('/') === 'series/day' &&
      keyed[1].key.join('/') === 'A/2024-02-29' &&
      keyed.at(-1).counts.changed === 1 &&
      keyed.at(-1).counts.removed === 1 &&
      keyed.at(-1).counts.added === 1,
    'Installed CLI must compare by the whole identity after projecting a document label.'
  );

  const changes = lines(['data', 'compare', 'old.xlsx', 'new.xlsx', '--key', 'id', '--formulas']);

  assert(
    changes.length === 3 &&
      changes[0].layout.baseline.firstColumn === 27 &&
      changes[1].cells[0].after === '=2-1' &&
      changes[1].cells[0].afterFormula &&
      changes[2].counts.changedCells === 1,
    'Installed comparison must stream complete formulas, positions and totals.'
  );
  const freight = JSON.parse(
    zw([
      'data',
      'analyze',
      path.join(root, 'examples', 'data', 'deliveries.csv'),
      '--metric',
      'freight',
      '--trend',
      'day',
      '--group-by',
      'region',
      '--correlate',
      'units',
      '--json',
    ])
  );
  assert(
    freight.distributions[0]?.outlierRecords[0] === 7 &&
      freight.trend.points[3]?.average === 496.5 &&
      freight.grouping.groups.length === 2 &&
      freight.correlation.pairs === 10,
    'Installed analysis must reproduce the delivery example.'
  );
  const csv = zw([
    'doc',
    'tables',
    path.join(root, 'examples', 'docs', 'measurements.html'),
    '--raw',
    '--fill-merged',
    'series',
  ]);
  const traced = JSON.parse(
    zw(
      [
        'data',
        'analyze',
        '--stdin',
        '--trace',
        '--metric',
        'value',
        '--group-by',
        'series',
        '--json',
      ],
      csv
    )
  );
  assert(
    traced.grouping.groups[0].average === 12 &&
      traced.grouping.groups[0].count === 2 &&
      traced.trace.items[0].location.start === 6,
    'Installed commands must preserve group labels, quoted newlines and source lines across a pipe.'
  );
  writeFileSync(path.join(appDir, 'grid.pdf'), createRuledPdfFixture());
  const direct = JSON.parse(
    zw(['data', 'analyze', 'grid.pdf', '--table', '1', '--metric', 'value', '--trace', '--json'])
  );
  assert(
    direct.trace.items[0]?.location.page === 2 && direct.documentTable.format === 'pdf',
    'Installed CLI should analyze ruled PDF tables.'
  );
  writeFileSync(path.join(appDir, 'paged.pdf'), createRuledPdfFixture(['value', 'value']));
  const paged = JSON.parse(
    zw(['data', 'analyze', 'paged.pdf', '--table', '1-2', '--metric', 'value', '--trace', '--json'])
  );
  assert(
    paged.quality.recordCount === 6 &&
      paged.trace.items.some(
        (i) =>
          i.record === 6 && i.location.page === 3 && i.location.table === 2 && i.location.row === 4
      ),
    'Installed CLI must retain page coordinates after removing repeated headers.'
  );
  writeFileSync(path.join(appDir, 'readings.pdf'), createAlignedPdfFixture());
  const aligned = JSON.parse(
    zw([
      'data',
      'analyze',
      'readings.pdf',
      '--table',
      '1',
      '--borderless',
      '--metric',
      'score',
      '--sequence',
      '--trend',
      'day',
      '--group-by',
      'bench',
      '--trace',
      '--json',
    ])
  );
  assert(
    aligned.documentTable?.inferred &&
      aligned.trend.byGroup.reversal &&
      aligned.trend.byGroup.effects.withinGroups === 10 &&
      aligned.trend.change.difference === -110 / 3 &&
      aligned.sequence.reason === 'gaps',
    'Installed CLI should distinguish a reversal and preserve gaps in an inferred PDF table.'
  );

  const compared = JSON.parse(
    zw([
      'data',
      'compare',
      path.join(root, 'examples/data/readings-before.csv'),
      path.join(root, 'examples/docs/readings-after.md'),
      '--key',
      'id',
      '--against-table',
      '1',
      '--json',
    ])
  );
  assert(
    compared.counts.changed === 1 && compared.examples.changed[0].after.location.line === 6,
    'Installed CLI should compare two selected inputs by identifier.'
  );

  writeFileSync(path.join(appDir, 'zw.yml'), 'defaults:\n  output: json\n', { flag: 'wx' });
  assert(
    JSON.parse(zw(['data', 'sample', 'orders.json'])).columns[0] === 'id',
    'Installed samples must honor project JSON preferences.'
  );
  assert(
    zw(['data', 'sample', 'orders.json', '--human']).includes(' | '),
    'The human override must show a readable table.'
  );
}
