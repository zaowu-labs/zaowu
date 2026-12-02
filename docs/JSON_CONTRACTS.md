# ZaoWu JSON Contracts

ZaoWu human output can improve freely when it stays readable. JSON output is a
machine-facing contract and should change more carefully.

## Rules

- Public JSON results should include `schemaVersion` when their shape is meant
  to be consumed by automation.
- Additive fields are allowed within the same schema version.
- Removing fields, renaming fields, or changing field meanings requires a new
  schema version and updated docs/tests.
- Expected errors stay stack-free and use the shared error shape:

```json
{
  "error": {
    "code": "TARGET_REQUIRED",
    "message": "Target is required.",
    "why": "`zw auto plan` needs a target argument.",
    "fix": "Run `zw auto plan --help` to see the expected usage.",
    "exitCode": 1
  }
}
```

Read-only CI checks can opt into `--strict` on `doctor`, `config validate`,
`plugin validate`, `auto validate`, and `auto plan`. A completed strict report
adds `strictPassed` on stdout. False yields exit code 1. A command error that
prevents a report still uses the standard stderr envelope. Workflow planning
can succeed with blocked steps, in which case `status` is `ok` and
`strictPassed` is false.

XLSX table results from inspect, analyze, schema, sample and clean include
`sheetName` and `cellMode` (`stored` by default, `display` with
`--display-values`). CSV, TSV and JSON omit these workbook fields.

## Current Versioned Results

### Expected Error JSON

Schema file: `schemas/zaowu.command.error.schema.json`.

Expected command errors use a shared envelope:

```json
{
  "error": {
    "code": "TARGET_REQUIRED",
    "message": "Target is required.",
    "why": "`zw auto plan` needs a target argument.",
    "fix": "Run `zw auto plan --help` to see the expected usage.",
    "exitCode": 1
  }
}
```

The error code enum must stay synchronized with
`packages/core/src/error-codes.ts`. Expected error JSON is written to stderr and
must not include stack traces or extra fields.
Options that require a value, such as `--output`, return
`OPTION_VALUE_REQUIRED` instead of being silently ignored.
Options with constrained values, such as `--format`, `--rows`, and `--count`,
return `OPTION_VALUE_INVALID` when the value cannot be accepted safely.
Options that are not supported by the selected command return
`OPTION_UNSUPPORTED` instead of being silently ignored.
Boolean flags with an assigned value return `OPTION_VALUE_INVALID`, including
`--yes=false`. Extra positional targets return `ARGUMENT_UNEXPECTED` before
execution; variadic prompts and teaching text remain supported.

### Root Help And Version JSON

Current result schema: `schemaVersion: 1`.

Schema files:

- `schemas/zaowu.command.help.schema.json`
- `schemas/zaowu.command.version.schema.json`

Help JSON keeps a stable envelope around the rendered help text. Version JSON
returns the CLI version without changing the human `zw --version` output.
`zw help <domain> [action]` returns the same envelope, domain/action metadata,
and help text as the corresponding `--help` query. `-h` and `-V` are aliases;
literal text following `--` is not interpreted as an alias.

`zw help --search <keyword> --json` returns `query` and an ordered `matches` array. A search scoped with `zw help <domain> --search <keyword>` also includes `domain`. An empty match array is a successful search. Each match supplies `command`, `summary`, `summaryZh`, `example`, `helpCommand` and `options`. Action help exposes the same example and supported options.

For command execution, `defaults.output: json` selects the existing JSON result and error envelopes. Explicit `--human`, `--json` and supported `--raw` modes are mutually exclusive. A quiz with an explicit format uses its export format unless `--json` requests the envelope or `--human` requests the readable report. Help and version use JSON only on an explicit `--json` request.

`zw data sample --json` includes `columns` in source order, including for a header-only table. Read `rows` by those names to preserve order when headers look like integers.

### `zw init --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.init.schema.json`.

Stable fields:

- `status`
- `dryRun`, `wouldCreate`, and `content` for preview output
- `created` for confirmed creation output
- `operationPlan`

`zw init` previews by default. The preview JSON reports the file path and
content that would be written, with `operationPlan.confirmationRequired: true`.
The confirmed `--yes` JSON reports the created file and sets the operation plan
confirmation flag to `false`.

