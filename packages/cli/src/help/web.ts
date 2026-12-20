import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const webHelp = {
  inspect: `ZaoWu Web Inspect

Usage:
  zw web inspect <https-url> [--yes] [options]

Description:
  Preview a target by default. Confirmed use performs one HEAD request without following redirects.

Options:
  --dry-run          Force preview mode
  --yes              Perform the network request
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  fetch: `ZaoWu Web Fetch

Usage:
  zw web fetch <https-url> [--yes] [options]

Description:
  Preview a target by default. Confirmed use fetches response text without following redirects.

Options:
  --dry-run          Force preview mode
  --yes              Perform the network request
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
} satisfies ActionHelp['web'];
