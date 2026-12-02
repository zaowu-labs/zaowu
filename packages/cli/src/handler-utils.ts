import path from 'node:path';
/**
 * Shared utilities used across all domain handler modules.
 *
 * Extracted from the original monolithic domain-handlers.ts to enable
 * per-domain handler files while sharing common helper logic.
 */

import {
  resolveAIModel,
  resolveAIProviderNetworkTarget,
  validateAIProviderConfig,
  type AIProviderDescriptor,
} from '@zaowu-labs/ai';
import { loadOptionalResolvedConfig } from '@zaowu-labs/config';
import {
  assertOperationPlanFingerprint as assertOperationPlanFingerprintFromCore,
  createContentOperationSubjects,
  createOperationPlan,
  hashOperationContent,
  prepareExclusiveOutputPath,
  ZaoWuError,
  type OperationPlan,
} from '@zaowu-labs/core';
import { getValue, hasFlag, type ParsedArgs } from './args.js';
export { formatCommandLine as formatConfirmCommand, formatConfirmation } from './command-line.js';
import { createResult, stringifyJSON } from './output.js';
import type { CliExecutionOptions, CliResult, CommandRunner } from './types.js';

export {
  createContentOperationSubjects,
  createOperationPlan,
  hashOperationContent,
  ZaoWuError,
  type OperationPlan,
};
export { getValue, hasFlag };

// Note: `--dry-run` is deliberately absent here. It is fully absorbed at the
// dispatch layer (`run.ts` computes `yes = --yes && !--dry-run`), so handlers
// only ever branch on `yes` — a second notion of preview mode must not exist.
export interface DomainHandlerContext {
  cwd: string;
  readPreferences?: () => ReturnType<typeof loadOptionalResolvedConfig>;
  json: boolean;
  expectedPlanFingerprint?: string;
  yes: boolean;
  parsed: ParsedArgs;
  commandRunner: CommandRunner;
  onChunk?: (chunk: string) => void;
  signal?: AbortSignal;
  stdin?: CliExecutionOptions['stdin'];
}

export type DomainActionHandler = (
  args: readonly string[],
  context: DomainHandlerContext
) => Promise<CliResult>;

export interface ResolvedAiProvider {
  providerId: string;
  requestedModel?: string;
  provider: AIProviderDescriptor;
  resolvedModel: string;
  networkTarget?: string;
}

/**
 * Resolves the AI provider for a command: explicit `--provider` first, then
 * `ai.provider` from the resolved project config, then the default provider.
 * Shared by every AI-driven command so `zw ai ask`, `zw dev --ai`, and
 * `zw doctor` cannot disagree about which provider a project is configured
 * to use.
 */
export const resolveAiProvider = async (
  context: DomainHandlerContext
): Promise<ResolvedAiProvider> => {
  let providerId = getValue(context.parsed, '--provider');

  if (!providerId) {
    const config = await (context.readPreferences?.() ?? loadOptionalResolvedConfig(context.cwd));
    providerId = config?.config.ai.provider ?? undefined;
  }

  const requestedModel = getValue(context.parsed, '--model');
  const provider = validateAIProviderConfig(providerId).provider;

  return {
    providerId: provider.id,
    requestedModel,
    provider,
    resolvedModel: resolveAIModel(provider, { model: requestedModel }),
    networkTarget: provider.network ? resolveAIProviderNetworkTarget(provider.id) : undefined,
  };
};

export const providerSetupHint = (provider: AIProviderDescriptor): string[] =>
  provider.configured
    ? []
    : [`Before confirming, set ${provider.requiredEnv.join(', ')} in your environment.`];

export const resolveFileTarget = (
  context: Pick<DomainHandlerContext, 'cwd'>,
  target: string
): string => path.resolve(context.cwd, target);

export const resolveExportTarget = async (
  context: DomainHandlerContext,
  domain: 'data' | 'doc'
): Promise<string | undefined> => {
  const target = getValue(context.parsed, '--output');
  if (!target) return undefined;
  return prepareExclusiveOutputPath(resolveFileTarget(context, target), {
    exists: {
      code: domain === 'doc' ? 'DOCUMENT_OUTPUT_CONFLICT' : 'DATA_OUTPUT_CONFLICT',
      message: 'Output path already exists.',
      why: `The requested destination \`${target}\` already has a file, directory, or link.`,
      fix: 'Choose a new --output filename.',
    },
    failed: {
      code: domain === 'doc' ? 'DOCUMENT_WRITE_FAILED' : 'DATA_WRITE_FAILED',
      message: 'Could not prepare the output file.',
      why: `The parent of \`${target}\` must be an existing, writable directory.`,
      fix: 'Check the output directory and permissions, then preview again.',
    },
  });
};

