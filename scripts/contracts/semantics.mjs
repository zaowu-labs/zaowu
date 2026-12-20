import { checkRowTypes } from './json-types.mjs';
import { checkDeclarations } from './review-locations.mjs';
import { checkDocumentComparison } from './doc-comparison.mjs';
import { ok as assert, strictEqual as equal, deepStrictEqual as same } from 'node:assert/strict';

// A successful process and valid individual records cannot prove completeness.
function checkSearch(start, body, summary) {
  let matches = 0,
    lastMatch = 0,
    context = 0,
    lastContext = 0;
  const spans = new Set(),
    locations = new Set();
  for (const row of body) {
    if (row.type === 'context') {
      assert(
        start.radius && row.line > lastContext,
        'Context must be requested, unique and ordered.'
      );
      lastContext = row.line;
      context++;
      locations.add(row.line);
      continue;
    }
    equal(row.type, 'match');
    assert(row.line >= lastMatch, 'Search results must be in source order.');
    if (row.endLine !== undefined)
      assert(start.joinLines && row.endLine > row.line, 'Invalid wrapped match.');
    const id = row.line + '-' + (row.endLine ?? row.line);
    assert(!spans.has(id), 'Duplicate search result.');
    spans.add(id);
    lastMatch = row.line;
    matches++;
  }
  equal(summary.matches, matches, 'Match count differs from the stream.');
  equal(summary.context, context, 'Context count differs from the stream.');
  if (start.radius) {
    for (const row of body) {
      if (row.type !== 'match') continue;
      const end = row.endLine ?? row.line;
      assert(end - row.line < context, 'Missing search context.');
      for (let n = row.line; n <= end; n++) assert(locations.has(n), 'Missing search context.');
    }
    if (!matches) equal(context, 0);
  }
}

function checkComparison(start, body, summary, strict, exit) {
  const { baseline, revision, columns, layout } = start;
  const keys = new Set(),
    after = new Set();
  let added = 0,
    removed = 0,
    changed = 0,
    changedCells = 0,
    lastSource = 0,
    lastAdded = 0;
  for (const row of body) {
    const key = checkRowTypes(start, row);
    assert(!keys.has(key), 'Duplicate comparison key.');
    keys.add(key);
    if (row.type !== 'added') {
      const record = row.type === 'removed' ? row.record : row.before.record;
      assert(
        !added && record > lastSource && record <= baseline.records,
        'Invalid baseline record order.'
      );
      lastSource = record;
    }
    if (row.type !== 'removed') {
      const record = row.type === 'added' ? row.record : row.after.record;
      assert(record <= revision.records && !after.has(record), 'Invalid revision record.');
      after.add(record);
    }
    if (row.type === 'added') {
      assert(row.record > lastAdded, 'Invalid added record order.');
      lastAdded = row.record;
      equal(row.values.length, layout.revision.headers.length);
      added++;
    } else if (row.type === 'removed') {
      equal(row.values.length, layout.baseline.headers.length);
      removed++;
    } else {
      equal(row.type, 'changed');
      const cells = new Set();
      for (const cell of row.cells) {
        assert(!cells.has(cell.column), 'Duplicate changed cell.');
        cells.add(cell.column);
        equal(
          layout.baseline.headers[cell.beforeColumn - layout.baseline.firstColumn],
          cell.column
        );
        const mapped = columns.mapped?.find((pair) => pair.before === cell.column);
        equal(
          layout.revision.headers[cell.afterColumn - layout.revision.firstColumn],
          mapped?.after ?? cell.column
        );
        assert(
          cell.before !== cell.after ||
            (start.jsonTypes && cell.beforeType !== cell.afterType) ||
            (start.formulas && cell.beforeFormula !== cell.afterFormula),
          'Unchanged cell in comparison.'
        );
      }
      changed++;
      changedCells += row.cells.length;
    }
  }
  const unchanged = baseline.records - changed - removed;
  equal(unchanged, revision.records - changed - added, 'Input sizes do not reconcile.');
  same(
    summary.counts,
    { added, removed, changed, changedCells, unchanged },
    'Comparison totals differ from the stream.'
  );
  const identical = !(
    added ||
    removed ||
    changed ||
    columns.added.length ||
    columns.removed.length
  );
  equal(summary.identical, identical, 'Equality must include schema changes.');
  equal(summary.strictPassed, strict ? identical : undefined, 'Incorrect strict result.');
  equal(exit, strict && !identical ? 1 : 0, 'Incorrect comparison exit.');
}

/** @param {string} raw
 * @param {{strict?:boolean,exit?:number,validate?:(row:any)=>void}} [options] */
export function readLines(raw, { strict = false, exit = 0, validate } = {}) {
  assert(raw.endsWith('\n'), 'JSON Lines requires LF-terminated records.');
  const rows = raw
    .slice(0, -1)
    .split('\n')
    .map((line) => JSON.parse(line));
  if (validate) for (const row of rows) validate(row);
  checkLines(rows, strict, exit);
  return rows;
}

export function checkLines(rows, strict = false, exit = 0) {
  const start = rows[0],
    summary = rows.at(-1);
  equal(start?.type, 'start');
  equal(summary?.type, 'summary');
  equal(summary.status, 'ok');
  const body = rows.slice(1, -1);
  assert(
    !body.some((row) => row.type === 'start' || row.type === 'summary'),
    'Unexpected stream boundary.'
  );
  if (start.command === 'doc search') {
    equal(exit, 0);
    checkSearch(start, body, summary);
  } else if (start.command === 'doc compare') {
    checkDocumentComparison(start, body, summary, strict, exit);
  } else {
    equal(start.command, 'data compare');
    checkComparison(start, body, summary, strict, exit);
  }
}

