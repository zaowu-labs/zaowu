import { ok as assert } from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyData({
  root,
  fixture,
  assertValid,
  runCliJson,
  runCliErrorJson,
  runLines,
}) {
  const data = await importBuiltPackage('data');

  const batches = [
    'data',
    'analyze',
    path.join(root, 'examples/data/bench-batches.csv'),
    '--metric',
    'score',
    '--weight',
    'samples',
    '--group-by',
    'bench',
    '--trend',
    'day',
  ];
  const weighted = runCliJson(batches);
  assertValid('dataAnalyze', weighted);
  assert(
    weighted.trend.direction === 'down' &&
      weighted.trend.rowDirection === 'up' &&
      weighted.trend.byGroup.groups[0].first.weightSum === 5 &&
      weighted.weighted.count === 4,
    'The weighted direction must follow the contributing sample counts.'
  );
  runCliErrorJson([...batches, '--sequence'], 'OPTION_VALUE_INVALID');
  const weightedPipe = runCliJson(
    ['data', 'analyze', '--stdin', '--weight', 'w', '--metric', 'v', '--trace', '--group-by', 'k'],
    { input: 'v,w,k\n1,2,A\n2,0,B\n3,-1,C\n4,,D\n5,x,E\n6,1e400,F\n' }
  );
  assertValid('dataAnalyze', weightedPipe);
  assert(
    weightedPipe.trace.items.length === 5 && weightedPipe.grouping.exclusions.excludedWeight === 5,
    'Excluded weights must retain evidence without entering the groups.'
  );

  const status = path.join(root, 'examples/data/status.csv');
  const where = ['data', 'analyze', status, '--where', 'phase=active', '--metric', 'ms', '--trace'];
  const selected = runCliJson(where);
  assertValid('dataAnalyze', selected);
  assert(
    selected.filter.inputRecords === 7 &&
      selected.filter.matchedRecords === selected.quality.recordCount &&
      selected.filter.examples[1].location.start === 5 &&
      selected.numericColumns[0].average === 12,
    'Filtered rows should retain their source positions.'
  );
  runCliErrorJson([...where, '--where', 'run=5'], 'OPTION_VALUE_INVALID');

  const groups = [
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
    '--trace',
  ];
  runCliErrorJson(groups, 'OPTION_VALUE_INVALID');
  const projected = runCliJson([...groups, '--fill-merged', 'series']);
  assertValid('dataAnalyze', projected);
  assert(
    projected.documentTable.filledColumn === 'series' &&
      projected.filter.examples[1].location.row === 4,
    'Track the projected label and the original document row.'
  );

  const dataPath = path.join(root, 'examples', 'data', 'sales.csv');

  const packageFixture = await fixture('data');
  const dataInspection = await data.inspectData(dataPath);
  const dataAnalysis = await data.analyzeData(dataPath);
  const dataCleaning = await data.cleanData(dataPath, {
    outputPath: path.join(packageFixture, 'sales-clean.csv'),
  });
  const dataShape = await data.inferDataSchema(dataPath);
  const dataSample = await data.sampleData(dataPath, { rows: 2 });
  const dataSheets = await data.listSheets(dataPath);

  assertValid('dataInspect', dataInspection);
  assertValid('dataAnalyze', dataAnalysis);
  const seriesPath = path.join(packageFixture, 'metrics.csv');
  await writeFile(
    seriesPath,
    'day,amount,units,team\n2026-01-01,9,1,a\n2026-01-02,8,2,b\n2026-01-03,7,3,a\n'
  );
  assertValid(
    'dataAnalyze',
    runCliJson([
      'data',
      'analyze',
      seriesPath,
      '--metric',
      'amount',
      '--trend',
      'day',
      '--group-by',
      'team',
      '--correlate',
      'units',
    ])
  );

  assertValid('dataClean', dataCleaning);
  assertValid('dataSchema', dataShape);
  assertValid('dataSample', dataSample);
  assertValid('dataSheets', dataSheets);
  assert(dataCleaning.schemaVersion === 1, 'data clean result schemaVersion must be 1.');
  assert(dataCleaning.status === 'preview', 'data clean package output should preview.');

  const cliDataInspect = runCliJson(['data', 'inspect', dataPath]);
  const cliDataAnalyze = runCliJson(['data', 'analyze', dataPath]);
  const cliDataClean = runCliJson(['data', 'clean', dataPath]);
  const cliDataSchema = runCliJson(['data', 'schema', dataPath]);
  const cliDataSample = runCliJson(['data', 'sample', dataPath, '--rows', '2']);
  const cliDataSheets = runCliJson(['data', 'sheets', dataPath]);

  assertValid('dataInspect', cliDataInspect);
  assertValid('dataAnalyze', cliDataAnalyze);
  assertValid('dataClean', cliDataClean);
  assertValid('dataSchema', cliDataSchema);
  assertValid('dataSample', cliDataSample);
  assertValid('dataSheets', cliDataSheets);
  assert(cliDataClean.schemaVersion === 1, 'CLI data clean schemaVersion must be 1.');
  assert(
    cliDataClean.operationPlan?.confirmationRequired === false,
    'CLI data clean without an output path should not require confirmation.'
  );
  assert(
    cliDataClean.operationPlan?.subjects?.some((subject) =>
      /^content-sha256:[a-f0-9]{64}$/.test(subject)
    ),
    'CLI data clean operation plan should bind the cleaned content hash.'
  );

  const tableAnalysis = runCliJson([
    'data',
    'analyze',
    path.join(root, 'examples', 'docs', 'measurements.html'),
    '--table',
    '1',
    '--metric',
    'value',
    '--group-by',
    'series',
    '--fill-merged',
    'series',
    '--trace',
  ]);
  assertValid('dataAnalyze', tableAnalysis);
  const cell = tableAnalysis.trace.items[0]?.location;
  assert(
    tableAnalysis.documentTable?.format === 'html' &&
      cell?.kind === 'table' &&
      cell.row === 5 &&
      cell.column === 3,
    'Trace the invalid measurement to the source table.'
  );
  const pipeAnalysis = runCliJson(['data', 'analyze', '--stdin', '--metric', 'value', '--trace'], {
    input: 'id,value\na,12\nb,not_numeric\n',
  });
  assertValid('dataAnalyze', pipeAnalysis);
  const logSource = path.join(root, 'examples/data/calibration.jsonl');
  const logAnalysis = runCliJson(
    ['data', 'analyze', '--stdin', '--format', 'jsonl', '--metric', 'elapsed', '--trace'],
    { input: await readFile(logSource, 'utf8') }
  );
  assertValid('dataAnalyze', logAnalysis);
  assert(
    logAnalysis.inputFormat === 'jsonl' && logAnalysis.trace.items[0].location.start === 4,
    'JSON Lines must identify the input and physical position.'
  );
  const logArgs = ['data', 'compare', logSource, logSource, '--key', 'rig', '--key', 'run'];
  const typedArgs = [
    'data',
    'compare',
    logSource,
    path.join(root, 'examples/data/calibration-typed.jsonl'),
    '--key',
    'rig',
    '--key',
    'run',
    '--strict',
  ];
  const textLog = runCliJson(typedArgs);
  assertValid('dataCompare', textLog);
  const typedLog = runCliJson([...typedArgs, '--json-types'], { exit: 1 });
  assertValid('dataCompare', typedLog);
  const typeLines = runLines('dataCompareLines', [...typedArgs, '--json-types'], { exit: 1 });
  assert(
    textLog.strictPassed &&
      textLog.counts.unchanged === 4 &&
      typedLog.jsonTypes &&
      typedLog.strictPassed === false &&
      typedLog.counts.changedCells === 1 &&
      typedLog.counts.unchanged === 3 &&
      typedLog.examples.changed[0].after.location.start === 2 &&
      typeLines[1].cells[0].column === 'elapsed' &&
      typeLines[1].cells[0].beforeType === 'number' &&
      typeLines[1].cells[0].afterType === 'string',
    'The getting-started example must isolate one JSON type change on line two.'
  );
  const mappedArgs = [
    'data',
    'compare',
    logSource,
    path.join(root, 'examples/data/calibration-revised.csv'),
    '--key',
    'rig',
    '--key',
    'run',
    '--map-column',
    'rig=device',
    '--map-column',
    'elapsed=duration_s',
  ];
  const mappedLog = runCliJson(mappedArgs);
  assertValid('dataCompare', mappedLog);
  const mappedLines = runLines('dataCompareLines', mappedArgs);
  assert(
    mappedLog.columns.mapped.length === 2 &&
      mappedLines[0].columns.mapped[1].after === 'duration_s' &&
      mappedLog.counts.changedCells === 1 &&
      mappedLines[1].cells[0].column === 'elapsed',
    'Mapped headers and original changed cells must survive both output modes.'
  );
  runLines('dataCompareLines', [...mappedArgs, '--strict'], { exit: 1 });
  runLines('dataCompareLines', [...logArgs, '--strict']);
  const sameLog = runCliJson(logArgs);
  assertValid('dataCompare', sameLog);
  assert(
    sameLog.identical && runLines('dataCompareLines', logArgs)[0].baseline.format === 'jsonl',
    'JSON Lines input must survive protocol selection.'
  );
  assert(
    pipeAnalysis.trace.items[0]?.location.start === 3,
    'Trace should identify the original line.'
  );

  runCliErrorJson(
    ['data', 'sample', 'examples/data/sales.csv', '--rows', 'abc'],
    'OPTION_VALUE_INVALID'
  );
}
