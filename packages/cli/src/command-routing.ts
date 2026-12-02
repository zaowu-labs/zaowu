import { findDomainCommand, ZaoWuError } from '@zaowu-labs/core';
import { getValue, hasFlag, type ParsedArgs } from './args.js';
import { DOMAIN_DEFINITIONS, findDomain } from './domains.js';
import { getDomainActionHandler, type DomainActionHandler } from './domain-handlers.js';
import { assertBooleanFlags, assertTargetCount } from './input-validation.js';
import {
  assertOutputFlags,
  assertNoMissingOptionValues,
  assertSupportedOptions,
  assertValidOptionValues,
} from './option-validation.js';
import { commandGuide, searchHelp } from './help-discovery.js';
import { createResult } from './output.js';
import {
  formatActionHelp,
  formatDomainHelp,
  formatDoctorHelp,
  formatHelp,
  formatInitHelp,
} from './root-help.js';
import { getCliVersion } from './version.js';
import type { CliResult } from './types.js';
// Only suggest a unique, single editing mistake. Never dispatch a suggestion.
const suggestedHelp = (typed: string, candidates: readonly string[], prefix = 'zw'): string => {
  const word = typed.toLowerCase();
  const matches = candidates.filter((name) => {
    if (Math.abs(name.length - word.length) > 1) return false;
    let i = 0;
    while (i < word.length && word[i] === name[i]) i++;
    if (word.length !== name.length) {
      return word.length > name.length
        ? word.slice(i + 1) === name.slice(i)
        : word.slice(i) === name.slice(i + 1);
    }
    return (
      word.slice(i + 1) === name.slice(i + 1) ||
      (word[i] === name[i + 1] &&
        word[i + 1] === name[i] &&
        word.slice(i + 2) === name.slice(i + 2))
    );
  });
  return matches.length === 1 ? `See \`${prefix} ${matches[0]} --help\`. ` : '';
};

const actionLocation = (action: string): string => {
  const domains = DOMAIN_DEFINITIONS.filter((domain) => findDomainCommand(domain, action));
  return domains.length === 1 ? 'See zw ' + domains[0].name + ' ' + action + ' --help. ' : '';
};

const unknownCommandError = (command: string): ZaoWuError =>
  new ZaoWuError({
    code: 'UNKNOWN_COMMAND',
    message: `Unknown command: ${command}.`,
    why: `ZaoWu does not have a command named \`zw ${command}\`.`,
    fix:
      (actionLocation(command) ||
        suggestedHelp(command, [
          'init',
          'doctor',
          'help',
          ...DOMAIN_DEFINITIONS.map((d) => d.name),
        ])) + 'Run `zw --help` to see available commands.',
  });

const unknownDomainActionError = (domainName: string, action: string): ZaoWuError =>
  new ZaoWuError({
    code: 'UNKNOWN_DOMAIN_ACTION',
    message: `Unknown command: zw ${domainName} ${action}.`,
    why: `ZaoWu has the \`${domainName}\` domain, but it does not have an action named \`${action}\`.`,
    fix:
      (actionLocation(action) ||
        suggestedHelp(
          action,
          findDomain(domainName)?.commands.map((c) => c.name) ?? [],
          `zw ${domainName}`
        )) + `Run \`zw ${domainName} --help\` to see commands for this domain.`,
  });

const createHelpResult = (help: string, json: boolean, details = {}): CliResult =>
  createResult(
    0,
    json ? JSON.stringify({ schemaVersion: 1, status: 'ok', ...details, help }) : help
  );

type CommandRoute =
  | CliResult
  | { kind: 'init' | 'doctor' }
  | { kind: 'action'; handler: DomainActionHandler; args: readonly string[] };

