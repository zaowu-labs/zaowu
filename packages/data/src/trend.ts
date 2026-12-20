import { representable, type Mean, type Ratio } from './mean.js';
import type { Direction, TrendChange, SummaryPoint } from './contracts.js';

type Day = ReturnType<Mean['summary']> & { key: string };
export interface Interval {
  first: Day;
  last: Day;
  direction: Direction;
}

function compare(a: Ratio, b: Ratio) {
  return a.numerator * b.denominator - b.numerator * a.denominator;
}

function difference(last: Ratio, first: Ratio): Ratio {
  return { numerator: compare(last, first), denominator: last.denominator * first.denominator };
}

export function movement(first: Ratio, last: Ratio) {
  const delta = difference(last, first);
  const direction: Direction = delta.numerator > 0n ? 'up' : delta.numerator < 0n ? 'down' : 'flat';
  return { direction, difference: representable(delta) };
}

function percent(
  first: Ratio,
  last: Ratio
): Pick<TrendChange, 'relativePercent' | 'percentUnavailable'> {
  if (first.numerator <= 0n)
    return {
      relativePercent: null,
      percentUnavailable: first.numerator === 0n ? 'zeroBaseline' : 'negativeBaseline',
    };
  const relativePercent = representable({
    numerator: 100n * compare(last, first),
    denominator: last.denominator * first.numerator,
  });
  return relativePercent === null
    ? { relativePercent, percentUnavailable: 'outOfRange' }
    : { relativePercent };
}

export function dailyTrend(sets: Map<string, Mean>, weighted: boolean) {
  const days: Day[] = Array.from(sets, ([key, series]) => ({ key, ...series.summary() }));
  days.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const points: SummaryPoint[] = days.map(({ key, point }) => ({ key, ...point }));
  if (days.length < 2)
    return {
      report: {
        points,
        direction: 'insufficient' as const,
        ...(weighted ? { rowDirection: 'insufficient' as const } : {}),
      },
    };
  const first = days[0],
    last = days[days.length - 1];
  const { direction, difference } = movement(first.mean, last.mean);
  const highest = days.reduce((a, b) => (compare(a.mean, b.mean) < 0n ? b : a));
  const lowest = days.reduce((a, b) => (compare(a.mean, b.mean) > 0n ? b : a));
  // Keys have already passed UTC calendar validation. Do not impute days.
  const elapsedDays = (Date.parse(last.key) - Date.parse(first.key)) / 86400000;
  const change: TrendChange = {
    difference,
    ...percent(first.mean, last.mean),
    highestDay: highest.key,
    lowestDay: lowest.key,
    elapsedDays,
    missingDays: elapsedDays + 1 - days.length,
  };
  return {
    report: {
      points,
      direction,
      change,
      ...(weighted ? { rowDirection: movement(first.rowMean, last.rowMean).direction } : {}),
    },
    interval: { first, last, direction },
  };
}

// Add weighted ratios over a common denominator. Factoring out the GCD
// keeps shared decimal scales from multiplying once per group.
export function fixedMix(
  interval: Interval,
  groups: { mass: Ratio; mean: Ratio }[],
  mixChanged: boolean
) {
  let adjusted = interval.last.mean;
  if (mixChanged) {
    let numerator = 0n,
      denominator = 1n;
    for (const { mass, mean } of groups) {
      const divisor = mean.denominator * mass.denominator;
      let a = denominator,
        b = divisor;
      while (b) [a, b] = [b, a % b];
      const factor = divisor / a;
      numerator = numerator * factor + mean.numerator * mass.numerator * (denominator / a);
      denominator *= factor;
    }
    const total = interval.first.mass;
    adjusted = {
      numerator: numerator * total.denominator,
      denominator: denominator * total.numerator,
    };
  }
  return {
    fixedMixLastAverage: representable(adjusted),
    effects: {
      withinGroups: representable(difference(adjusted, interval.first.mean)),
      mix: representable(difference(interval.last.mean, adjusted)),
    },
  };
}