Every operation plan includes `subjects`, `fingerprintAlgorithm`, and
`fingerprint`. The fingerprint is stable across preview and confirmation when
the planned subject, reads, writes, deletes, execution, network, secrets, notes,
and risk are unchanged. Automation can pass
`--plan-fingerprint <operationPlan.fingerprint>` with `--yes` to reject stale or
changed plans before any sensitive work is performed.

For commands that generate content for a file write, CLI operation-plan
`subjects` include `content-sha256:<hash>` and `content-length:<characters>`.
This binds the preview fingerprint to the actual content ZaoWu plans to write,
not only to the target path. Plugin installation instead binds its id and resolved
source; its timestamp is generated at confirmation and disclosed in plan notes.

CLI file input/output paths resolve against its working directory and are absolute
in file results and operation plans. A confirmation from a different directory or
an older relative-path plan requires a new preview. Configuration plans also bind
the exact original input digest, including comments, so migrations cannot silently
discard edits after preview. JSON keys and schema version remain unchanged.

### `zw doctor --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.doctor.schema.json`.

Stable fields:

- `status`
- `checks`
- `nextSteps`
- `operationPlan`

`checks` reports fixed setup diagnostics for Node.js, Git, pnpm, and config
discovery. The pnpm check may be satisfied by either `pnpm --version` or
`corepack pnpm --version`; the command-level `operationPlan` discloses both
diagnostic commands because `doctor` is read-only but still runs shell checks.
The pnpm check includes additive `required: false` metadata: its actual status
and fix remain available, but optional repository tools do not cause an overall
warning or appear in mandatory `nextSteps`. Provider checks use the same optional
project/global preferences as AI commands.
The operation plan also discloses the five-second diagnostic timeout and disabled
Corepack network access, prompts, and project auto-pinning.

On macOS, `checks` can additionally include `macOS`, `Homebrew`, and `zw on PATH`.
These are optional checks. `operationPlan` reports the fixed Apple probes and
filesystem reads used for those diagnostics. If Apple's Git stub lacks developer
tools, the plan omits the Git version invocation and the `Git` check carries a fix.

### `zw config validate --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.config-validate.schema.json`.

Stable fields:

- `status`
- `filePath`
- `config`
- `warnings`

`config` uses the same `schemas/zaowu.config.schema.json` definition as
user-authored config files, so command-output validation and editor-facing
config validation stay aligned.

### `zw config set --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.config-set.schema.json`.

Stable fields:

- `status`
- `filePath`
- `key`
- `oldValue`
- `newValue`
- `content`
- `wroteFile`
- `operationPlan` when routed through the CLI

`zw config set` previews by default and writes only with `--yes`. The CLI
operation plan exposes the target config file and whether confirmation is still
required. It also binds the previewed config content through
`content-sha256`/`content-length` subjects.

### `zw config migrate --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.config-migrate.schema.json`.

Stable fields:

- `status`
- `filePath`
- `fromVersion`
- `toVersion`
- `changed`
- `content`
- `wroteFile`
- `operationPlan` when routed through the CLI

`zw config migrate` previews rewrites when a legacy config needs canonicalizing.
The preview contains effective values, including inherited preferences. Single-key edits preserve other absent fields. Strict validation reports invalid declared values and unknown keys with the source path.
If the config is already canonical, it returns `status: "ok"` and no write is
planned. When a rewrite is planned, the CLI operation plan binds the canonical
content through `content-sha256`/`content-length` subjects.

### Config Read Commands

Current result schema: `schemaVersion: 1`.

Schema files:

- `schemas/zaowu.command.config-path.schema.json`
- `schemas/zaowu.command.config-show.schema.json`
- `schemas/zaowu.command.config-get.schema.json`

`config path` returns the resolved path, `config show` returns the resolved
public config, and `config get` returns one supported key and value. Secrets are
not supported config keys.

### `zw ai ask --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.ai-ask.schema.json`.

Stable fields:

- `status`
- `provider`
- `model`
- `endpoint`
- `input`
- `output`
- `usage`
- `validation` for preview output
- `operationPlan` when routed through the CLI

