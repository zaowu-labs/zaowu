import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const aiHelp = {
  ask: `ZaoWu AI Ask

Usage:
  zw ai ask [prompt] [--file <path> | --stdin] [--provider <id>] [--model <name>] [options]

Description:
  Ask a registered provider with a prompt, a UTF-8 file, or piped UTF-8 text.
  Human answers stream; Ctrl+C cancels. --json returns one complete result.
  Input limit: 200,000 characters. Incomplete streams fail without resending.

Options:
  --file <path>      Include a readable text file as input
  --stdin            Read nonempty UTF-8 text from a pipe or redirection
  --output <path>    Save only a complete answer to a new UTF-8 file; previews first
  --provider <id>    Override project/global preferences; defaults to Echo demo
  --model <name>     Provider model hint
  --dry-run          Force preview mode
  --yes              Confirm network access and/or answer file creation
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}
  --raw              Print only the completed answer to stdout. Previews use stderr

Examples:
  zw doc extract report.md --json | zw ai ask "List next actions" --stdin --provider echo --json
  zw ai ask "List next actions" --file report.md --provider ollama --output actions.md
  zw ai ask "Try saved output" --provider echo --output demo.md --dry-run

Recovery:
  Supply the same piped or redirected text again when confirming a preview.
  Output parents must exist and be writable. Existing files/links are preserved.
  Failed or cancelled generation creates no answer file. Choose a new output path.`,
  providers: `ZaoWu AI Providers

Usage:
  zw ai providers [--provider <id>] [options]

Description:
  List registered providers and show whether required configuration is present.

Options:
  --provider <id>    Validate one provider in detail
${COMMON_HELP}`,
} satisfies ActionHelp['ai'];
