import { createHash } from 'node:crypto';

// NIST StRD constructed accuracy cases. Recreate the numeric columns
// offline and check them against the original files before using them.
// https://www.itl.nist.gov/div898/strd/univ/data/NumAcc1.dat through NumAcc4.dat
// Digest only the observations, without padding, joined by LF, no final LF.
/** @type {Array<[number, number, number, string]>} */
const cases = [
  [10000002, 1, -0.5, 'a7879529487bb79334dada7fa68f37514845e174bd8a553e7f8fa616a2d23713'],
  [1.2, 0.1, -0.999, '1c5035131ed68c3302e40f6681fd67e73b56903d627834a526be0ada74d31c71'],
  [1000000.2, 0.1, -0.999, '005da2ed4152808c9028ff2bbbf11fc90743f46ec29d2bc4c96bff1067db88fd'],
  [10000000.2, 0.1, -0.999, 'f1ea3e5716e95d04f10be402d58fc5fad683f045e4edef6d973d4d591d7e8c89'],
];

export async function numAcc({ write, invoke, failures }) {
  let observations = 0,
    exactMatches = 0;
  for (const [i, [mean, sd, lag, digest]] of cases.entries()) {
    const file = 'NumAcc' + (i + 1) + '.csv';
    const prefix = Math.floor(mean);
    const values =
      i === 0
        ? [10000001, 10000003, 10000002]
        : [
            prefix + '.2',
            ...Array.from({ length: 1000 }, (_, j) => prefix + (j % 2 ? '.3' : '.1')),
          ];
    const column = values.join('\n');
    if (createHash('sha256').update(column).digest('hex') !== digest)
      throw new Error('Observation mismatch in ' + file);
    write(file, 'y\n' + column + '\n');
    const result = await invoke('data', 'analyze', file, '--metric', 'y', '--sequence');
    const count = result.numericColumns[0]?.count;
    if (count !== values.length || result.sequence?.adjacentPairs !== values.length - 1)
      failures.push({ file, count });
    observations += values.length;
    const actual = [
      result.numericColumns[0]?.average,
      result.distributions[0]?.sampleStandardDeviation,
      result.sequence?.lag1,
    ];
    for (const [index, expected] of [mean, sd, lag].entries()) {
      if (actual[index] === expected) exactMatches++;
      else
        failures.push({
          file,
          statistic: ['mean', 'sample SD', 'lag 1'][index],
          expected,
          actual: actual[index],
        });
    }
  }
  return { datasets: cases.length, observations, exactMatches };
}
