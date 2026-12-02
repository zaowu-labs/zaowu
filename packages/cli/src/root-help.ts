import { COMMON_HELP } from './option-registry.js';
import { commandGuide } from './help-discovery.js';
import type { DomainDefinition } from '@zaowu-labs/core';
import { DOMAIN_DEFINITIONS } from './domains.js';
import { ACTION_HELP } from './help-text.js';
import { formatRows } from './output.js';

const toTitleCase = (value: string): string => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

export const formatHelp = (): string => {
  const commands = formatRows([
    ['zw init', 'Preview or create a ZaoWu config file'],
    ['zw doctor', 'Check local environment health'],
    ['zw help [domain] [action]', 'See how to use a command'],
    ['zw help --search <keyword>', 'Find a command by task in English or Chinese'],
  ]);
  const domains = formatRows(
    DOMAIN_DEFINITIONS.map((domain) => [`zw ${domain.name}`, domain.summary])
  );

  return `ZaoWu / 造物

Usage:
  zw <command> [options]

First steps:
  1. Try a local lesson outline now: zw teach plan "Git staging"
  2. Use your own file: zw doc summary report.md or zw data schema sales.csv
  3. Run zw doctor to inspect setup. To save project preferences, preview zw init.
  Find a task: zw help --search 抽样

Commands:
${commands}

Domains:
${domains}

Common options (support varies by command):
  -h, --help         Show help
  -V, --version      Show version
  --json             Output machine-readable JSON
  --human            Show a readable report for this run
  --strict           Exit 1 on a failed diagnostic check
  --dry-run          Preview without applying changes
  --yes              Confirm an action supported by the command
  --plan-fingerprint <hash>
                     Require confirmed actions to match a previewed plan

Examples:
  zw doctor
  zw doctor --json
  zw init --dry-run
  zw init --yes
  zw dev --help
  zw help data schema

Safety:
  Sensitive commands preview by default or require confirmation.
  Use --dry-run to keep a confirmed command in preview mode.
  Echo is a local input demonstration; model inference needs a configured provider.

Documentation:
  https://github.com/zaowu-labs/zaowu#quick-start

Support:
  https://github.com/zaowu-labs/zaowu/issues`;
};

export const formatDomainHelp = (domain: DomainDefinition): string => {
  const commands = formatRows(
    domain.commands.map((command) => {
      const flags = [command.status, command.sensitive ? 'sensitive' : undefined]
        .filter(Boolean)
        .join(', ');

      return [`zw ${domain.name} ${command.name}`, `${flags} - ${command.summary}`];
    })
  );
  const capabilities = domain.capabilities
    ? Object.entries(domain.capabilities)
        .filter(([, enabled]) => enabled)
        .map(([name]) => `- ${name}`)
        .join('\n') || '- none'
    : '- none';

  return `ZaoWu ${toTitleCase(domain.name)} Domain

Usage:
  zw ${domain.name} <action> [target] [options]

Description:
  ${domain.summary}

Commands:
${commands}

Capabilities:
${capabilities}

Common options:
${COMMON_HELP}

Help:
  zw help ${domain.name} <action>
  zw help ${domain.name} --search <keyword>`;
};

export const formatActionHelp = (domain: DomainDefinition, action: string): string => {
  const entry = domain.commands.find((command) => command.name === action);
  if (entry?.status === 'planned')
    return 'zw ' + domain.name + ' ' + action + ' (planned)\n' + entry.summary;
  const guide = commandGuide(domain.name + ':' + action);
  const text = ACTION_HELP[domain.name][action];
  return text.includes('\nExamples:\n') ? text : text + '\n\nExamples:\n  ' + guide.example;
};

export const formatInitHelp = (): string => `ZaoWu Init

Usage:
  zw init [options]

Description:
  Preview or create a starter ZaoWu config file.

Options:
  --dry-run          Preview without writing files
  --yes              Create zw.yml
  --plan-fingerprint <hash>
                     Require confirmed creation to match a preview
${COMMON_HELP}

Examples:
  zw init
  zw init --dry-run
  zw init --yes
  zw init --yes --plan-fingerprint <hash>
  zw init --json`;

export const formatDoctorHelp = (): string => `ZaoWu Doctor

Usage:
  zw doctor [options]

Description:
  Check local environment health.
  On macOS, inspect Node architecture, Homebrew, and the first zw executable on PATH.

Options:
  --strict           Exit 1 when the overall diagnostic reports a warning
${COMMON_HELP}

Examples:
  zw doctor
  zw doctor --json`;
