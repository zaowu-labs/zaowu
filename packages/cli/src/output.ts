import { hasFlag, type ParsedArgs } from './args.js';
import type { CliResult } from './types.js';

export const createResult = (exitCode: number, stdout = '', stderr = ''): CliResult => ({
  exitCode,
  stdout,
  stderr,
});

export const formatRows = (rows: readonly (readonly [string, string])[]): string => {
  const width = Math.max(...rows.map(([label]) => label.length));

  return rows.map(([label, summary]) => `  ${label.padEnd(width + 2)}${summary}`).join('\n');
};

export const stringifyJSON = (value: unknown): string => JSON.stringify(value);

/** A completed diagnostic always emits its report on stdout, including a CI rejection. */
export const diagnosticResult = (
  context: { parsed: ParsedArgs; json: boolean },
  report: object,
  human: string,
  passed: boolean
): CliResult => {
  if (!hasFlag(context.parsed, '--strict'))
    return createResult(0, context.json ? stringifyJSON(report) : human);
  return createResult(
    passed ? 0 : 1,
    context.json
      ? stringifyJSON({ ...report, strictPassed: passed })
      : `${human}\n\nStrict check: ${passed ? 'passed' : 'failed'}`
  );
};
