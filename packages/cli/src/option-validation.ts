import { assertTableOptions } from './table-options.js';
import { assertOptionValue, isPositiveIntegerText } from './option-value.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { getValue, hasFlag, type ParsedArgs } from './args.js';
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

export const assertOutputFlags = (parsed: ParsedArgs): void => {
  if (
    hasFlag(parsed, '--jsonl') &&
    (hasFlag(parsed, '--help') ||
      hasFlag(parsed, '--version') ||
      ['help', 'version'].includes(parsed.positionals[0]))
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'JSON Lines cannot be used with help or version queries.',
      why: 'These queries produce a single response.',
      fix: 'Use --json for a machine-readable help or version response.',
    });
  const selected = ['--raw', '--json', '--jsonl', '--human'].filter((flag) =>
    hasFlag(parsed, flag)
  );
  if (selected.length > 1)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Output modes conflict.',
      why: selected.join(' and ') + ' select different output formats.',
      fix: 'Select one output mode: --human for a readable report, --json for a single object, --jsonl for supported streams, or --raw for a supported payload.',
    });
};

export const assertValidOptionValues = (
  parsed: ParsedArgs,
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
    [
      hasFlag(parsed, '--staged'),
      hasFlag(parsed, '--worktree'),
      getValue(parsed, '--base') !== undefined,
    ].filter(Boolean).length > 1
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Review scopes conflict.',
      why: '--base, --staged and --worktree select different Git changes and cannot be combined.',
      fix: 'Choose one scope, or omit scope options to use automatic selection.',
    });

  if (
    domain === 'dev' &&
    action === 'review' &&
    (hasFlag(parsed, '--impact') ||
      hasFlag(parsed, '--public-api') ||
      hasFlag(parsed, '--strict')) &&
    hasFlag(parsed, '--ai')
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Review modes conflict.',
      why: '--strict, --impact and --public-api require a local review. AI opinions use a separate patch.',
      fix: 'Run zw dev review --strict or --impact separately from zw dev review --ai.',
    });
  if (
    hasFlag(parsed, '--include-untracked') &&
    (!hasFlag(parsed, '--worktree') ||
      (!hasFlag(parsed, '--impact') && !hasFlag(parsed, '--public-api')) ||
      hasFlag(parsed, '--ai'))
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Untracked contents require explicit local worktree review.',
      why: 'Only --worktree with --impact or --public-api can include new local modules. AI review never reads their contents.',
      fix: 'Run zw dev review --worktree --impact --include-untracked or omit --include-untracked.',
    });
  if (domain === 'data' || domain === 'doc') assertTableOptions(parsed, commandArgs);

  if (domain === 'doc') {
    for (const [option, limit] of [
      ['--points', 10],
      ['--context', 5],
    ] as const)
      assertOptionValue(
        option,
        getValue(parsed, option),
        (value) => isPositiveIntegerText(value) && Number(value) <= limit,
        'a whole number between 1 and ' + limit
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
