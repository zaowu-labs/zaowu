import { COMMAND_CATALOG } from './command-catalog.js';

/**
 * Single source of truth for CLI options.
 *
 * Every option is declared exactly once as either value-taking or boolean.
 * `args.ts` derives its parser behavior from VALUE_OPTIONS, and
 * `option-validation.ts` builds per-command allowlists from COMMAND_OPTIONS,
 * so a new option cannot end up value-taking in one layer and boolean in the
 * other. A contract test asserts the registry stays internally consistent.
 */

/** Options that must be followed by a value (`--option value` or `--option=value`). */
export const VALUE_OPTIONS = [
  '--against-sheet',
  '--against-table',
  '--header-rows',
  '--against-header-rows',
  '--key',
  '--map-column',
  '--base',
  '--context',
  '--correlate',
  '--count',
  '--file',
  '--fill-merged',
  '--focus',
  '--format',
  '--group-by',
  '--layout',
  '--metric',
  '--weight',
  '--where',
  '--model',
  '--output',
  '--pages',
  '--plan-fingerprint',
  '--points',
  '--provider',
  '--rows',
  '--search',
  '--sheet',
  '--source',
  '--table',
  '--trend',
] as const;

/** Options that are plain flags and never consume a following value. */
export const BOOLEAN_OPTIONS = [
  '--ai',
  '--borderless',
  '--formulas',
  '--json-types',
  '--join-lines',
  '--whole-word',
  '--ignore-space-change',
  '--discard-local',
  '--display-values',
  '--dry-run',
  '--global',
  '--help',
  '--human',
  '--impact',
  '--public-api',
  '--include-untracked',
  '--json',
  '--jsonl',
  '--raw',
  '--staged',
  '--strict',
  '--sequence',
  '--stdin',
  '--trace',
  '--version',
  '--worktree',
  '--yes',
] as const;

const commonDescriptions = {
  '--help': 'Show help for this command',
  '--version': 'Show version',
  '--json': 'Output machine-readable JSON',
  '--human': 'Show a readable report for this run',
};
export const COMMON_OPTIONS = Object.keys(commonDescriptions);
export const COMMON_HELP = Object.entries(commonDescriptions)
  .map(([flag, description]) => '  ' + flag.padEnd(19) + description)
  .join('\n');
export const COMMAND_OPTIONS: Readonly<Record<string, readonly string[]>> = {
  help: [...COMMON_OPTIONS, '--search'],
  ...Object.fromEntries(
    Object.entries(COMMAND_CATALOG).map(([key, entry]) => [
      key,
      [...COMMON_OPTIONS, ...entry.options],
    ])
  ),
};
