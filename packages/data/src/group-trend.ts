import { sourceRow, type AnalysisView } from './row-filter.js';
import { Mean, type Ratio } from './mean.js';
import type { Observations } from './weights.js';
import type { GroupTrend } from './contracts.js';
import { fixedMix, movement, type Interval } from './trend.js';

// Compare exact shares even when displayed weight sums coincide or overflow.
function sameShare(a: Ratio, first: Ratio, b: Ratio, last: Ratio) {
  return (
    a.numerator * first.denominator * b.denominator * last.numerator ===
    b.numerator * last.denominator * a.denominator * first.numerator
  );
}

export function compareGroups(
  table: AnalysisView,
  values: Observations,
  group: string,
  date: string,
  interval: Interval,
  calendar?: Map<number, string>
): GroupTrend {
  const { first, last, direction } = interval;
  const index = table.headers.indexOf(group),
    dayIndex = table.headers.indexOf(date);
  const buckets = new Map<string, { first: Mean; last: Mean }>();
  const missingLabels = { first: 0, last: 0 };
  // Reuse the exact records eligible for the daily means, including the
  // workbook's calendar mapping. Never substitute each group's own dates.
  for (const [i, record] of values.records.entries()) {
    const weight = values.weights?.values[i];
    if (weight === 0) continue;
    const row = sourceRow(table, record);
    const day = calendar?.get(record) ?? row[dayIndex];
    if (day !== first.key && day !== last.key) continue;
    const side = day === first.key ? 'first' : 'last';
    const key = row[index];
    if (!key) {
      missingLabels[side]++;
      continue;
    }
    const bucket = buckets.get(key) ?? { first: new Mean(), last: new Mean() };
    bucket[side].add(values.numbers[i], weight);
    buckets.set(key, bucket);
  }
  const weights: { mass: Ratio; mean: Ratio }[] = [];
  let mixChanged = false;
  const groups: GroupTrend['groups'] = Array.from(buckets, ([key, pair]) => {
    const start = pair.first.count ? pair.first.summary() : undefined,
      end = pair.last.count ? pair.last.summary() : undefined;
    const base = { key, first: start?.point ?? null, last: end?.point ?? null };
    if (!start || !end) return { ...base, direction: 'insufficient' as const };
    if (!sameShare(start.mass, first.mass, end.mass, last.mass)) mixChanged = true;
    weights.push({ mass: start.mass, mean: end.mean });
    return { ...base, ...movement(start.mean, end.mean) };
  });
  const base = { column: group, firstDay: first.key, lastDay: last.key, groups, missingLabels };
  if (missingLabels.first || missingLabels.last || groups.some((g) => !g.first || !g.last))
    return {
      ...base,
      comparison: missingLabels.first || missingLabels.last ? 'missingLabels' : 'changedGroups',
      mixChanged: null,
      fixedMixLastAverage: null,
      reversal: null,
    };

  const opposite = direction === 'up' ? 'down' : 'up';
  const reversal =
    mixChanged &&
    groups.length >= 2 &&
    direction !== 'flat' &&
    groups.every((g) => g.direction === opposite);
  return {
    ...base,
    comparison: 'complete',
    mixChanged,
    reversal,
    ...fixedMix(interval, weights, mixChanged),
  };
}
