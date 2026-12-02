import { COMMON_HELP } from './option-registry.js';

export const ACTION_HELP: Record<string, Record<string, string>> = {
  ai: {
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
  },
  auto: {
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
  Shell steps remain blocked.

Options:
  --dry-run          Force preview mode
  --yes              Confirm supported non-shell steps
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  },
  config: {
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
  },
  data: {
    inspect: `ZaoWu Data Inspect

Usage:
  zw data inspect <file.csv|file.tsv|file.json|file.xlsx> [options]

Description:
  Inspect rows, columns, and missing values.

Options:
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
    analyze: `ZaoWu Data Analyze

Usage:
  zw data analyze <file.csv|file.tsv|file.json|file.xlsx> [options]

Description:
  Analyze quantities including comma-grouped thousands. Reports precision exclusions.

Options:
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
    clean: `ZaoWu Data Clean

Usage:
  zw data clean <file.csv|file.tsv|file.xlsx> [--output <path>] [--yes] [options]

Description:
  Trim cells, remove empty lines, and preview cleaned output by default.
  Use .csv or .tsv to select the delimiter. Stdout, .txt, and extensionless paths
  use the source delimiter (CSV for XLSX). Use CSV for cells with tabs or newlines.

Options:
  --raw              Print exact converted content for pipes. Write previews use stderr
  --output <path>    Output file path
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --display-values   Read formatted XLSX text (default: stored values)
  --dry-run          Force preview mode
  --yes              Write the cleaned output file
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
    schema: `ZaoWu Data Schema

Usage:
  zw data schema <file.csv|file.tsv|file.json|file.xlsx> [options]

Description:
  Infer a lightweight schema for each column.

Options:
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
    sample: `ZaoWu Data Sample

Usage:
  zw data sample <file.csv|file.tsv|file.json|file.xlsx> [--rows <count>] [options]

Description:
  Show sample rows from supported data files.

Options:
  --rows <count>     Number of rows to return, defaults to 5
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
    sheets: `ZaoWu Data Sheets

Usage:
  zw data sheets <file.csv|file.tsv|file.json|file.xlsx> [options]

Description:
  List available sheets in a spreadsheet workbook.

Options:
${COMMON_HELP}`,
  },
  dev: {
    status: `ZaoWu Dev Status

Usage:
  zw dev status [options]

Description:
  Show Git branch, staged, unstaged, and untracked files.

Options:
${COMMON_HELP}`,
    review: `ZaoWu Dev Review

Usage:
  zw dev review [--staged|--worktree] [options]

Description:
  Review staged changes by default, falling back to working-tree changes unless a mode is specified. Output includes diff hunk summaries and risk signals.
  AI review checks cited locations against the patch sent to the provider. Large patches are cut at a complete diff line.

Options:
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
  },
  doc: {
    summary: `ZaoWu Doc Summary

Usage:
  zw doc summary <file> [options]

Description:
  Summarize locally using the first three prose lines (no model request).

Options:
${COMMON_HELP}`,
    extract: `ZaoWu Doc Extract

Usage:
  zw doc extract <file> [options]

Description:
  Extract headings, links, code block counts, and frontmatter.

Options:
${COMMON_HELP}`,
    convert: `ZaoWu Doc Convert

Usage:
  zw doc convert <file> [--format markdown|text] [--output <path>] [--yes] [options]

Description:
  Convert supported text documents. File writes require --yes.

Options:
  --format <format>  markdown or text
  --raw              Print exact converted content for pipes. Write previews use stderr
  --output <path>    Output file path
  --dry-run          Force preview mode
  --yes              Write the output file
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
    outline: `ZaoWu Doc Outline

Usage:
  zw doc outline <file> [options]

Description:
  Create an outline from Markdown headings.

Options:
${COMMON_HELP}`,
    search: `ZaoWu Doc Search

Usage:
  zw doc search <file> <keyword> [options]

Description:
  Search a supported document for a keyword.

Options:
${COMMON_HELP}`,
  },
  plugin: {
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
  },
  teach: {
    plan: `ZaoWu Teach Plan

Usage:
  zw teach plan <topic-or-file> [options]

Description:
  Create a local plan from a topic or text file. Use ./ to identify an explicit path.

Options:
${COMMON_HELP}`,
    quiz: `ZaoWu Teach Quiz

Usage:
  zw teach quiz <topic-or-file> [options]

Description:
  Create distinct questions from a topic or text file. Missing explicit paths fail.

Options:
  --format <value>   Output format (text or canvas-csv), defaults to text
  --count <number>   Maximum questions (1-20), defaults to 3. Shortfalls are reported
${COMMON_HELP}`,
  },
  web: {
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
  },
};