The local echo provider can return `status: "ok"` without network access.
HTTP-backed providers, including Ollama, preview by default and return
`status: "preview"` with `output: null` until the user confirms with `--yes`.
`endpoint` is the resolved HTTP URL for network-backed providers and `null` for
local providers. `usage` is either `null` or a normalized token object with
`inputTokens`, `outputTokens`, and `totalTokens` when a provider returns token
usage. Operation plans disclose the same resolved endpoint. For provider-backed
requests, `model` and the `operationPlan.subjects` model entry use the same
resolved value: explicit `--model`, then provider-specific environment defaults
such as `OPENAI_MODEL`, then the provider default.

With `--stdin`, `input.source` is `stdin` or `prompt+stdin`, and
`input.stdinCharacters` counts the UTF-8 text after decoding. `combinedCharacters`
also includes the prompt and input label. The `operationPlan.reads` list names
standard input. Previews expose counts and the content-bound fingerprint.

### `zw ai providers --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.ai-providers.schema.json`.

Stable fields:

- `status`
- `providers`
- `validation` when `--provider` targets one provider

Provider entries report whether a provider uses network access, whether it is
configured from environment variables, and which environment variables are
required. Secrets are never returned.

### `zw dev commit --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.dev-commit.schema.json`.

Stable fields:

- `status`
- `source`
- `summary`
- `suggestion`
- `message`
- `findings`
- `recommendedChecks`
- `operationPlan` when routed through the CLI

`zw dev commit` reads staged changes only and does not modify Git state. The
suggested message is deterministic in the foundation version. `message` is kept
as the copyable commit title, while `suggestion` exposes the inferred type,
scope, subject, title, and suggested body lines. `findings` reuses the dev
review finding shape for staged commit risks such as missing package tests,
generated artifacts, secret-like literals, destructive Git commands, and shell
execution.

### `zw dev review --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.dev-review.schema.json`.

Stable fields:

- `status`
- `source`
- `summary`
- `diffHunks`
- `findings`
- `recommendedChecks`
- `operationPlan` when routed through the CLI

`diffHunks` intentionally reports only file path, hunk header, new-file
`startLine`/`endLine`, and line counts. It does not expose raw diff text by
default.
Each finding includes `severity`, `priority`, `category`, `title`, and `detail`;
optional `filePath`, `line`, and `hunkHeader` fields locate hunk-level risks.
For `origin: "ai"` findings, location fields use only the patch sent to the
provider, including its context lines and hunk headers. The local `diffHunks`
summary uses zero-context Git hunks, so its headers can differ. Unverified
location fields are omitted, and `detail` explains the omission.

### `zw dev status --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.dev-status.schema.json`.

Stable fields:

- `status`
- `branch`
- `clean`
- `staged`
- `unstaged`
- `untracked`
- `ahead`
- `behind`
- `operationPlan` when routed through the CLI

`staged`, `unstaged`, and `untracked` use repository-root-relative paths,
including when the command runs in a subdirectory. Before the first commit,
`branch` reports the name of the initial branch.

### `zw dev sync --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.dev-sync.schema.json`.

Sync previews by default. Its operation plan lists `git fetch origin +refs/heads/<branch>:refs/remotes/origin/<branch>`,
`git reset --hard <verified-origin-commit>`, and network access to the origin remote.
Confirmed results keep the same fingerprint and set
`confirmationRequired: false`.
If tracked changes or local commits ahead of `origin/<branch>` exist, `--yes`
alone returns `GIT_SYNC_DISCARD_CONFIRMATION_REQUIRED`; execution also requires
`--discard-local`. Obstructing untracked or ignored paths require the same
acknowledgement. The fingerprint binds the worktree, origin, branch, cached
origin commit, tracked edits, and contents of obstructing paths. The command
rechecks discard risks after fetching the named branch. A deleted branch
stops the sync before reset.

### `zw auto validate --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.auto-validate.schema.json`.

Stable fields:

- `status`
- `filePath`
- `workflow`
- `policy`
- `sandbox`
- `warnings`

`workflow.permissions` reflects the user-authored workflow policy after parsing.
`policy` is the runtime policy output and includes its own `schemaVersion`.
`sandbox` is the execution boundary for the foundation version. It reports
`root: "workflow-directory"` and a resolved `workflowDirectory` path so users can
audit the directory structured writes are confined to.

