import { weightSum } from './analysis-weights.js';
import type { GroupTrend, Relationships, TrendChange } from '@zaowu-labs/data';
import { displayCell } from './sample-output.js';
import { number } from './analysis-format.js';

const signed = (value: number | null) =>
  value === null ? 'outside numeric range' : (value > 0 ? '+' : '') + number(value);

function relative(change: TrendChange) {
  if (change.relativePercent !== null) return signed(change.relativePercent) + '%';
  if (change.percentUnavailable === 'negativeBaseline')
    return 'no percentage for a negative starting mean';
  if (change.percentUnavailable === 'zeroBaseline') return 'no percentage for a zero starting mean';
  return 'percentage outside numeric range';
}

const displayedGroups = 10;

// Only compare the printed endpoints to decide whether to explain rounding.
// All reported quantities and directions come from the data package.
function needsRoundingNote(first: number, last: number, difference?: number | null) {
  if (difference == null) return false;
  const shown = Number(number(last)) - Number(number(first));
  return number(shown) !== number(difference);
}

function compareEndpoints(report: GroupTrend, weighted: boolean) {
  const { column, missingLabels, comparison, groups, fixedMixLastAverage, reversal } = report;
  const lines = ['First and last day by ' + displayCell(column)];
  if (reversal)
    lines.push(
      'Direction reversed. Every group moved against the overall mean. ' +
        (weighted ? 'Weight shares changed.' : 'Observation shares changed.')
    );
  if (comparison === 'missingLabels')
    lines.push(
      'No fixed-mix estimate. Missing group labels on the first day ' +
        missingLabels.first +
        ', last day ' +
        missingLabels.last +
        '.'
    );
  else if (comparison === 'changedGroups')
    lines.push('No fixed-mix estimate. Some groups appear on only one endpoint day.');
  else if (fixedMixLastAverage !== null && report.mixChanged)
    lines.push(
      'Last-day mean at first-day group shares · ' +
        number(fixedMixLastAverage) +
        ' (descriptive estimate)'
    );
  if (report.effects && report.mixChanged)
    lines.push(
      'Change within groups at first-day shares · ' +
        signed(report.effects.withinGroups) +
        ' · change from group shares · ' +
        signed(report.effects.mix)
    );
  const endpoint = (p: { average: number; count: number; weightSum?: number | null } | null) =>
    p
      ? number(p.average) +
        ' (n=' +
        p.count +
        (p.weightSum === undefined ? '' : ' · weight ' + weightSum(p.weightSum)) +
        ')'
      : 'no observations';
  for (const item of groups.slice(0, displayedGroups))
    lines.push(
      '  ' +
        displayCell(item.key) +
        ': ' +
        endpoint(item.first) +
        ' → ' +
        endpoint(item.last) +
        ' · ' +
        item.direction +
        (item.difference !== undefined ? ' (' + signed(item.difference) + ')' : '')
    );
  if (groups.length > displayedGroups)
    lines.push('See --json for all ' + groups.length + ' groups.');
  return lines;
}

function chart(values: number[]) {
  const max = Math.max(...values),
    min = Math.min(...values);
  if (min === max) return '─'.repeat(values.length);
  const scale = Math.max(Math.abs(min), Math.abs(max));
  const span = max / scale - min / scale;
  return values.map((n) => '▁▂▃▄▅▆▇█'[Math.round(7 * ((n / scale - min / scale) / span))]).join('');
}

export function formatTrend(trend: NonNullable<Relationships['trend']>) {
  const { points, direction, change, byGroup } = trend;
  if (points.length < 2)
    return ['Need two observed days. Use YYYY-MM-DD or stored Excel dates with numeric values.'];
  const a = points[0],
    b = points.at(-1)!;
  const lines = [
    `First to last: ${direction} · ${a.key} (${number(a.average)}) → ${b.key} (${number(b.average)})`,
  ];
  if (
    trend.weight &&
    a.rowAverage !== undefined &&
    b.rowAverage !== undefined &&
    a.weightSum !== undefined &&
    b.weightSum !== undefined
  ) {
    lines.push('Weight totals · ' + weightSum(a.weightSum) + ' → ' + weightSum(b.weightSum));
    lines.push(
      'Equal-row trend on the same records · ' +
        trend.rowDirection +
        ' · ' +
        number(a.rowAverage) +
        ' → ' +
        number(b.rowAverage)
    );
    if (
      (direction === 'up' && trend.rowDirection === 'down') ||
      (direction === 'down' && trend.rowDirection === 'up')
    )
      lines.push('Weighting reverses the direction of the equal-row trend.');
  }
  if (change) {
    lines.push('Mean change · ' + signed(change.difference) + ' · ' + relative(change));
    if (change.missingDays)
      lines.push(
        `Coverage · ${points.length} of ${change.elapsedDays + 1} calendar days with usable observations. Missing days are excluded.`
      );
  }
  if (byGroup) lines.push(...compareEndpoints(byGroup, Boolean(trend.weight)));
  const peak = points.find((p) => p.key === change?.highestDay);
  const low = points.find((p) => p.key === change?.lowestDay);
  if (peak && low && peak.key !== low.key)
    lines.push(
      `Highest daily mean: ${peak.key} (${number(peak.average)}, n=${peak.count}) · lowest: ${low.key} (${number(low.average)}, n=${low.count})`
    );
  const roundedRange =
    peak && low && peak.key !== low.key && number(peak.average) === number(low.average);
  if (roundedRange || (direction !== 'flat' && number(a.average) === number(b.average)))
    lines.push('Displayed means round to the same value. Changes use the original observations.');
  else if (
    needsRoundingNote(a.average, b.average, change?.difference) ||
    byGroup?.groups
      .slice(0, displayedGroups)
      .some(
        ({ first, last, difference }) =>
          first && last && needsRoundingNote(first.average, last.average, difference)
      )
  )
    lines.push(
      'Changes use means before rounding. Subtracting the displayed means may give a different result.'
    );
  if (!roundedRange) {
    const sample = points.slice(-48);
    lines.push(
      'Observed days' +
        (sample.length < points.length ? ' (last 48)' : '') +
        ': ' +
        chart(sample.map((p) => p.average)) +
        ' · see --json for counts and dates'
    );
  }
  return lines;
}
