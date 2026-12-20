import path from 'node:path';
import { ZaoWuError, stripUtf8Bom } from '@zaowu-labs/core';
import type { AutomationStep, ParsedAutomationWorkflow, AutomationWorkflow } from './contracts.js';
import { parseWorkflowVersion, parseExecutionPolicy } from './policy.js';
import YAML from 'yaml';

const getWorkflowFormat = (filePath: string): 'json' | 'yaml' => {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === '.json') {
    return 'json';
  }

  if (extension === '.yml' || extension === '.yaml') {
    return 'yaml';
  }

  throw new ZaoWuError({
    code: 'WORKFLOW_FORMAT_UNSUPPORTED',
    message: 'Workflow format is not supported yet.',
    why: `ZaoWu can read JSON and YAML workflow files. It cannot parse \`${extension || 'unknown'}\` files as workflows.`,
    fix: 'Use a workflow file ending in `.json`, `.yml`, or `.yaml`.',
  });
};

const workflowParseError = (why: string, fix: string): ZaoWuError =>
  new ZaoWuError({
    code: 'WORKFLOW_PARSE_FAILED',
    message: 'Could not parse workflow.',
    why,
    fix,
  });

type VariableKey = 'vars' | 'variables';

const parseVariableMap = (key: VariableKey, value: unknown): Record<string, string> | undefined => {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw workflowParseError(
      `Workflow field \`${key}\` must be a variable map.`,
      `Give \`${key}\` an object with string, number, or boolean values, or omit the field.`
    );
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
        throw workflowParseError(
          `Variable \`${key}\` must be a string, number, or boolean.`,
          'Provide a scalar value for each workflow variable, then validate again.'
        );
      }
      return [key, String(item)];
    })
  );
};

const parseWorkflowVariables = (
  input: Partial<Record<VariableKey, unknown>>,
  preferred: VariableKey
): Record<string, string> => {
  const vars = parseVariableMap('vars', input.vars);
  const variables = parseVariableMap('variables', input.variables);
  return (preferred === 'vars' ? (vars ?? variables) : (variables ?? vars)) ?? {};
};

const parseWriteFile = (value: unknown, index: number): AutomationStep['writeFile'] => {
  if (value === undefined) return undefined;
  if (
    value &&
    typeof value === 'object' &&
    'path' in value &&
    'content' in value &&
    typeof value.path === 'string' &&
    typeof value.content === 'string'
  ) {
    return { path: value.path, content: value.content };
  }
  throw workflowParseError(
    `Step ${index + 1} must provide a text path and content for writeFile.`,
    'Set writeFile.path to a relative file name and writeFile.content to text. Use an empty string to create an empty file.'
  );
};

const parseWorkflowJson = (content: string): ParsedAutomationWorkflow => {
  let parsed: Partial<AutomationWorkflow>;

  try {
    parsed = JSON.parse(content) as Partial<AutomationWorkflow>;
  } catch (error) {
    const detail = error instanceof SyntaxError ? `: ${error.message}` : '';
    throw workflowParseError(
      `Workflow content is not valid JSON${detail}.`,
      'Verify the JSON syntax and run `zw auto validate` again.'
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw workflowParseError(
      'Workflow content must be a JSON object.',
      'Use an object with name, version, and steps, then validate again.'
    );
  const version = parseWorkflowVersion(parsed.version);
  const { policy, permissionWarnings } = parseExecutionPolicy(parsed.permissions);
  const variables = parseWorkflowVariables(parsed, 'variables');

  return {
    ...version,
    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'workflow',
    variables,
    permissions: policy,
    permissionWarnings,
    steps: Array.isArray(parsed.steps)
      ? parsed.steps.map((step, index): AutomationStep => {
          if (!step || typeof step !== 'object') {
            return { name: '' };
          }

          const stepObj = step as unknown as Record<string, unknown>;
          const writeFile = parseWriteFile(stepObj.writeFile, index);

          return {
            name: typeof stepObj.name === 'string' ? stepObj.name : '',
            ...(typeof stepObj.message === 'string' ? { message: stepObj.message } : {}),
            ...(typeof stepObj.run === 'string' ? { run: stepObj.run } : {}),
            ...(writeFile ? { writeFile } : {}),
          };
        })
      : [],
  };
};

/**
 * YAML workflow parsing is intentionally schema-shaped even though it now uses
 * a real parser. The foundation runtime normalizes only the fields it supports
 * and reports unsupported or unsafe behavior through warnings and operation
 * plans instead of executing arbitrary YAML-driven actions.
 */
const parseWorkflowYaml = (content: string): ParsedAutomationWorkflow => {
  let parsedRaw: unknown;
  try {
    parsedRaw = YAML.parse(content);
  } catch (error) {
    throw workflowParseError(
      error instanceof Error ? error.message : 'The YAML parser rejected the file.',
      'Fix the YAML syntax and run `zw auto validate` again.'
    );
  }

  if (parsedRaw === null || parsedRaw === undefined) {
    parsedRaw = {};
  } else if (typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    throw workflowParseError(
      'Workflow content is not a YAML object.',
      'Verify the workflow format and run `zw auto validate` again.'
    );
  }

  const parsed = parsedRaw as Record<string, unknown>;

  const version = parseWorkflowVersion(parsed.version);
  const name = typeof parsed.name === 'string' && parsed.name ? parsed.name.trim() : 'workflow';

  const variables = parseWorkflowVariables(parsed, 'vars');

  const { policy, permissionWarnings } = parseExecutionPolicy(parsed.permissions);

  const steps: AutomationStep[] = [];
  if (Array.isArray(parsed.steps)) {
    for (const [index, step] of parsed.steps.entries()) {
      if (step && typeof step === 'object') {
        const stepObj = step as Record<string, unknown>;
        const stepName =
          typeof stepObj.name === 'string' && stepObj.name ? stepObj.name.trim() : '';
        const stepMessage =
          typeof stepObj.message === 'string' ? stepObj.message.trim() : undefined;
        const stepRun = typeof stepObj.run === 'string' ? stepObj.run.trim() : undefined;
        const stepWriteFile = parseWriteFile(stepObj.writeFile, index);

        steps.push({
          name: stepName,
          ...(stepMessage !== undefined ? { message: stepMessage } : {}),
          ...(stepRun !== undefined ? { run: stepRun } : {}),
          ...(stepWriteFile !== undefined ? { writeFile: stepWriteFile } : {}),
        });
      }
    }
  }

  return {
    ...version,
    name,
    variables,
    permissions: policy,
    permissionWarnings,
    steps,
  };
};

export const parseWorkflow = (content: string, filePath: string): ParsedAutomationWorkflow => {
  const normalizedContent = stripUtf8Bom(content);
  const format = getWorkflowFormat(filePath);

  try {
    return format === 'json'
      ? parseWorkflowJson(normalizedContent)
      : parseWorkflowYaml(normalizedContent);
  } catch (error) {
    if (error instanceof ZaoWuError) {
      throw error;
    }

    throw workflowParseError(
      'ZaoWu supports simple JSON and YAML workflow files in this first version.',
      'Use `name` and `steps` with `message` steps, then run `zw auto validate` again.'
    );
  }
};

export const stripWorkflowMetadata = (workflow: ParsedAutomationWorkflow): AutomationWorkflow => ({
  version: workflow.version,
  name: workflow.name,
  variables: workflow.variables,
  permissions: workflow.permissions,
  steps: workflow.steps,
});