function checkMemberPaths(item) {
  if (item.memberPath === undefined) {
    assert(
      item.kind !== 'lost-member' &&
        item.additionalMemberPaths === undefined &&
        item.memberDeclarations === undefined &&
        item.memberPathsTruncated === undefined,
      'Missing primary field path.'
    );
    return;
  }
  assert(
    [
      'parameter-type',
      'return-type',
      'type-input',
      'type-output',
      'value-type',
      'lost-member',
    ].includes(item.kind),
    'Field path needs a structural type issue.'
  );
  const more = item.additionalMemberPaths;
  if (more !== undefined)
    assert(
      Array.isArray(more) && more.length >= 1 && more.length <= 4,
      'Invalid additional field count.'
    );
  if (item.memberPathsTruncated !== undefined)
    assert(
      item.memberPathsTruncated === true && more?.length === 4,
      'Only a full set of examples can be truncated.'
    );
  const seen = new Set();
  for (const path of [item.memberPath, ...(more ?? [])]) {
    assert(Array.isArray(path) && path.length >= 1 && path.length <= 8, 'Invalid path length.');
    assert(
      path.every(
        (name) =>
          typeof name === 'string' &&
          name.length <= 128 &&
          (name === '[]' || /^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(name))
      ),
      'Expected public identifiers.'
    );
    if (item.kind === 'lost-member') assert(path.at(-1) !== '[]', 'Missing removed property name.');
    const key = JSON.stringify(path);
    assert(!seen.has(key), 'Repeated member path.');
    seen.add(key);
  }
  if (item.memberDeclarations !== undefined) checkDeclarations(item, [...seen]);
}

export function checkStrictReview(report, exit) {
  const { impact, findings } = report;
  const python = impact?.python;
  if (python) {
    const dynamic = python.dynamicCallsChecked ?? 0;
    const flagged = python.issues.filter((i) => i.dynamicArguments).length;
    assert(flagged <= dynamic && dynamic <= python.checkedCalls, 'Invalid dynamic call count.');
    assert(
      python.issues.length + (python.omitted ?? 0) <= python.checkedCalls,
      'Invalid Python issue count.'
    );
    assert(
      python.issues.length - flagged <= python.checkedCalls - dynamic,
      'Invalid fixed call count.'
    );
    equal(
      python.skippedExamples?.length ?? 0,
      Math.min(python.skippedCalls, 10),
      'Missing skipped call examples.'
    );
  }
  const api = impact?.publicApi;
  const apiBreaks = api ? api.issues.length + api.omitted : 0;
  const apiGaps = api?.gaps ?? 0;
  if (api) {
    equal(api.entries.length, api.checkedEntries, 'Missing public entry coverage.');
    equal(
      api.entries.reduce((sum, e) => sum + e.checkedExports, 0),
      api.checkedExports,
      'Incorrect public export count.'
    );
    const counts = [api.checkedCallables, api.checkedTypes, api.checkedValues];
    assert(
      counts.every((n) => Number.isInteger(n) && n >= 0),
      'Invalid public type count.'
    );
    const comparisons = counts.reduce((sum, n) => sum + n, 0);
    const compared = new Set();
    for (const item of api.entries) {
      if (item.typeEnvironment) {
        assert(
          item.after && item.checkedExports > 0,
          'A type environment requires a retained entry.'
        );
        compared.add(item.entry);
      }
    }
    const capacity = api.entries.reduce(
      (sum, item) => sum + (item.typeEnvironment ? item.checkedExports : 0),
      0
    );
    assert(comparisons <= capacity, 'Invalid comparison count for entries with type environments.');
    equal(api.issues.length, Math.min(50, apiBreaks), 'Missing public API evidence.');
    equal(api.examples.length, Math.min(10, apiGaps), 'Missing coverage gap examples.');
    assert(api.checkedEntries || apiGaps, 'A missing public baseline requires a gap.');
    for (const item of api.issues) {
      equal(
        item.parameter !== undefined,
        item.kind === 'parameter-type' || item.kind === 'type-constraint',
        'Incorrect parameter evidence.'
      );
      if (item.parameter !== undefined)
        assert(
          Number.isInteger(item.parameter) && item.parameter > 0,
          'Invalid parameter position.'
        );
      if (
        item.kind.endsWith('-arity') ||
        [
          'parameter-type',
          'return-type',
          'signature-type',
          'type-constraint',
          'type-input',
          'type-output',
          'value-type',
          'lost-member',
        ].includes(item.kind)
      )
        assert(compared.has(item.entry), 'Missing environment for a type issue.');
      checkMemberPaths(item);
      equal(item.exportName !== undefined, item.kind !== 'removed-entry', 'Missing public name.');
      equal(
        item.argumentCount !== undefined,
        item.kind.endsWith('-arity'),
        'Missing argument count.'
      );
      equal(
        item.after !== undefined,
        !item.kind.startsWith('removed-'),
        'Incorrect revision location.'
      );
    }
  }
  const scopes = [impact, impact?.python].filter(Boolean);
  const warnings = findings.filter((item) => item.severity === 'warning').length;
  const callerErrors = scopes.reduce(
    (n, scope) => n + scope.issues.length + (scope.omitted ?? 0),
    0
  );
  const incompleteConsumers = scopes.reduce((n, scope) => n + (scope.incompleteConsumers ?? 0), 0);
  same(
    report.reviewChecks,
    { warnings, callerErrors, incompleteConsumers, ...(api ? { apiBreaks, apiGaps } : {}) },
    'Strict review totals differ from the evidence.'
  );
  const passed = !(warnings || callerErrors || incompleteConsumers || apiBreaks || apiGaps);
  equal(report.strictPassed, passed, 'Incorrect strict review decision.');
  equal(exit, passed ? 0 : 1, 'Incorrect review exit.');
}