### `zw auto plan --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.auto-plan.schema.json`.

Stable fields:

- `status`
- `filePath`
- `workflow`
- `policy`
- `sandbox`
- `steps`
- `warnings`

Each step includes `policyDecision` so automation can distinguish ready,
blocked, and unsupported actions without parsing text. Each step also includes a
schema-versioned `operationPlan` so callers can inspect per-step risk,
confirmation requirements, and planned execution without parsing human output.
Structured `writeFile` steps additionally expose `targetPath`, `contentLength`,
and `contentSha256`; the target is absolute after planning and must remain
inside the workflow directory. The content digest is included in confirmation
fingerprints without requiring callers to parse the file body.

### `zw auto run --json`

Current result schema: `schemaVersion: 1`.

Schema file: `schemas/zaowu.command.auto-run.schema.json`.

Stable fields:

- `status`
- `filePath`
- `workflow`
- `policy`
- `sandbox`
- `executed`
- `skipped`
- `receipts`
- `operationPlan` when routed through the CLI

In the foundation version, `message` steps and structured `writeFile` steps can
execute after confirmation. File writes are create-only and confined to the
real workflow directory. Before creating the first file, a confirmed run checks
each planned destination for an existing entry, invalid parent, or duplicate.
File-backed plans already check occupied targets and missing parents during preview.
`plannedSteps` exposes ordered resolved messages, destinations and content
digests in a run report. Shell steps remain blocked even when workflow permissions request `prompt`.
`receipts` is a structured per-step ledger for executed, skipped, and blocked
work. It preserves target paths and content fingerprints for `writeFile` steps
without requiring callers to parse human-readable strings.

### Document Commands

Current result schema: `schemaVersion: 1`.

Schema files: `schemas/zaowu.command.doc-*.schema.json`.

Summary, extract, outline, and search are read-only. Convert reports its input,
format, content, output path, and write state. CLI export previews resolve the
physical parent directory and report an occupied destination immediately. Conversion adds the shared
`operationPlan`; writes remain preview-first when `--output` is used. The CLI
operation plan binds converted content with `content-sha256` and
`content-length` subjects so stale confirmations are rejected when the input
changes.

Markdown `extract.links` includes referenced and inline destinations, images and
angle-bracket autolinks in source order. Code examples and metadata are excluded.
HTML headings come from heading elements and `codeBlockCount` counts preformatted blocks.

HTML `extract.links` contains supported body anchor destinations in source order,
including relative paths and fragments. Markdown export encodes destination
characters that would otherwise terminate a link. Plain text uses the label.

### Data Commands

Current result schema: `schemaVersion: 1`.

Schema files: `schemas/zaowu.command.data-*.schema.json`.

Inspect, analyze, schema, and sample expose normalized tabular results. Clean
reports content and cleanup counts, and adds the shared `operationPlan` through
the CLI when a write may occur. The CLI operation plan binds cleaned output
content with `content-sha256` and `content-length` subjects. CSV and TSV output
extensions select the delimiter, including when converting between them.
The preview reports the physical output path used for confirmation.
Schema column types include `date`, `percent`, and `currency` in addition to the
existing primitive, empty, and mixed classifications. JSON numeric tokens in
samples and schema examples preserve their source spelling, including nested
values. Both schema and analysis recognize comma-grouped thousands. The
optional `precisionExcludedByColumn` maps column names to counts rejected for
precision or range. These contribute to `nonNumericCount` when the column has
usable values, and are also reported when all its values were excluded.

### Plugin Commands

Current result schema: `schemaVersion: 1`.

Schema files: `schemas/zaowu.command.plugin-*.schema.json`.

List and validate are read-only. Install and remove expose local manifest
changes and use the shared `operationPlan` in CLI output. Preview results never
claim a file was written or removed.
Install previews bind the id, resolved source, and current target file state;
the installation timestamp is generated on confirmation. Remove previews bind
and recheck the current target manifest content when it
exists. This makes stale plugin confirmations fail if the local manifest state
changes between preview and confirmation.
No plugin command-execution contract exists in the foundation version.
Installed manifests are bounded regular files with validated id/source/timestamp
types. Unknown keys are omitted; malformed or linked entries use the existing
unreadable-manifest shape. A directory read failure is `PLUGIN_READ_FAILED`.

