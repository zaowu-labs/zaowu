import path from 'node:path';
import { isZaoWuError, ZaoWuError } from '@zaowu-labs/core';
import { getValue, hasFlag, parseArgs, type ParsedArgs } from './args.js';
import { isStandaloneVersion, versionResult } from './version.js';
import { invocationPreferences, useJsonOutput, renderResult } from './presentation.js';
import { createResult, diagnosticResult } from './output.js';
import { runSystemCommand } from './system-command.js';
import { outputTransport } from './output-transport.js';
import { escapeTerminalText } from './terminal.js';
import type { CliExecutionOptions, CliResult } from './types.js';
export { DEFAULT_CONFIG_FILE_NAME } from './constants.js';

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
  options: CliExecutionOptions,
  writeReport?: (chunk: string) => Promise<void>
) => {
  const rendered = (result: CliResult, json: boolean) => ({
    result: renderResult(result, json),
    json,
  });
  const workingDirectory = options.cwd ?? process.cwd();
  const readPreferences = invocationPreferences(workingDirectory);
  let json: boolean | undefined;
  try {
    const cwd = path.resolve(workingDirectory);
    if (isStandaloneVersion(parsed))
      return rendered(versionResult(hasFlag(parsed, '--json')), hasFlag(parsed, '--json'));
    const { resolveCommand } = await import('./command-routing.js');
    const route = resolveCommand(parsed);
    if ('exitCode' in route) return rendered(route, hasFlag(parsed, '--json'));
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
        onJsonl: options.onJsonl,
        writeReport,
        onChunk: !json && onChunk ? (chunk) => onChunk(escapeTerminalText(chunk)) : undefined,
        signal: options.signal,
        stdin: options.stdin,
      });
    } else if (route.kind === 'doctor') {
      const { buildDoctorResult, formatDoctorHuman } = await import('./root-doctor.js');
      const doctor = await buildDoctorResult(options);
      result = diagnosticResult(
        { parsed, json },
        doctor,
        formatDoctorHuman(doctor),
        doctor.status === 'ok'
      );
    } else {
      const { handleInit } = await import('./root-init.js');
      result = await handleInit(parsed, options, json);
    }
    return rendered(result, json);
  } catch (error) {
    json ??= await useJsonOutput(parsed, readPreferences);
    return rendered(handleError(error, json), json);
  }
};

export const executeCli = async (
  args: readonly string[],
  options: CliExecutionOptions = {}
): Promise<CliResult> => (await executeParsedCli(parseArgs(args), options)).result;

export const runCli = async (args: readonly string[]): Promise<number> => {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const parsed = parseArgs(args);
  const cancellable =
    parsed.positionals[0] === 'ai' || (parsed.positionals[0] === 'dev' && hasFlag(parsed, '--ai'));
  const stdin =
    hasFlag(parsed, '--stdin') &&
    ((parsed.positionals[0] === 'ai' && parsed.positionals[1] === 'ask') ||
      (parsed.positionals[0] === 'data' && parsed.positionals[1] === 'analyze'))
      ? process.stdin
      : undefined;
  const output = outputTransport(process.stdout, process.stderr);
  if (cancellable) process.on('SIGINT', cancel);
  try {
    const { result, json } = await executeParsedCli(
      parsed,
      {
        signal: controller.signal,
        stdin: stdin?.isTTY ? undefined : stdin,
        onJsonl: output.writeReport,
        onChunk: output.onChunk,
      },
      output.writeReport
    );
    return await output.finish(result, json);
  } finally {
    if (cancellable) process.removeListener('SIGINT', cancel);
  }
};
