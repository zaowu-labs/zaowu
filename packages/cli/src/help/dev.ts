import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const devHelp = {
  status: `ZaoWu Dev Status

Usage:
  zw dev status [options]

Description:
  Show Git branch, staged, unstaged, and untracked files.

Options:
${COMMON_HELP}`,
  review: `ZaoWu Dev Review

Usage:
  zw dev review [--staged|--worktree|--base <ref>] [options]

Description:
  Review staged changes by default, falling back to working-tree changes unless a mode is specified. Output includes diff hunk summaries and risk signals.
  Check first highlights up to five locations. Large reviews group repeated advice.
  Use --json for every finding and up to 50 matching lines per local rule and hunk.
  Check JS/TS calls for file writes, process execution and network requests.
  Local checks follow optional calls and Node import aliases visible in the patch.
  Local JS/TS and Python review identifies comparison, fallback, logic and await changes with test suggestions.
  A single guard can flag changes to both its limits and comparison operators.
  Signed decimal limits and exponents are compared by value. Local checks read
  three lines of Git context, then show just the changed ranges.
  AI review checks cited locations against the patch sent to the provider. Large patches are cut at a complete diff line.

Options:
  --strict           Exit 1 on warnings, new caller errors or incomplete caller checks
                     Keep the report on stdout. Use separately from --ai
  --impact           Check changed JS/TS sources and downstream callers\n                     Trace relative imports, path aliases and local packages\n                     Resolve Node file and process calls through local import aliases\n                     Check callers with their selected Node 20 and browser declarations
                     Check direct Python calls including fixed tuple, list and dictionary spreads\n                     Check runtime spreads when every expansion has the same outcome\n                     Show up to 10 skipped call sites and reasons
                     Check indexed fields, tuple positions and read-only writes
                     Check nullable values, optional calls and required returns\n                     Find disjoint comparisons and unreachable switch cases\n                     2048 files total across JS/TS, Python, package.json and tsconfig.json
                     8 MiB per snapshot. Ignores inherited settings and plugins
                     Example: zw dev review --staged --impact (cannot use --ai)
  --public-api       Include --impact and compare nonprivate JS/TS package exports
                     Check removed names, types, values and accepted argument counts\n                     Check parameter and return types against earlier callable signatures\n                     Check values, both directions of type-only changes and generic defaults\n                     Use shared Node 20 and DOM declarations when selected by project metadata
                     Locate shared field declarations and type aliases in both revisions
                     --strict also fails on public API changes and coverage gaps
                     Example: zw dev review --staged --public-api --strict
  --include-untracked
                     With --worktree and --impact or --public-api, read new nonignored sources and project files
                     locally. List other paths by name. Never available for AI review.
  --base <ref>       Compare the common ancestor of a local ref and HEAD to committed HEAD
                     Exclude index and worktree edits. No fetch. Example: zw dev review --base main --impact
  --staged           Review only staged changes
  --worktree         Review only unstaged working-tree changes
  --ai               Use AI assistance to review changes
  --provider <id>    Specify AI provider (e.g. openai, anthropic, ollama, echo)
  --model <name>     Specify AI model hint
  --dry-run          Force preview mode
  --yes              Confirm an AI provider request
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  commit: `ZaoWu Dev Commit

Usage:
  zw dev commit [options]

Description:
  Suggest a structured commit message from staged changes and report staged risk findings without modifying Git state.

Options:
  --ai               Use AI assistance to generate the commit message
  --provider <id>    Specify AI provider (e.g. openai, anthropic, ollama, echo)
  --model <name>     Specify AI model hint
  --dry-run          Force preview mode
  --yes              Confirm an AI provider request
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  sync: `ZaoWu Dev Sync

Usage:
  zw dev sync [--yes] [options]

Description:
  Fetch origin and hard-reset the local branch to the same-named branch on origin.

Options:
  --dry-run          Force preview mode
  --yes              Execute the synchronization immediately, discarding any local divergence
  --discard-local    Required with --yes to discard tracked changes, local commits, or obstructing untracked or ignored paths
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
} satisfies ActionHelp['dev'];
