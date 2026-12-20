import type { AutomationStep } from './contracts.js';
const VARIABLE_PATTERN = /\{\{\s*([A-Za-z0-9_-]+)\s*\}\}/g;

export const getReferencedVariables = (value: string | undefined): string[] =>
  value ? [...value.matchAll(VARIABLE_PATTERN)].map((match) => match[1]) : [];

export const getMissingVariables = (
  step: AutomationStep,
  variables: Record<string, string>
): string[] =>
  [
    ...new Set([
      ...getReferencedVariables(step.message),
      ...getReferencedVariables(step.run),
      ...getReferencedVariables(step.writeFile?.path),
      ...getReferencedVariables(step.writeFile?.content),
    ]),
  ].filter((name) => !Object.hasOwn(variables, name));

export const substituteVariables = (value: string, variables: Record<string, string>): string =>
  value.replace(VARIABLE_PATTERN, (_match, name: string) =>
    Object.hasOwn(variables, name) ? variables[name] : `{{${name}}}`
  );