### Teaching Commands

Current result schema: `schemaVersion: 1`.

Schema files: `schemas/zaowu.command.teach-*.schema.json`.

Plan and quiz return deterministic local results. For Markdown sources, they
derive headings and prose from the same scan used by document commands,
skipping frontmatter and fenced code blocks. Both include `source.kind` (`topic`
or `file`), with an absolute `source.path` for a file. A quiz includes
`requestedCount`, actual `questionCount`, and `shortfallReason` if the material
provides fewer distinct questions. JSON mode keeps this notice in the result.
Canvas CSV stdout contains only the CSV, with shortfall guidance on stderr.

### Web Commands

Current result schema: `schemaVersion: 1`.

Schema files: `schemas/zaowu.command.web-*.schema.json`.

Inspect and fetch preview without network access by default. CLI output includes
the shared `operationPlan`, including the normalized URL and confirmation
requirement. Redirects are not followed automatically.
Confirmed fetch results bound the displayed body preview and report
`responseBytesRead`, `maxResponseBytes`, and `bodyLengthExact`. Native streaming
responses stop at the byte limit instead of buffering an unbounded body.
At exactly the cap, `bodyLengthExact` is conservatively false without another
blocking read. Preview decoding respects the declared charset, including quoted
parameters, and emits complete characters at the byte or preview-text limit.
Headers and body share one deadline; responses are closed after use.

## Verification

The full gate runs:

```bash
corepack pnpm verify:json-contracts
```

This imports built package outputs and executes the real built CLI across every
runnable domain command. Package and CLI layers must validate against the same
schemas. The same gate validates representative expected-error JSON, checks
that every registered runnable JSON command declares a loaded schema file, and
checks shared fragments instead of accepting copied definitions.

Shared fragments such as `operationPlan`, AI provider/input metadata, dev change
summaries, automation `policy`, and automation `sandbox` live in
`schemas/zaowu.command.shared.schema.json`.

## Foundation quality additions

Schema version remains 1. Document summaries add `method: "extractive"`.
Numeric analysis adds `missingCount` and `nonNumericCount` per numeric column.
Git review/commit results add `method` (`heuristic`, `ai-assisted`, or `echo`);
appended model findings add `origin: "ai"`. Existing keys remain compatible.
Human plan formatting groups empty sections; operation-plan JSON and fingerprint
calculation are unchanged.

AI `--json` requests are non-streaming and emit one complete result/error.
With `--output`, AI CLI results additionally contain `outputPath` (resolved
physical absolute destination) and `wroteFile`. Previews have null `output` and
`wroteFile: false`; completion reports true only after exclusive file creation.
Without the option these keys are absent. Output text is unknown at preview;
the plan binds the input/provider/model/endpoint and destination, and explicitly
authorizes saving that generation's completed answer. A late write failure is an
error, never a false successful receipt or automatic retry.

Human terminal rendering escapes control bytes and directional overrides; JSON
and saved answers preserve original content. Table input rejects invalid UTF-8,
misplaced quotes, and named sheets on single-table formats. Conflicting Git
review scopes and unsafe integer row options use OPTION_VALUE_INVALID.
`AI_REQUEST_CANCELLED` uses exit code 130. Truncated, malformed, empty, or
unterminated streaming responses never return a successful partial envelope.
Document and data size limits use stable `DOCUMENT_INPUT_TOO_LARGE` and
`DATA_INPUT_TOO_LARGE` errors; PDFs without text use `DOCUMENT_TEXT_UNAVAILABLE`.

JSON serialization uses Unicode escapes for display controls while preserving
parsed values. Saved answer bytes remain the original UTF-8 text.

AI review findings validate file/line/header as one consistent location. Invalid
locations are omitted with an explanation; deletion-only anchors cannot justify
new-file lines. Invalid structured review shapes, unsupported explicit
classifications, and empty model text use AI_PROVIDER_RESPONSE_INVALID. Missing
classifications retain defaults, [] remains valid, and nonempty ordinary prose
remains an informational summary. These checks do not validate a model's reasoning.
