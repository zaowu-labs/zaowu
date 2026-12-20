import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const autoHelp = {
  validate: `ZaoWu Auto Validate

Usage:
  zw auto validate <workflow.json|workflow.yml|workflow.yaml> [options]

Description:
  Validate a JSON or YAML workflow without running it.

Options:
  --strict           Exit 1 for a diagnostic warning. The report stays on stdout
${COMMON_HELP}`,
  plan: `ZaoWu Auto Plan

Usage:
  zw auto plan <workflow.json|workflow.yml|workflow.yaml> [options]

Description:
  Show the dry execution plan, permissions, variable substitution, blocked steps, and warnings.

Options:
  --strict           Exit 1 for warnings or blocked steps. The report stays on stdout
${COMMON_HELP}`,
  run: `ZaoWu Auto Run

Usage:
  zw auto run <workflow.json|workflow.yml|workflow.yaml> [--yes] [options]

Description:
  Preview a workflow by default. Confirmed runs support messages and bounded file creation.
  Shell steps remain blocked. If execution stops, keep completed files.
  Inspect step results (error.receipts in JSON) and preview only remaining steps.

Options:
  --dry-run          Force preview mode
  --yes              Confirm supported non-shell steps
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
} satisfies ActionHelp['auto'];
