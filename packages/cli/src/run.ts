import path from 'node:path';
import { isZaoWuError, ZaoWuError } from '@zaowu-labs/core';
import { getValue, hasFlag, parseArgs, type ParsedArgs } from './args.js';
import { resolveCommand } from './command-routing.js';
import { invocationPreferences, useJsonOutput, renderResult } from './presentation.js';
import { createResult, diagnosticResult } from './output.js';
import { buildDoctorResult, formatDoctorHuman } from './root-doctor.js';
import { handleInit } from './root-init.js';
import { runSystemCommand } from './system-command.js';
import { escapeTerminalText } from './terminal.js';
import type { CliExecutionOptions, CliResult } from './types.js';
export { DOMAIN_DEFINITIONS } from './domains.js';
export { DEFAULT_CONFIG_FILE_NAME } from './root-init.js';

const handleError = (error: unknown, json: boolean): CliResult => {
  const zaowuError = isZaoWuError(error)
    ? error
    : new ZaoWuError({
        code: 'INTERNAL_ERROR',
        message: 'Unexpected internal error.',
        why: 'ZaoWu hit an error that is not yet handled as a user-facing case.',
        fix: 'Report this issue at https://github.com/zaowu-labs/zaowu/issues with the command you ran.',
      });

  // Debug escape hatch: raw stack traces stay hidden by default, but setting
  // ZAOWU_DEBUG surfaces the underlying cause for field diagnosis. JSON output
  // is left untouched so the machine-readable error contract stays stable.
  const debug = Boolean(process.env.ZAOWU_DEBUG?.trim());
  const debugDetails =
    debug && !isZaoWuError(error) && error instanceof Error && error.stack
      ? `\n\nDebug (ZAOWU_DEBUG):\n${error.stack}`
      : '';

  return createResult(
    zaowuError.exitCode,
    '',
    json ? zaowuError.formatJSON() : `${zaowuError.formatHuman()}${debugDetails}`
  );
};

const executeParsedCli = async (
  parsed: ParsedArgs,
  options: CliExecutionOptions
): Promise<CliResult> => {
  const workingDirectory = options.cwd ?? process.cwd();
  const readPreferences = invocationPreferences(workingDirectory);
  let json: boolean | undefined;
  try {
    const cwd = path.resolve(workingDirectory);
    const route = resolveCommand(parsed);
    if ('exitCode' in route) return renderResult(route, hasFlag(parsed, '--json'));
    json = await useJsonOutput(parsed, readPreferences);
    let result: CliResult;
    if (route.kind === 'action') {
      const { onChunk } = options;
      result = await route.handler(route.args, {
        cwd,
        json,
        parsed,
        readPreferences,
        commandRunner: options.commandRunner ?? runSystemCommand,
        expectedPlanFingerprint: getValue(parsed, '--plan-fingerprint'),
        yes: hasFlag(parsed, '--yes') && !hasFlag(parsed, '--dry-run'),
        onChunk: !json && onChunk ? (chunk) => onChunk(escapeTerminalText(chunk)) : undefined,
        signal: options.signal,
        stdin: options.stdin,
      });
    } else if (route.kind === 'doctor') {
      const doctor = await buildDoctorResult(options);
      result = diagnosticResult(
        { parsed, json },
        doctor,
        formatDoctorHuman(doctor),
        doctor.status === 'ok'
      );
    } else result = await handleInit(parsed, options, json);
    return renderResult(result, json);
  } catch (error) {
    json ??= await useJsonOutput(parsed, readPreferences);
    return renderResult(handleError(error, json), json);
  }
};

export const executeCli = (
  args: readonly string[],
  options: CliExecutionOptions = {}
): Promise<CliResult> => executeParsedCli(parseArgs(args), options);

export const runCli = async (args: readonly string[]): Promise<number> => {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const parsed = parseArgs(args);
  const cancellable =
    parsed.positionals[0] === 'ai' || (parsed.positionals[0] === 'dev' && hasFlag(parsed, '--ai'));
  const stdin =
    parsed.positionals[0] === 'ai' && parsed.positionals[1] === 'ask' && hasFlag(parsed, '--stdin')
      ? process.stdin
      : undefined;
  if (cancellable) process.on('SIGINT', cancel);
  let result: CliResult;
  try {
    result = await executeParsedCli(parsed, {
      signal: controller.signal,
      stdin: stdin?.isTTY ? undefined : stdin,
      onChunk: (chunk) => {
        process.stdout.write(chunk);
      },
    });
  } finally {
    if (cancellable) process.removeListener('SIGINT', cancel);
  }

  if (result.stdout) {
    const stdout = result.rawStdout
      ? process.stdout.isTTY
        ? escapeTerminalText(result.stdout)
        : result.stdout
      : `${result.stdout}\n`;
    process.stdout.write(stdout);
  }

  if (result.stderr) {
    process.stderr.write(`${result.stderr}\n`);
  }

  return result.exitCode;
};
