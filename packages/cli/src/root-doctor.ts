import type { CliExecutionOptions, CommandRunner } from './types.js';
import type { DoctorResult, DoctorCheck } from './doctor-contracts.js';
import { runSystemCommand } from './system-command.js';
import { checkMacEnvironment, MAC_DOCTOR_PROBES } from './macos-doctor.js';
import { getCliVersion } from './version.js';
import {
  satisfiesMinimumVersion,
  MINIMUM_NODE_VERSION,
  checkCommand,
  checkPnpm,
} from './doctor-tools.js';
import { getConfigCheck, checkAIProvider, checkCommandMatrix } from './doctor-project.js';
import { createOperationPlan } from '@zaowu-labs/core';

export const buildDoctorResult = async (
  options: CliExecutionOptions = {}
): Promise<DoctorResult> => {
  const cwd = options.cwd ?? process.cwd();
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  const run = options.commandRunner ?? runSystemCommand;
  const commandRunner: CommandRunner = (command, args, settings) =>
    run(command, args, { cwd, ...settings });
  const mac =
    (options.platform ?? process.platform) === 'darwin'
      ? await checkMacEnvironment({
          cwd,
          searchPath: process.env.PATH ?? '/usr/bin:/bin',
          architecture: process.arch,
          nodePath: process.execPath,
          runningVersion: getCliVersion(),
          commandRunner,
        })
      : undefined;
  const checks: DoctorCheck[] = [];

  checks.push({
    name: 'Node.js',
    status: satisfiesMinimumVersion(nodeVersion, MINIMUM_NODE_VERSION) ? 'ok' : 'warning',
    version: `v${nodeVersion.replace(/^v/, '')}`,
    fix: satisfiesMinimumVersion(nodeVersion, MINIMUM_NODE_VERSION)
      ? undefined
      : `Install Node.js ${MINIMUM_NODE_VERSION} or newer.`,
  });

  checks.push(
    mac?.gitCheck ??
      checkCommand(
        'Git',
        'git',
        ['--version'],
        'Install Git and make sure it is on PATH.',
        commandRunner
      )
  );
  const pnpm = checkPnpm(commandRunner);
  checks.push({
    ...pnpm,
    required: false,
    details: [pnpm.details, 'optional for CLI use; required for repository development']
      .filter(Boolean)
      .join('; '),
  });

  const config = await getConfigCheck(cwd);
  checks.push(config.check);
  checks.push(
    await checkAIProvider(config.resolvedConfig, config.checkedInvalidConfig ?? false, cwd)
  );
  checks.push(checkCommandMatrix());
  if (mac) checks.push(...mac.checks);

  const nextSteps = checks
    .filter((check) => check.required !== false && check.status !== 'ok' && check.fix)
    .map((check) => check.fix as string);

  return {
    schemaVersion: 1,
    status: checks.some((check) => check.required !== false && check.status !== 'ok')
      ? 'warning'
      : 'ok',
    checks,
    nextSteps,
    operationPlan: createOperationPlan({
      risk: 'low',
      reads: [
        'nearest ZaoWu config path',
        'resolved ZaoWu config',
        'AI provider environment variable presence',
        'command contract registry',
        ...(mac
          ? [
              'PATH executable candidates for git, brew, and zw',
              'ZaoWu package version on PATH',
              'selected Apple developer directory',
            ]
          : []),
      ],
      executes: [
        ...(mac?.gitCheck ? [] : ['git --version']),
        'pnpm --version',
        'corepack pnpm --version',
        ...(mac ? MAC_DOCTOR_PROBES : []),
      ],
      notes: [
        'Doctor runs fixed local diagnostics and does not write files.',
        'Each diagnostic has a five-second timeout. The version probes disable Corepack network access and pnpm version switching.',
      ],
    }),
  };
};

export const formatDoctorHuman = (doctor: DoctorResult): string => {
  const lines = [
    'ZaoWu Doctor',
    '',
    `Status: ${doctor.status === 'ok' ? 'OK' : 'Warning'}`,
    '',
    'Checks:',
  ];

  for (const check of doctor.checks) {
    const parts = [check.status, check.version, check.details].filter(Boolean);
    const suffix = parts.join(' ');
    lines.push(`- ${check.name}: ${suffix}`);
  }

  if (doctor.nextSteps.length > 0) {
    lines.push('', 'Next steps:');

    doctor.nextSteps.forEach((step, index) => {
      lines.push(`${index + 1}. ${step}`);
    });
  }

  if (doctor.checks.some((check) => check.name === 'macOS')) {
    const optionalFixes = doctor.checks.filter((check) => check.required === false && check.fix);
    if (optionalFixes.length > 0) {
      lines.push('', 'Optional setup', ...optionalFixes.map((check) => `- ${check.fix}`));
    }
  }

  return lines.join('\n');
};
