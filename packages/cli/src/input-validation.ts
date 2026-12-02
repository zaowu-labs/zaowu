import { COMMAND_CATALOG } from './command-catalog.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { ParsedArgs } from './args.js';

export const assertBooleanFlags = (parsed: ParsedArgs): void => {
  const option = parsed.assignedBooleans[0];
  if (!option) return;

  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Boolean flags do not accept a value.',
    why: `The option ${option} is a flag; an assigned value cannot enable or disable it.`,
    fix: `Use ${option} without =value to enable it, or omit the flag. Use --dry-run to preview a sensitive action.`,
  });
};

export const assertTargetCount = (commandArgs: readonly string[]): void => {
  const [command, action] = commandArgs;
  const isRoot = command === 'init' || command === 'doctor';
  const key = isRoot ? command : `${command}:${action}`;
  const maximum = COMMAND_CATALOG[key]?.maxTargets;
  const count = commandArgs.length - (isRoot ? 1 : 2);
  if (maximum === undefined || maximum === null || count <= maximum) return;

  const label = isRoot ? `zw ${command}` : `zw ${command} ${action}`;
  throw new ZaoWuError({
    code: 'ARGUMENT_UNEXPECTED',
    message: 'Unexpected positional argument.',
    why: `\`${label}\` accepts at most ${maximum} target argument(s), but received ${count}.`,
    fix: `Run \`${label} --help\` to check the expected targets and options. Quote text that belongs to one target.`,
  });
};
