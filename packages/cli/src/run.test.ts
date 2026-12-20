import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getValue, parseArgs } from './args';
import { COMMAND_CONTRACTS } from './command-contracts';
import { formatActionHelp } from './root-help';
import { ACTION_HELP } from './help-text';
import { BOOLEAN_OPTIONS, COMMAND_OPTIONS, VALUE_OPTIONS } from './option-registry';
import { executeCli } from './run';
import { DOMAIN_DEFINITIONS } from './domains';

const expectedVersion = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version;

describe('action help / option registry consistency', () => {
  it('documents exactly the options each command supports', () => {
    for (const [commandKey, allowed] of Object.entries(COMMAND_OPTIONS)) {
      if (!commandKey.includes(':')) {
        continue; // Root commands (init, doctor) have dedicated help builders.
      }

      const [domainName, action] = commandKey.split(':');
      const helpText = formatActionHelp(
        DOMAIN_DEFINITIONS.find((domain) => domain.name === domainName)!,
        action
      );

      expect(helpText, `missing ACTION_HELP for ${commandKey}`).toBeTruthy();

      const documented = new Set([...helpText!.matchAll(/--[a-z][a-z-]*/g)].map((m) => m[0]));
      const allowedSet = new Set(allowed);

      // Every option shown in help must actually be supported.
      for (const option of documented) {
        expect(
          allowedSet.has(option),
          `${commandKey} help documents unsupported option ${option}`
        ).toBe(true);
      }

      for (const option of allowedSet) {
        expect(
          documented.has(option),
          `${commandKey} supports ${option} but its help does not document it`
        ).toBe(true);
      }
    }
  });
});

describe('option registry', () => {
  it('declares every command option exactly once as value-taking or boolean', () => {
    const valueOptions = new Set<string>(VALUE_OPTIONS);
    const booleanOptions = new Set<string>(BOOLEAN_OPTIONS);

    // The two declarations must be disjoint.
    for (const option of valueOptions) {
      expect(booleanOptions).not.toContain(option);
    }

    // Every option referenced by a command must be declared, so the parser
    // knows whether it consumes a value.
    const usedOptions = new Set(Object.values(COMMAND_OPTIONS).flat());

    for (const option of usedOptions) {
      expect(
        valueOptions.has(option) || booleanOptions.has(option),
        `${option} is used by a command but not declared in VALUE_OPTIONS or BOOLEAN_OPTIONS`
      ).toBe(true);
    }

    // Every declared option must be used somewhere; unused declarations are
    // dead registry entries.
    for (const option of [...valueOptions, ...booleanOptions]) {
      expect(usedOptions.has(option), `${option} is declared but used by no command`).toBe(true);
    }
  });
});

