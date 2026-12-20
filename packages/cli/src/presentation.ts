import type { loadOptionalResolvedConfig } from '@zaowu-labs/config';
import { getValue, hasFlag, type ParsedArgs } from './args.js';
import { escapeJSONControls, escapeTerminalText } from './terminal.js';
import type { CliResult } from './types.js';

/** One preference snapshot per invocation. Side-effecting commands still recheck
 * their own authorization inputs immediately before a confirmed operation. */
export const invocationPreferences = (cwd: string) => {
  let snapshot: ReturnType<typeof loadOptionalResolvedConfig> | undefined;
  return () =>
    (snapshot ??= import('@zaowu-labs/config').then(({ loadOptionalResolvedConfig }) =>
      loadOptionalResolvedConfig(cwd)
    ));
};

export const useJsonOutput = async (
  parsed: ParsedArgs,
  readPreferences: ReturnType<typeof invocationPreferences>
): Promise<boolean> => {
  if (hasFlag(parsed, '--json') || hasFlag(parsed, '--jsonl')) return true;
  const [domain, action] = parsed.positionals;
  if (
    hasFlag(parsed, '--human') ||
    hasFlag(parsed, '--raw') ||
    !domain ||
    domain === 'help' ||
    domain === 'version' ||
    hasFlag(parsed, '--help') ||
    hasFlag(parsed, '--version') ||
    (domain === 'teach' && action === 'quiz' && getValue(parsed, '--format') !== undefined)
  )
    return false;
  try {
    return (await readPreferences())?.config.defaults.output === 'json';
  } catch {
    // Presentation is optional. A command that needs config (e.g. AI) still
    // receives the original error from the very same preference snapshot.
    return false;
  }
};

export const renderResult = (result: CliResult, json: boolean): CliResult => {
  const escape = json ? escapeJSONControls : escapeTerminalText;
  return {
    ...result,
    stdout: result.rawStdout && !json ? result.stdout : escape(result.stdout),
    stderr: escape(result.stderr),
  };
};