export const requireTarget = (args: readonly string[], command: string): string => {
  const target = args[0];

  if (!target) {
    throw new ZaoWuError({
      code: 'TARGET_REQUIRED',
      message: 'Target is required.',
      why: `\`${command}\` needs a target argument.`,
      fix: `Run \`${command} --help\` to see the expected usage.`,
    });
  }

  return target;
};

export const requireSecondTarget = (
  args: readonly string[],
  command: string,
  name: string
): string => {
  const target = args[1];

  if (!target) {
    throw new ZaoWuError({
      code: 'TARGET_REQUIRED',
      message: `${name} is required.`,
      why: `\`${command}\` needs ${name} as its second argument.`,
      fix: `Run \`${command} --help\` to see the expected usage.`,
    });
  }

  return target;
};

export const result = (
  context: DomainHandlerContext,
  payload: unknown,
  human: string | (() => string)
): CliResult =>
  createResult(
    0,
    context.json ? stringifyJSON(payload) : typeof human === 'function' ? human() : human
  );

export const rawResult = (content: string): CliResult => ({
  ...createResult(0, content),
  rawStdout: true,
});

export const formatObject = (value: unknown): string => JSON.stringify(value, null, 2);

export const withOperationPlan = <T extends object>(
  payload: T,
  operationPlan: OperationPlan
): T & { operationPlan: OperationPlan } => ({
  ...payload,
  operationPlan,
});

// Thin adapter so handler code can keep using the (context, plan) call
// style while delegating to the shared core implementation.
export const assertOperationPlanFingerprint = (
  context: DomainHandlerContext,
  operationPlan: OperationPlan
): void => {
  assertOperationPlanFingerprintFromCore(
    context.expectedPlanFingerprint,
    operationPlan,
    context.yes,
    ZaoWuError
  );
};

export const formatList = (items: readonly string[]): string =>
  items.length > 0 ? items.map((item) => `- ${item}`).join('\n') : '- none';

export const formatLabeledList = (label: string, items: readonly string[] | undefined): string =>
  items && items.length > 0
    ? [`${label}:`, ...items.map((item) => `- ${item}`)].join('\n')
    : `${label}: none`;

export const formatCounts = (items: Record<string, number>): string => {
  const lines = Object.entries(items)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `- ${name}: ${count}`);

  return lines.length > 0 ? lines.join('\n') : '- none';
};

export const formatPolicy = (policy: {
  shell: string;
  fileWrites: string;
  network: string;
}): string =>
  [
    `- shell: ${policy.shell}`,
    `- fileWrites: ${policy.fileWrites}`,
    `- network: ${policy.network}`,
  ].join('\n');

export const formatSandbox = (sandbox: {
  root: string;
  workflowDirectory?: string;
  shellCommands: string;
  fileWrites: string;
  network: string;
}): string =>
  [
    `- root: ${sandbox.root}`,
    ...(sandbox.workflowDirectory ? [`- workflowDirectory: ${sandbox.workflowDirectory}`] : []),
    `- shellCommands: ${sandbox.shellCommands}`,
    `- fileWrites: ${sandbox.fileWrites}`,
    `- network: ${sandbox.network}`,
  ].join('\n');

export const formatFinding = (finding: {
  origin?: string;
  severity: string;
  priority?: string;
  category?: string;
  title: string;
  detail: string;
  filePath?: string;
  hunkHeader?: string;
  line?: number;
}): string => {
  const fileLocation =
    finding.filePath && finding.line !== undefined
      ? `${finding.filePath}:${finding.line}`
      : finding.filePath;
  const location = [fileLocation, finding.hunkHeader].filter(Boolean).join(' ');
  const risk = [finding.severity, finding.priority, finding.category].filter(Boolean).join('/');

  return `- ${risk}${finding.origin ? `/${finding.origin}` : ''}: ${finding.title}${location ? ` (${location})` : ''} - ${finding.detail}`;
};

export const formatOperationPlan = (plan: OperationPlan): string => {
  const sections: Array<[string, readonly string[]]> = [
    ['Subjects', plan.subjects],
    ['Read', plan.reads],
    ['Write', plan.writes],
    ['Delete', plan.deletes],
    ['Execute', plan.executes],
    ['Network', plan.network],
    ['Secrets', plan.secrets],
    ['Notes', plan.notes],
  ];
  const empty = sections.filter(([, values]) => values.length === 0).map(([label]) => label);
  return [
    'Operation plan:',
    `Risk: ${plan.risk}`,
    `Confirmation required: ${plan.confirmationRequired ? 'yes' : 'no'}`,
    `Fingerprint: ${plan.fingerprint}`,
    ...(plan.confirmationRequired
      ? [`Base confirmation flags: --yes --plan-fingerprint ${plan.fingerprint}`]
      : []),
    ...sections
      .filter(([, values]) => values.length > 0)
      .flatMap(([label, values]) => [`${label}:`, formatList(values)]),
    ...(empty.length ? [`No targets: ${empty.join(', ')}.`] : []),
  ].join('\n');
};

export const parsePositiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};
