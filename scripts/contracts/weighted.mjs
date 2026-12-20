import { ok as assert, strictEqual as equal } from 'node:assert/strict';

function checkCounts(report, rows, contributing) {
  equal(
    Object.values(report.exclusions).reduce((sum, n) => sum + n, 0),
    report.excluded,
    'Exclusion totals differ.'
  );
  equal(
    contributing + report.excluded,
    rows,
    'Contributing and excluded counts must cover the selected records.'
  );
  equal(
    report.excludedRecords.length,
    Math.min(report.excluded, 10),
    'Expected bounded exclusion examples.'
  );
}

function checkMean(point) {
  assert(point.weightSum === null || point.weightSum > 0, 'Missing or invalid weight total.');
  assert(
    Number.isFinite(point.average) && Number.isFinite(point.rowAverage),
    'Missing weighted or equal-row mean.'
  );
}

export function checkWeightedAnalysis(result) {
  const { weighted, quality, trend, grouping } = result;
  assert(weighted, 'A weight column requires a weighted summary.');
  checkMean(weighted);
  checkCounts(weighted, quality.recordCount, weighted.count);
  equal(weighted.metric, result.numericColumns[0].column, 'Unexpected metric.');
  const invalid =
    weighted.excluded - weighted.exclusions.missingMetric - weighted.exclusions.invalidMetric;
  equal(
    weighted.count + invalid,
    result.numericColumns[0].count,
    'Weight eligibility differs from the numeric population.'
  );
  for (const section of [grouping, trend]) {
    if (!section) continue;
    equal(section.weight, weighted.column, 'Missing or inconsistent weight column.');
    equal(section.metric, weighted.metric, 'Inconsistent metric.');
    equal(section.exclusions.excludedWeight, invalid, 'Inconsistent excluded weights.');
    for (const reason of ['missingMetric', 'invalidMetric'])
      equal(
        section.exclusions[reason],
        weighted.exclusions[reason],
        'Inconsistent excluded metrics.'
      );
    const points = section.groups ?? section.points;
    let count = 0;
    for (const point of points) {
      checkMean(point);
      count += point.count;
    }
    checkCounts(section, quality.recordCount, count);
  }
  if (!trend) return;
  assert(
    trend.rowDirection && (trend.rowDirection === 'insufficient') === trend.points.length < 2,
    'Missing or inconsistent equal-row direction.'
  );
  if (!trend.byGroup) return;
  const { groups, missingLabels } = trend.byGroup;
  for (const side of ['first', 'last']) {
    const point = side === 'first' ? trend.points[0] : trend.points.at(-1);
    let rows = missingLabels[side];
    for (const group of groups) {
      if (group[side] === null) continue;
      checkMean(group[side]);
      rows += group[side].count;
    }
    equal(rows, point.count, 'Group counts do not reconcile with the endpoint.');
  }
}