/** Resolves help and validates execution inputs before any preference or target reads. */
export const resolveCommand = (parsed: ParsedArgs): CommandRoute => {
  const json = hasFlag(parsed, '--json');
  const helpQuery = parsed.positionals[0] === 'help';
  const args = helpQuery ? parsed.positionals.slice(1) : parsed.positionals;
  const [command, action] = args;
  const domain = findDomain(command);
  assertBooleanFlags(parsed);
  assertOutputFlags(parsed);
  if (parsed.options.has('--search')) {
    if (!helpQuery)
      throw new ZaoWuError({
        code: 'OPTION_UNSUPPORTED',
        message: 'Search is a help option.',
        why: 'Command search is available through zw help.',
        fix: 'Run zw help --search <keyword>.',
      });
    assertSupportedOptions(parsed, ['help']);
    assertNoMissingOptionValues(parsed.missingValues);
    const keyword = getValue(parsed, '--search')?.trim();
    if (!keyword)
      throw new ZaoWuError({
        code: 'OPTION_VALUE_REQUIRED',
        message: 'A help search needs a keyword.',
        why: 'The search value is empty.',
        fix: 'Try zw help --search sample.',
      });
    if (action)
      throw new ZaoWuError({
        code: 'ARGUMENT_UNEXPECTED',
        message: 'Help search accepts one optional domain.',
        why: 'Multiple search words belong in one quoted query.',
        fix: 'Use zw help doc --search "document links".',
      });
    if (command && !domain) throw unknownCommandError(command);
    const { help, ...details } = searchHelp(keyword, domain?.name);
    return createHelpResult(help, json, details);
  }
  if (helpQuery && args.length > (domain ? 2 : 1))
    throw new ZaoWuError({
      code: 'ARGUMENT_UNEXPECTED',
      message: 'Too many help topics.',
      why: 'Help accepts a root command or a domain and one action.',
      fix: 'Use zw help, zw help data, or zw help data sample.',
    });
  if (hasFlag(parsed, '--version') || command === 'version') {
    const version = getCliVersion();
    return createResult(
      0,
      json ? JSON.stringify({ schemaVersion: 1, status: 'ok', version }) : version
    );
  }
  if (!command) {
    assertNoMissingOptionValues(parsed.missingValues);
    assertSupportedOptions(parsed, []);
    return createHelpResult(formatHelp(), json);
  }
  const root = command === 'doctor' || command === 'init';
  if (!domain && !root) throw unknownCommandError(command);
  const entry = domain && action ? findDomainCommand(domain, action) : undefined;
  if (domain && action && !entry) throw unknownDomainActionError(command, action);
  if (helpQuery || hasFlag(parsed, '--help')) {
    if (root)
      return createHelpResult(
        command === 'doctor' ? formatDoctorHelp() : formatInitHelp(),
        json,
        commandGuide(command)
      );
    if (domain && entry) {
      const guide = entry.status === 'available' ? commandGuide(command + ':' + action) : {};
      return createHelpResult(formatActionHelp(domain, entry.name), json, {
        domain: command,
        action,
        ...guide,
      });
    }
    if (domain)
      return createHelpResult(formatDomainHelp(domain), json, {
        domain: command,
        commands: domain.commands,
      });
  }
  assertNoMissingOptionValues(parsed.missingValues);
  assertTargetCount(args);
  assertSupportedOptions(parsed, args);
  assertValidOptionValues(parsed, args);
  if (root) return { kind: command };
  if (domain && !entry)
    return createHelpResult(formatDomainHelp(domain), json, {
      domain: command,
      commands: domain.commands,
    });
  if (entry?.status === 'planned')
    throw new ZaoWuError({
      code: 'COMMAND_NOT_IMPLEMENTED',
      message: 'Command not implemented yet: zw ' + command + ' ' + action + '.',
      why: 'This command is planned.',
      fix: 'Use zw help ' + command + ' to find available actions.',
    });
  const handler = getDomainActionHandler(command, action);
  if (!handler)
    throw new ZaoWuError({
      code: 'COMMAND_HANDLER_MISSING',
      message: 'Command handler missing: zw ' + command + ' ' + action + '.',
      why: 'The registered command has no CLI handler.',
      fix: 'Report the missing command handler to the project.',
    });
  return { kind: 'action', handler, args: args.slice(2) };
};
