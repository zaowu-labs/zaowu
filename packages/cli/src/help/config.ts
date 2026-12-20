import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const configHelp = {
  show: `ZaoWu Config Show

Usage:
  zw config show [options]

Description:
  Show the resolved ZaoWu configuration.

Options:
${COMMON_HELP}`,
  path: `ZaoWu Config Path

Usage:
  zw config path [options]

Description:
  Print the resolved configuration file path.

Options:
${COMMON_HELP}`,
  validate: `ZaoWu Config Validate

Usage:
  zw config validate [options]

Description:
  Parse and validate the resolved configuration file.

Options:
  --strict           Exit 1 for a diagnostic warning. The report stays on stdout
${COMMON_HELP}`,
  get: `ZaoWu Config Get

Usage:
  zw config get <key> [options]

Description:
  Read one supported key, such as project.name or ai.provider.

Options:
${COMMON_HELP}`,
  set: `ZaoWu Config Set

Usage:
  zw config set <key> <value> [--yes] [options]

Description:
  Preview or write one supported configuration key. Secret-like keys are rejected.

Options:
  --dry-run          Force preview mode
  --yes              Write the updated config file
  --global           Write the user-level config instead of the project config
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  migrate: `ZaoWu Config Migrate

Usage:
  zw config migrate [--yes] [options]

Description:
  Preview or apply safe migrations to the current config file.

Options:
  --dry-run          Force preview mode
  --yes              Write the migrated config file
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
} satisfies ActionHelp['config'];