describe('executeCli', () => {
  it('shows help when no command is provided', async () => {
    const result = await executeCli([]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stdout).toContain('zw doctor');
    expect(result.stdout).toContain('zw dev');
    expect(result.stdout).toContain('https://github.com/zaowu-labs/zaowu#quick-start');
  });

  it('shows version output', async () => {
    const result = await executeCli(['--version']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(expectedVersion);
  });

  it('shows version output as JSON', async () => {
    const result = await executeCli(['--version', '--json']);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      schemaVersion: 1,
      status: 'ok',
      version: expectedVersion,
    });
  });

  it('parses value options after positional targets', () => {
    const parsed = parseArgs([
      'data',
      'sample',
      'workbook.xlsx',
      '--sheet',
      'Details',
      '--rows',
      '1',
    ]);

    expect(parsed.positionals).toEqual(['data', 'sample', 'workbook.xlsx']);
    expect(getValue(parsed, '--sheet')).toBe('Details');
    expect(getValue(parsed, '--rows')).toBe('1');
  });

  it('parses key-value option syntax using equals sign', () => {
    const parsed = parseArgs(['data', 'sample', 'workbook.xlsx', '--sheet=Details', '--rows=5']);

    expect(parsed.positionals).toEqual(['data', 'sample', 'workbook.xlsx']);
    expect(getValue(parsed, '--sheet')).toBe('Details');
    expect(getValue(parsed, '--rows')).toBe('5');
    expect([...parsed.options]).toEqual(['--sheet', '--rows']);
  });

  it('treats everything after a bare -- separator as positionals', () => {
    const parsed = parseArgs(['teach', 'plan', '--json', '--', '--not-an-option', '--file']);

    expect(parsed.positionals).toEqual(['teach', 'plan', '--not-an-option', '--file']);
    expect(parsed.flags.has('--json')).toBe(true);
    expect(parsed.flags.has('--file')).toBe(false);
    expect(parsed.missingValues).toEqual([]);
  });

  it('records an option value that starts with -- as missing, not swallowed', () => {
    const parsed = parseArgs(['ai', 'ask', 'question', '--file', '--json']);

    // `--json` must stay a flag rather than becoming the --file value.
    expect(parsed.missingValues).toEqual(['--file']);
    expect(parsed.flags.has('--json')).toBe(true);
  });

  it('records an empty =value as missing and keeps last duplicate value', () => {
    const empty = parseArgs(['data', 'sample', 'file.csv', '--sheet=']);
    expect(empty.missingValues).toEqual(['--sheet']);

    // Duplicate value options follow common CLI convention: last one wins.
    const duplicated = parseArgs(['data', 'sample', 'file.csv', '--sheet', 'A', '--sheet', 'B']);
    expect(getValue(duplicated, '--sheet')).toBe('B');
  });

  it('tracks options that are missing required values', () => {
    const parsed = parseArgs([
      'doc',
      'convert',
      'README.md',
      '--output',
      '--yes',
      '--model=',
      '--count',
    ]);

    expect(parsed.positionals).toEqual(['doc', 'convert', 'README.md']);
    expect(parsed.missingValues).toEqual(['--output', '--model', '--count']);
    expect(getValue(parsed, '--output')).toBeUndefined();
  });

  it('returns an actionable JSON error for options without values', async () => {
    const result = await executeCli(['doc', 'convert', 'README.md', '--output', '--json']);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toEqual({
      error: {
        code: 'OPTION_VALUE_REQUIRED',
        message: 'Option value is required.',
        why: 'The option --output must be followed by a value.',
        fix: 'Provide a value, for example `--output value`, or remove the option.',
        exitCode: 1,
      },
    });
    expect(result.stderr).not.toContain('at ');
  });

  it('returns an actionable JSON error for invalid option values', async () => {
    const result = await executeCli(['doc', 'convert', 'README.md', '--format', 'pdf', '--json']);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toMatchObject({
      error: {
        code: 'OPTION_VALUE_INVALID',
        message: 'Option value is invalid.',
        why: 'The option --format received `pdf`, but expected `markdown` or `text`.',
      },
    });
  });

  it('rejects invalid numeric options before silent fallback', async () => {
    const rows = await executeCli(['data', 'sample', 'README.md', '--rows', 'abc', '--json']);
    const count = await executeCli(['teach', 'quiz', 'TypeScript', '--count', '25', '--json']);

    expect(rows.exitCode).toBe(1);
    expect(JSON.parse(rows.stderr).error.code).toBe('OPTION_VALUE_INVALID');
    expect(count.exitCode).toBe(1);
    expect(JSON.parse(count.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  });

  it('rejects unsupported and misspelled options instead of silently ignoring them', async () => {
    const misspelled = await executeCli(['web', 'fetch', 'https://example.com', '--yse', '--json']);
    const wrongCommand = await executeCli(['doctor', '--output=result.json', '--json']);

    expect(misspelled.exitCode).toBe(1);
    expect(JSON.parse(misspelled.stderr)).toMatchObject({
      error: {
        code: 'OPTION_UNSUPPORTED',
        message: 'Option is not supported by this command.',
        why: 'The option --yse cannot be used with `zw web fetch`.',
        fix: 'Run `zw web fetch --help` to see the supported options.',
      },
    });
    expect(wrongCommand.exitCode).toBe(1);
    expect(JSON.parse(wrongCommand.stderr).error).toMatchObject({
      code: 'OPTION_UNSUPPORTED',
      why: 'The option --output cannot be used with `zw doctor`.',
    });
  });

  it('shows command-specific init help', async () => {
    const result = await executeCli(['init', '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stdout).toContain('zw init [options]');
    expect(result.stdout).toContain('zw init --yes');
    expect(result.stdout).toContain('--plan-fingerprint <hash>');
    expect(result.stdout).toContain('zw init --yes --plan-fingerprint <hash>');
  });

  it('shows command-specific doctor help', async () => {
    const result = await executeCli(['doctor', '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stdout).toContain('zw doctor [options]');
    expect(result.stdout).toContain('zw doctor --json');
  });

  it('shows domain help for a scaffolded domain', async () => {
    const result = await executeCli(['dev', '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('ZaoWu Dev Domain');
    expect(result.stdout).toContain('zw dev commit');
    expect(result.stdout).toContain('available, sensitive');
    expect(result.stdout).toContain('zw dev review');
  });

  it('shows domain help as JSON', async () => {
    const result = await executeCli(['doc', '--help', '--json']);
    const payload = JSON.parse(result.stdout);

    expect(result.exitCode).toBe(0);
    expect(payload.status).toBe('ok');
    expect(payload.domain).toBe('doc');
    expect(payload.commands.map((command: { name: string }) => command.name)).toEqual([
      'summary',
      'extract',
      'convert',
      'outline',
      'search',
      'compare',
      'scan',
      'tables',
    ]);
  });

  it('shows action-specific help', async () => {
    const result = await executeCli(['data', 'schema', '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('ZaoWu Data Schema');
    expect(result.stdout).toContain(
      'zw data schema <file.csv|file.tsv|file.json|file.jsonl|file.xlsx>'
    );
  });

  it('keeps automation help aligned with supported workflow formats', async () => {
    const result = await executeCli(['auto', 'validate', '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('zw auto validate <workflow.json|workflow.yml|workflow.yaml>');
    expect(result.stdout).not.toContain('--sheet');
  });

  it.each(COMMAND_CONTRACTS)('keeps command contract help stable: $id', async (contract) => {
    const result = await executeCli(contract.helpArgs);

    expect(result.exitCode).toBe(0);

    for (const expectedText of contract.helpIncludes) {
      expect(result.stdout).toContain(expectedText);
    }
  });

  it.each(COMMAND_CONTRACTS.filter((contract) => contract.sensitive))(
    'documents plan fingerprint confirmation for sensitive command: $id',
    async (contract) => {
      const result = await executeCli(contract.helpArgs);

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('--plan-fingerprint <hash>');
    }
  );

  it.each(COMMAND_CONTRACTS.filter((contract) => contract.json))(
    'keeps JSON help contract stable: $id',
    async (contract) => {
      const result = await executeCli([...contract.helpArgs, '--json']);
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.status).toBe('ok');
      expect(payload.help).toEqual(expect.any(String));
    }
  );

  it('registers a command contract for every available action', () => {
    const availableActions = DOMAIN_DEFINITIONS.flatMap((domain) =>
      domain.commands
        .filter((command) => command.status === 'available')
        .map((command) => `${domain.name}.${command.name}`)
    ).sort();
    const contractActions = COMMAND_CONTRACTS.map((contract) => contract.id)
      .filter((id) => id.includes('.') && id !== 'root.help')
      .sort();

    expect(contractActions).toEqual(availableActions);
  });

  it('keeps a result schema registered for every available JSON action', async () => {
    const resultContracts = COMMAND_CONTRACTS.filter((contract) => contract.id !== 'root.help');

    for (const contract of resultContracts) {
      expect(contract.schemaFile, `${contract.id} is missing a schema file`).toEqual(
        expect.any(String)
      );
      await expect(
        readFile(path.join(process.cwd(), contract.schemaFile ?? ''), 'utf8')
      ).resolves.toEqual(expect.any(String));
    }
  });

  it('keeps dedicated help text for every available action', () => {
    for (const domain of DOMAIN_DEFINITIONS) {
      for (const command of domain.commands.filter(
        (candidate) => candidate.status === 'available'
      )) {
        const help = ACTION_HELP[domain.name]?.[command.name];

        expect(help, `${domain.name}.${command.name} is missing dedicated help`).toEqual(
          expect.any(String)
        );
        expect(help).not.toContain('[target] [options]');
      }
    }
  });

  it('runs available domain commands through handlers', async () => {
    const result = await executeCli(['dev', 'commit', '--json'], {
      commandRunner: (_command, args) => {
        if (
          args.join(' ') ===
          'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return 'packages/dev/src/index.ts';
        }

        if (
          args.join(' ') ===
          'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return '3\t1\tpackages/dev/src/index.ts';
        }

        if (
          args.join(' ') ===
          'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return '';
        }

        throw new Error('unexpected command');
      },
    });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      source: 'staged',
      message: 'feat(dev): update dev',
      suggestion: {
        type: 'feat',
        scope: 'dev',
      },
    });
  });

  it('surfaces internal error stacks only when ZAOWU_DEBUG is set', async () => {
    const previousDebug = process.env.ZAOWU_DEBUG;
    // A type-broken cwd simulates a genuine internal bug: path.resolve throws
    // a raw TypeError that no domain wraps into a ZaoWuError.
    const brokenOptions = { cwd: 123 as unknown as string };

    try {
      delete process.env.ZAOWU_DEBUG;
      const withoutDebug = await executeCli(['config', 'path'], brokenOptions);
      expect(withoutDebug.exitCode).toBe(1);
      expect(withoutDebug.stderr).toContain('Unexpected internal error');
      expect(withoutDebug.stderr).not.toContain('Debug (ZAOWU_DEBUG)');

      process.env.ZAOWU_DEBUG = '1';
      const withDebug = await executeCli(['config', 'path'], brokenOptions);
      expect(withDebug.stderr).toContain('Debug (ZAOWU_DEBUG)');
      expect(withDebug.stderr).toContain('TypeError');

      // JSON output stays contract-stable even in debug mode.
      const jsonDebug = await executeCli(['config', 'path', '--json'], brokenOptions);
      expect(jsonDebug.stderr).not.toContain('Debug (ZAOWU_DEBUG)');
      expect(JSON.parse(jsonDebug.stderr).error.code).toBe('INTERNAL_ERROR');
    } finally {
      if (previousDebug === undefined) {
        delete process.env.ZAOWU_DEBUG;
      } else {
        process.env.ZAOWU_DEBUG = previousDebug;
      }
    }
  });

  it('reports unknown commands and actions before option errors', async () => {
    // An unknown action must not be masked by an option complaint.
    const unknownAction = await executeCli(['ai', 'bogus', '--file', 'x', '--json']);
    expect(JSON.parse(unknownAction.stderr).error.code).toBe('UNKNOWN_DOMAIN_ACTION');

    // An unknown command must not be masked by an option complaint either.
    const unknownCommand = await executeCli(['bogus', '--file', 'x', '--json']);
    expect(JSON.parse(unknownCommand.stderr).error.code).toBe('UNKNOWN_COMMAND');
  });

  it('emits a stable string domain field in JSON help output', async () => {
    const domainHelp = await executeCli(['ai', '--help', '--json']);
    const actionHelp = await executeCli(['ai', 'ask', '--help', '--json']);
    const bareDomain = await executeCli(['ai', '--json']);

    // Machine-readable contract: `domain` is always the domain name string,
    // never the full domain definition object.
    expect(JSON.parse(domainHelp.stdout).domain).toBe('ai');
    expect(JSON.parse(actionHelp.stdout)).toMatchObject({ domain: 'ai', action: 'ask' });
    expect(JSON.parse(bareDomain.stdout).domain).toBe('ai');
  });

  it('returns a JSON error for unknown domain actions', async () => {
    const result = await executeCli(['doc', 'unknown', '--json']);

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      error: {
        code: 'UNKNOWN_DOMAIN_ACTION',
        message: 'Unknown command: zw doc unknown.',
        why: 'ZaoWu has the `doc` domain, but it does not have an action named `unknown`.',
        fix: 'Run `zw doc --help` to see commands for this domain.',
        exitCode: 1,
      },
    });
  });

  it('returns a formatted error for unknown commands', async () => {
    const result = await executeCli(['unknown']);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('Error: Unknown command: unknown.');
    expect(result.stderr).toContain('How to fix:');
  });

  it('returns a JSON error for unknown commands', async () => {
    const result = await executeCli(['unknown', '--json']);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr)).toEqual({
      error: {
        code: 'UNKNOWN_COMMAND',
        message: 'Unknown command: unknown.',
        why: 'ZaoWu does not have a command named `zw unknown`.',
        fix: 'Run `zw --help` to see available commands.',
        exitCode: 1,
      },
    });
  });
});
