import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const pluginHelp = {
  list: `ZaoWu Plugin List

Usage:
  zw plugin list [options]

Description:
  List locally installed plugin manifests.

Options:
${COMMON_HELP}`,
  install: `ZaoWu Plugin Install

Usage:
  zw plugin install <id> [--source <path-or-id>] [--yes] [options]

Description:
  Preview or install a local plugin manifest entry.

Options:
  --source <value>   Plugin source id or local directory
  --dry-run          Force preview mode
  --yes              Write the local plugin manifest
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  remove: `ZaoWu Plugin Remove

Usage:
  zw plugin remove <id> [--yes] [options]

Description:
  Preview or remove a local plugin manifest.

Options:
  --dry-run          Force preview mode
  --yes              Remove the local plugin manifest
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  validate: `ZaoWu Plugin Validate

Usage:
  zw plugin validate <id-or-path> [options]

Description:
  Validate a plugin id, zaowu.plugin.json, plugin.json, or local source directory.

Options:
  --strict           Exit 1 for a diagnostic warning. The report stays on stdout
${COMMON_HELP}`,
} satisfies ActionHelp['plugin'];
