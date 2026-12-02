import { ZaoWuError } from '@zaowu-labs/core';
import { getValue, hasFlag, parseArgs, type ParsedArgs } from './args.js';
import { COMMAND_OPTIONS, COMMON_OPTIONS } from './option-registry.js';

export const assertSupportedOptions = (
  parsed: ParsedArgs,
  commandArgs: readonly string[]
): void => {
  const [command, action] = commandArgs;

  const commandKey = action ? `${command}:${action}` : command;
  const allowed = new Set((commandKey && COMMAND_OPTIONS[commandKey]) || COMMON_OPTIONS);
  const unsupported = [...parsed.options].filter((option) => !allowed.has(option));

  if (unsupported.length === 0) {
    return;
  }

  const optionList = unsupported.join(', ');
  const commandName = action ? `zw ${command} ${action}` : command ? `zw ${command}` : 'zw';

  throw new ZaoWuError({
    code: 'OPTION_UNSUPPORTED',
    message: 'Option is not supported by this command.',
    why:
      `The option${unsupported.length === 1 ? '' : 's'} ${optionList} ` +
      `cannot be used with \`${commandName}\`.`,
    fix: `Run \`${commandName} --help\` to see the supported options.`,
  });
};

export const assertNoMissingOptionValues = (options: readonly string[]): void => {
  if (options.length === 0) {
    return;
  }

  const optionList = options.join(', ');

  throw new ZaoWuError({
    code: 'OPTION_VALUE_REQUIRED',
    message: 'Option value is required.',
    why: `The option${options.length === 1 ? '' : 's'} ${optionList} must be followed by a value.`,
    fix: `Provide a value, for example \`${options[0]} value\`, or remove the option.`,
  });
};

const assertOptionValue = (
  option: string,
  value: string | undefined,
  isValid: (value: string) => boolean,
  expected: string
): void => {
  if (value === undefined || isValid(value)) {
    return;
  }

  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Option value is invalid.',
    why: `The option ${option} received \`${value}\`, but expected ${expected}.`,
    fix: `Use ${option} with ${expected}, or remove the option.`,
  });
};

const isPositiveIntegerText = (value: string): boolean =>
  /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));

export const assertOutputFlags = (parsed: ParsedArgs): void => {
  const selected = ['--raw', '--json', '--human'].filter((flag) => hasFlag(parsed, flag));
  if (selected.length > 1)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Output modes conflict.',
      why: selected.join(' and ') + ' select different output formats.',
      fix: 'Select one output mode: --human for a readable report, --json for structured data, or --raw for a supported payload.',
    });
};

export const assertValidOptionValues = (
  parsed: ReturnType<typeof parseArgs>,
  commandArgs: readonly string[]
): void => {
  assertOptionValue(
    '--plan-fingerprint',
    getValue(parsed, '--plan-fingerprint'),
    (value) => /^[a-f0-9]{64}$/i.test(value.trim()),
    'a 64-character hexadecimal fingerprint'
  );

  const format = getValue(parsed, '--format');
  const [domain, action] = commandArgs;
  if (
    domain === 'ai' &&
    action === 'ask' &&
    getValue(parsed, '--file') !== undefined &&
    hasFlag(parsed, '--stdin')
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'AI input sources conflict.',
      why: '--file and --stdin both supply additional context.',
      fix: 'Choose --file or --stdin.',
    });

  if (
    domain === 'dev' &&
    action === 'review' &&
    hasFlag(parsed, '--staged') &&
    hasFlag(parsed, '--worktree')
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Review scopes conflict.',
      why: '--staged and --worktree select different Git changes and cannot be combined.',
      fix: 'Choose one scope, or omit both to use automatic selection.',
    });

  if (domain === 'data' && action === 'sample') {
    assertOptionValue(
      '--rows',
      getValue(parsed, '--rows'),
      isPositiveIntegerText,
      'a positive integer'
    );
  }

  if (domain === 'doc' && action === 'convert') {
    assertOptionValue(
      '--format',
      format,
      (value) => value === 'markdown' || value === 'text',
      '`markdown` or `text`'
    );
  }

  if (domain === 'teach' && action === 'quiz') {
    assertOptionValue(
      '--count',
      getValue(parsed, '--count'),
      (value) => isPositiveIntegerText(value) && Number(value) <= 20,
      'a whole number between 1 and 20'
    );
    assertOptionValue(
      '--format',
      format,
      (value) => value === 'text' || value === 'canvas-csv',
      '`text` or `canvas-csv`'
    );
  }
};
