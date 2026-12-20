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
`plugin validate`, `auto validate`, `auto plan`, `dev review`, `doc compare` and `data compare`. A completed strict report
adds `strictPassed` on stdout. False yields exit code 1. A command error that
prevents a report still uses the standard stderr envelope. Workflow planning
can succeed with blocked steps, in which case `status` is `ok` and
`strictPassed` is false.

XLSX table results from inspect, analyze, schema, sample and clean include
`sheetName` and `cellMode` (`stored` by default, `display` with
`--display-values`). CSV, TSV, JSON and JSON Lines omit these workbook fields.

## Local input and test checks

A test warning uses the existing `findings` entries with `category: "test"`. A disabled JS/TS test call carries `line` and, for repeated matches in one hunk, `lineEvidence`. Missing package tests remain summary findings. Warnings fail strict review. Test names and literal arguments stay out of these messages.

Invalid DOCX or XLSX text yields `DOCUMENT_READ_FAILED` or `DATA_READ_FAILED` before comparison emits any records. With `--jsonl` check the exit status and require a final summary before consuming a comparison as complete. Decoding errors use the existing error channel. The `why` message identifies the input path and, for recognized parts, the XML part name.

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
returns the CLI package version. If the running CLI cannot validate its package name and version, `zw --version --json` exits with status 1 and reports `INTERNAL_ERROR` on stderr. Reinstall the CLI before trusting version-dependent checks.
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
`fingerprint`. The current algorithm is `sha256-v2`. Upgrade clients that validate
the previous algorithm literal and obtain a fresh preview before confirming.
Version 2 hashes risk, ordered `executes` and sorted subject, read, write, delete,
network and secret lists. Authorization details such as HTTP method, workflow
policy and ordered steps are bound through subjects. Changing human notes or
confirmation state alone does not change the digest. Automation can pass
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

A saved workflow rejected before execution has no step receipts. In the Node package, successful receipts use `AutomationExecutionReceipt` and the error ledger uses `WorkflowErrorReceipt`.

If a step fails during execution, the command exits nonzero and writes the
usual error envelope to stderr. A `WORKFLOW_STEP_FAILED` error can also contain
`error.receipts` in plan order. The failing step is `failed`, later runnable
steps are `not-run`, blocked steps stay `blocked` and completed steps remain
`executed`. Validation and preflight can fail before any step starts. Check
for this optional field before reading it. Clients enforcing a closed schema
must update their error schema. No completed file is removed or retried.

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

Build once with `corepack pnpm build`. Run the full gate with no selectors.

```bash
corepack pnpm verify:json-contracts
```

This imports built package outputs and executes the real built CLI across every
runnable domain command. Package and CLI layers must validate against the same
schemas. The same gate validates representative expected-error JSON, checks
that every registered runnable JSON command declares a loaded schema file, and
checks shared fragments instead of accepting copied definitions.

The verifier runs in a disposable project and home directory, with provider settings removed. The full run requires a positive example for every command schema. Each invocation checks both the process status and the output channel. The stream checks also reconcile counts, source ordering, changed cells and strict decisions. Corrupted reports and failed writes are exercised by `corepack pnpm verify:smoke`.

For a shorter feedback loop run `corepack pnpm verify:json-contracts dev doc data`. The available groups are `root`, `project`, `ai`, `auto`, `teach-web`, `dev`, `doc` and `data`. Document and data groups share one table suite. Focused runs skip the full inventory requirement.

Shared fragments such as `operationPlan`, AI provider/input metadata, dev change
summaries, automation `policy`, and automation `sandbox` live in
`schemas/zaowu.command.shared.schema.json`.

## Foundation quality additions

Schema version remains 1. Document summaries add `method: "extractive"`.
Numeric analysis adds `missingCount` and `nonNumericCount` per numeric column.
Git review/commit results add `method` (`heuristic`, `ai-assisted`, or `echo`);
appended model findings add `origin: "ai"`. Existing keys remain compatible.
Human plan formatting groups empty sections. The plan algorithm has its own version above.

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

## Development additions for review, document and data evidence

All additions keep schema version 1. Existing clients can continue to use the original fields.

- Local JS/TS and Python findings can include `ruleId` in `boundary`, `direction`, `threshold`, `equality`, `logic`, `fallback` or `await`. `line` is one-based on the new side. Findings recommend checks and never assert a confirmed defect.
- `doc summary` returns ordered `evidence` when available. Each item includes verbatim extracted `text`, a one-based `line`, optional inclusive `endLine`, `section` or `page` and optional `partial` for a shortened passage. Line endings are normalized to LF. `--focus` uses case-insensitive NFKC matching with folded whitespace. A miss returns `evidence: []`. `--points` accepts 1–10. `doc search --context 1..5` adds a merged `context` array with one entry per nearby line, including matches. Use `matches` for the exact hit list.
- `data analyze` and each `data compare` source (including the JSON Lines start event) include `mergedCells` for merged data or explicit label projection. `regions` counts data merges before filtering. `first` identifies the first such region by one-based row and column, height (`rowSpan`), width (`columnSpan`) and document table number when applicable. `filledColumn` names an explicit label, `filledRecords` counts actual repetitions, and `unfilledGroup` marks possible group exclusions. The evidence contains no cell values.
- `data analyze` retains `numericColumns`. `quality` counts missing cells and repeated parsed rows after the first occurrence. `distributions` includes linearly interpolated quartiles at `(n-1)p` and potential outliers outside the quartiles by more than 1.5 times the interquartile range for n ≥ 4. Zero spread can still flag a different value. Lists of duplicate, invalid or outlying record numbers show the first ten. Numbering starts at 1 in parsed data and excludes the header and skipped rows.
- `--metric` selects a numeric column. `grouping.groups` and `trend.points` give a key, count and arithmetic mean. Daily means are sorted by valid YYYY-MM-DD and omit unobserved days. `direction` compares endpoints. `correlation.coefficient` is Pearson r or null with `reason` equal to `insufficient` or `constant`. Each comparison reports its own excluded count. Repetitions and outliers are retained. Group keys are emitted only when grouping was requested.

### Local analysis

- The optional **impact** object in [dev review](../schemas/zaowu.command.dev-review.schema.json) counts source files and manifests separately. It reports resolved and unresolved workspace imports, unresolved relative imports and the number of consumers checked. Each issue records the consumer path, one-based line and column, numeric TypeScript code, kind and candidate upstream paths. The first 50 issues are included. Check **omitted** for overflow and **incompleteConsumers** for consumers restricted to import checks because of direct or upstream missing modules. **incompleteFiles** lists up to ten affected paths. With no changed source, manifest or configuration, compilation is skipped. Otherwise `impact.project` reports tracked and changed configurations, unreadable settings, resolved and unresolved aliases and generated paths mapped to sources.
- [Doc scan](../schemas/zaowu.command.doc-scan.schema.json) previews the operation plan without recognized text. Confirmation adds the document page count, selected pages, empty page numbers and evidence. Page numbers are one-based in the original document. Lines are numbered from one across the selected range. Bounds are fractions of the rendered page with the origin at the top left. A merged line carries the lowest box confidence. Missing text on every selected page raises DOCUMENT_TEXT_UNAVAILABLE.
- For each requested comparison in [data analyze](../schemas/zaowu.command.data-analyze.schema.json), **excluded** equals the sum of **exclusions**. The first applicable reason wins in the order missingMetric, invalidMetric, missingKey, invalidKey. The **excludedRecords** list contains the first ten one-based parsed record numbers. A key is the selected group, day or paired column. Stored Excel calendar dates contribute ISO day keys to the trend alone.

## Local review and table workflows

For `dev review` and `dev commit`, the optional `findings[].lineEvidence` records repeated matches of one local warning rule in one hunk. For example `{"line":7,"lineEvidence":{"total":3,"lines":[7,9,10],"omitted":0}}` identifies three distinct added lines. Single matches still have just `line`. Each rule counts a line once, even for two calls. Different rules may identify the same line.

`lines` includes the first `line` in ascending source order. Above 50 matches, keep the first 49 and the last. `omitted` equals `total - lines.length`. `reviewChecks.warnings` counts warnings, independent of the number of matching lines and the display groups. Bindings, argument text and compiler objects stay private.

- `impact.directChecks` counts additional checks of edited files outside the upstream dependency walk. For these diagnostics `sources` contains the edited file itself. `syntax` identifies parser diagnostics. As with other findings, the original source and compiler message stay out of the report.
- `inferred: true` on a document table or on `documentTable` in analysis marks a grid estimated from text positions with `--borderless`. The option is PDF-only and also retains ruled grids. Check table numbers after changing extraction options.
- `distributions[].sampleStandardDeviation` uses the sample denominator n−1. A null value means fewer than two observations or an unrepresentable result. `--sequence` adds `sequence` with the metric, usable observation count, adjacent usable pairs and `lag1`. Undefined coefficients carry a null value and `reason` equal to `gaps`, `constant` or `insufficient`.
- `trend.byGroup` is present for distinct grouping and day columns with two or more observed days. `firstDay` and `lastDay` are common endpoints. Each group has counts and means at both endpoints, with null for an absent endpoint. `comparison` is `complete`, `changedGroups` or `missingLabels`. The latter two set `mixChanged`, `fixedMixLastAverage` and `reversal` to null. A true reversal requires at least two groups, changing proportions and all group directions strictly opposite to the overall direction.

- For `dev review --base`, `source` is `branch`. The `range` object identifies `baseRef`, the resolved `baseCommit`, the shared `mergeBase` and the pinned `headCommit`. The actual diff runs from `mergeBase` to `headCommit`. Empty local comparisons succeed.
- A PDF table includes its one-based `page`. Each table is numbered across the document. In direct analysis, `documentTable` includes `format` and `number` with optional `page`, Markdown header `line` and `filledColumn`. A trace with `location.kind` equal to `table` identifies the one-based `table` and `row` including the header, plus `column` for cell-specific examples. PDF examples include `page`. Markdown examples include the physical `line` accounting for the separator.

- With `dev review --strict`, `strictPassed` is true only if `reviewChecks.warnings`, `callerErrors` and `incompleteConsumers` are all zero. Caller errors include omitted diagnostics. The process returns 1 on rejection and retains the completed report on stdout. `status` describes command completion. A command failure writes an error on stderr.
- [Document tables](../schemas/zaowu.command.doc-tables.schema.json) reports the total `tableCount` even if `--table` selects a single table or PDF range. `headers` is the first row by default. `rowCount` counts only data rows. One-based span coordinates include the header. Covered cells are empty strings. Markdown tables include original line bounds. The optional CSV fill never alters the JSON report.
- Piped [analysis](../schemas/zaowu.command.data-analyze.schema.json) has `filePath` equal to `<stdin>` and an `inputFormat` of `csv`, `tsv`, `json` or `jsonl`. `--trace` adds `trace.items` with a one-based data record, a reason, an optional column and comparison, and a location. Line bounds are inclusive. Worksheet rows are one-based. A JSON array index is zero-based and the single root has a null index. `omittedExamples` counts examples beyond the final 50-item limit after sampling. Use the original quality counts and comparison exclusions for totals.

### Multi-level headings and composite identities

- For XLSX, `--header-rows N` counts from the top of the used range. A depth above one adds `headerRows` to inspect, sample, schema, analyze and clean, or to the selected side of a comparison. Inspect also returns `headerGrid`, the trimmed heading rows before expansion. `columns` contains the combined names. At the default depth, `mergedHeader` identifies the first detected header merge in A1 notation, such as `C4:C5`. Check the first record before choosing a depth.
- Worksheet trace locations for individual fields include one-based `row` and `column` in the original sheet. For example, `{"kind":"sheet","row":29,"column":30}` identifies AD29. A duplicate record, filter example or comparison position has only the row. Each changed comparison cell has separate `beforeColumn` and `afterColumn`. A stored value, formula or error outside the parsed used range leads to `DATA_READ_FAILED` before the first comparison event.
- With explicit depth greater than one, `doc tables` includes `headerGrid` with the original header rows, including empty covered cells. `headers` joins levels with `/`. Only body rows count in `rowCount` and `rows`. Span coordinates keep the physical header depth. Analysis and comparison record this depth in `documentTable.headerRows`. A missing depth means one. Document trace rows include all header rows on the selected table or page.
- A single `--key` keeps `key` as a string. With two or more selections the report and JSON Lines start use an ordered array of distinct names. Example and event keys use arrays of nonempty strings in that order. For example, `["series","run"]` identifies `["A","01"]`. Each component in a preview is limited to 160 UTF-16 units. `keyTruncated` signals any clipped component. The full stream preserves every part. `documentTable.filledColumn` names an explicitly projected vertical label.

### Python callers, paged tables and correlations

- `impact.python` is present when the selected change affects tracked Python sources or Python files explicitly included with `--include-untracked`. Top-level impact counters retain JS/TS semantics. For Python, `consumers` counts files with checked calls. `checkedCalls` and `skippedCalls` refer to recognized local targets. With skips, `skippedExamples` shows up to ten one-based locations (`filePath`, `line`, `column`) and a `reason` of `shadowed`, `dynamicArguments` or `unresolved`. Skips are separate from new errors and incomplete files. `issues` contains at most 50 new incompatibilities with one-based caller coordinates, `kind` and `source`. `omitted` counts additional issues. `incompleteConsumers` counts unparsed files, with up to ten examples in `incompleteFiles`. The strict report combines both languages in `reviewChecks`.
- When positive, `impact.python.dynamicCallsChecked` is the subset of `checkedCalls` whose outcome holds for every expansion of unknown arguments. Related issues carry `dynamicArguments: true`. Never add the subset to the total. When some expansions may bind and others may fail, the call goes into `skippedCalls`. Skips alone do not fail strict mode. See [Python argument checks](experience/ZW_PYTHON_ARGUMENTS.md).
- A PDF range such as `--table 2-4` keeps the separate grids in `doc tables --json`. For direct analysis, `documentTable.number` and `page` identify the first table. Each `segments` entry records `number`, `page`, one-based `firstRecord`, `rowCount` and optional `inferred`. The combined record number counts only data rows. For the matching segment, the original table row is `record - firstRecord + 1 + (documentTable.headerRows ?? 1)`. CSV export has no page metadata.
- `correlation.rankCoefficient` reports Spearman's rank correlation for the same pairs as Pearson's `coefficient`. Both are null with the same `reason` for insufficient or constant inputs. Missing keys and invalid quantities retain the existing exclusion accounting. Values exactly on an outlier fence are included.

### Local additions and keyed comparison

- With `dev review --worktree --impact --include-untracked`, `impact.untracked.included` lists the newly read paths and `listedOnly` counts other untracked paths. Existing `summary.untrackedFiles` still includes both. Eligible new files contribute additions and findings. Caller counters retain their language-specific meaning.
- A truncated changed cell with distinct text and an isolated long line replacement in `doc compare` may carry `difference`. In document reports and streams, read it on the `added` record following the paired removal. In table reports, read it on `examples.changed[].cells[]`. Table streams retain complete cell values. For each of `before` and `after`, `start` counts from 1 in the source, `count` is the span length and `text` is its first 64 Unicode code points or fewer. Zero length identifies an insertion point. [Span selection](experience/ZW_DOC_COMPARE.md#find-a-small-edit-on-a-long-line) preserves original offsets, including tabs.
- [`data compare`](../schemas/zaowu.command.data-compare.schema.json) returns `baseline`, `revision`, `key`, `identical`, `columns`, `counts` and `examples`. Records match by parsed key text. `columns.added` and `columns.removed` count as differences even if `counts.changed` is zero. Changed cells refer to shared columns. Source record numbers are one-based. The physical worksheet column includes any offset. Document rows include the header. JSON array indices start at zero. Root objects have a null index. CSV and TSV use inclusive line ranges.
- Example arrays are limited to 10 entries per category. Subtract the array length from the corresponding total for omitted records. Changes include up to five cells and an `omittedCells` count. Check `keyTruncated` and cell `truncated` before interpreting long excerpts. With `--strict`, `strictPassed` equals `identical` and a difference exits 1 while preserving the JSON report.

### Local evidence

- `dev review --impact` can include a positive `impact.standaloneChecks` count. It excludes files already counted as consumers. A new declaration conflict has `kind: "declaration"` and the original TypeScript code. `reviewChecks.callerErrors` includes supported standalone diagnostics under `--strict`.
- `doc search --join-lines` adds `joinLines: true`. A wrapped match includes the one-based inclusive `line` and `endLine`, original extracted `text` with LF breaks and optional `page` or `section`. Context lines are deduplicated.
- An XLSX data row with only an error or uncached formula still contributes to `rowCount` and `missingByColumn`. Its missing reading breaks the sequence, so `sequence.reason` is `gaps` and `lag1` is null. Empty spacer rows do not contribute. An explicit merged label can include the missing record in a filter.
- XLSX table results and each comparison source may include `cellEvidence`. The shared schema defines `formulas`, `uncached`, `errors` and up to nine A1 addresses classified as `cached`, `uncached` or `error`. Formula errors count toward both formulas and errors. Example cells never include expressions here.
- `data compare --map-column old=new` includes `columns.mapped` in the report and the JSON Lines start record. This array of `{before, after}` pairs follows option order. `key` and `cells[].column` use baseline names. The original column numbers and layouts identify the source cells. `identical` and `strictPassed` honor the requested correspondences. Unmatched names still count as differences. The mapped array is absent by default.
- `data compare --json-types` adds `jsonTypes: true` to the report and the JSON Lines start record. Each row example or event has `keyTypes` in key order, including a one-element array for a single key. Changed cells include `beforeType` and `afterType`. The types are `missing`, `null`, `boolean`, `number`, `string`, `object` or `array`. Values remain strings. Missing values have empty text, nulls have text `null`, numeric tokens retain their spelling and nested object keys are sorted. Added and removed JSON Lines records carry `valueTypes` in the same order as `values`. Keys accept booleans, numbers or nonblank strings. Both inputs must be JSON or JSON Lines. Formula mode cannot be combined with this option.
- `data compare --formulas` sets `formulas: true` at report level. Changed cells include `beforeFormula` and `afterFormula` with booleans. Expression values include a leading equals sign and follow the usual clipping rules. Failed reads emit a structured error on stderr. Strict differences are completed reports on stdout.

## Reading JSON Lines

`.jsonl` and `.ndjson` identify the same input format, `jsonl`, in comparison descriptors. Analysis accepts `--stdin --format jsonl`. A record occupies one physical line, with one-based `kind: "lines"` locations. Blank lines advance the source position only. A malformed tail or a repeated top-level record field in either JSON format fails with `DATA_READ_FAILED`. Error details include the relevant position and omit field contents. The per-line comparison output protocol remains separately selectable with `--jsonl`.

PDF search results and stream matches now include a one-based `page` in single-line mode as well. Context is clipped to each page. Generated separators remain in the export coordinate system and are omitted from matches and context.

## Output delivery

The executable writes `zw doc search --json` incrementally, preserving one JSON object with a final newline. It reads one source snapshot and can replay it to render the context array. A consumer must wait for complete JSON and check the exit status. A completed strict rejection can have exit 1 and a valid report on stdout.

If the destination stops accepting bytes, the command exits with status 1 and tries to report `OUTPUT_WRITE_FAILED` on stderr in the selected format. An early reader close is quiet. It returns 1 for an interrupted JSON or JSON Lines response and preserves the original command status for human and raw text. Discard partial output and check any confirmed file before retrying. A write failure does not roll back completed work.

## JSON Lines

Use `--jsonl` alone as the output mode on `zw doc search`, `zw doc compare` or `zw data compare`. It overrides the project preference. Combining it with `--human`, `--raw`, `--json`, help or version queries is an error. Each stdout line is one UTF-8 JSON object ending in LF. Embedded newlines and terminal controls are escaped. Input sizes and parsing rules stay unchanged.

1. Read `type: "start"` first. Check `schemaVersion: 1` and `command`.
2. Process records in order. Keep partial results private until validation finishes. Output can include complete local text, identifiers, rows and formulas.
3. Require a final `type: "summary"` with `status: "ok"` and the expected totals. Check the process exit code too. An identical strict comparison sets `strictPassed: true` and exits 0. Completed strict differences set `strictPassed: false` and exit 1 with empty stderr. Without `--strict`, differences exit 0.
4. Invalid inputs produce a single error on stderr and empty stdout. A failed write can leave partial stdout. Discard it and retry with a working reader or more disk space. An early pipe close can end quietly with exit 1. A missing summary always means the stream is incomplete.

### Document comparison records

The [report schema](../schemas/zaowu.command.doc-compare.schema.json) and [stream schema](../schemas/zaowu.command.doc-compare-jsonl.schema.json) share the same change records. Each side has a `filePath`, a `lineCount` of comparable lines and an optional PDF `pageCount`. The start record contains both sides, `command` equal to `doc compare` and any requested `context` or `ignoreSpaceChange`. Each item in `changes` is one stream body record.

- `hunk` opens a change block. Its `before` and `after` ranges give a one-based sequence `start` and a `count` including context. If the count is zero, that start is the insertion position and may equal the line count plus one.
- `removed` consumes one `before` line. `added` consumes one `after` line. `context` consumes both. Each line carries verbatim `text`, its extracted `line` and a physical `page` for PDFs. PDF line numbers may jump over generated separators. Use range positions to apply edits and line numbers to locate evidence.
- Check that both ranges are consumed exactly and that gaps between blocks have equal lengths. The summary reports `hunks`, `unchanged`, `removed`, `added` and `identical`. The two line counts must equal `unchanged + removed` and `unchanged + added` respectively. `identical` is true exactly when no blocks were emitted.
- Comparison ignores line-ending style and treats empty input as zero lines. With `--ignore-space-change` the comparison key trims and collapses ASCII spaces and tabs within each line. Unchanged lines in that mode may have different original spacing. See [comparison behavior](experience/ZW_DOC_COMPARE.md).

### Search records

[Per-line schema](../schemas/zaowu.command.doc-search-jsonl.schema.json). The start record has `command: "doc search"`, `filePath`, `keyword` and optional `joinLines` and `radius`. A `match` has one-based `line`, trimmed extracted `text` and an inclusive `endLine` for a wrapped phrase. A `context` has one original extracted line, including matching lines. The two sequences interleave in line order. A final LF, CR or CRLF closes a line without creating another. This also applies to `doc summary` line counts. An empty document retains one logical line. Each context line occurs once even when windows overlap. Page and section evidence follow the ordinary report. The summary counts `matches` and `context` separately. No hits produce just the two boundary records.

### Comparison records

[Per-line schema](../schemas/zaowu.command.data-compare-jsonl.schema.json). Register [shared](../schemas/zaowu.command.shared.schema.json) and [comparison](../schemas/zaowu.command.data-compare.schema.json) schemas for referenced definitions.

- Start includes `command: "data compare"`, both source descriptors, `key`, schema changes in `columns` and optional `formulas`. Each side of `layout` has ordered `headers` and a one-based `firstColumn`.
- `removed` and `changed` follow baseline order, then `added` follows revision order. Unchanged records are omitted. `key` now holds the full identifier. Removed and added rows carry `record`, `location` and all parsed `values` in their side's header order. In formula mode `formulaColumns` lists physical one-based worksheet columns.
- `changed` carries both record positions and all differing shared non-key `cells` with full parsed values and one-based column positions. In formula mode each cell has `beforeFormula` and `afterFormula` flags. Readers trim surrounding whitespace and map missing fields to empty strings. Schema changes are separate. A new column alone produces no changed record.
- Summary includes `counts` and `identical` using ordinary comparison semantics. The sample limits of `--json` do not apply to the stream.

## Local decision evidence

The following additions retain schema version 1.

- `dev review --impact` can report `kind: "nullability"` (TS2531–2533, TS2721–2723, TS18047–18049) and `kind: "return"` (TS2355, TS2366, TS2378). These participate in existing diagnostic counts and strict checks. No original compiler messages or code excerpts are copied.
- `doc summary --focus` may cite a multi-line soft wrap using `line`, inclusive `endLine` and original LF-separated `text`. Section and page remain optional. A compact CJK phrase can cross the line break even if the query contains no space.
- When `data analyze --trend` has at least two usable days, `trend.change` gives `difference` in metric units, `relativePercent` in percentage units, `elapsedDays` between endpoints, `missingDays` within the inclusive interval, `highestDay` and `lowestDay`. Ties use the earliest date. For a null percentage, `percentUnavailable` is `zeroBaseline`, `negativeBaseline` or `outOfRange`. An invalid or absent day never contributes a zero.
- Group rows with both endpoints add `difference`. When `byGroup.comparison` is `complete`, `byGroup.effects` gives `withinGroups` and `mix` in metric units, using first-day shares as the reference. Either component, the reweighted estimate or a difference can be null if it would overflow or a nonzero result would round to zero. Directions and reversals are determined before numeric conversion. Only the final JSON numbers are rounded.

For DOCX and HTML, `doc search` and `doc summary` use extracted text positions, including internal blank lines. `doc outline` uses the same coordinates. Matches may include a native section title. A DOCX Markdown export can add backslashes, links or a table delimiter row. Use `--format text` for the matching line layout.

## Status changes and selected records

- `dev review --impact` uses `kind` equal to `comparison` for new TS2367 and TS2678 diagnostics. These count toward `reviewChecks.callerErrors`. A failing strict review still produces its report on stdout with exit code 1.
- `doc search --whole-word` and `doc summary --focus TERM --whole-word` include `wholeWord` set to true. JSON Lines carries the same flag on the search start record. Its absence preserves substring matching.
- `data analyze --where name=value` adds `filter` with `inputRecords`, `matchedRecords`, `conditions` and `examples`. Each condition has one `column` and a list of alternative `values` in first-seen order. All columns must match. These values are included verbatim after trimming.
- `quality.recordCount` equals `filter.matchedRecords`. Each selected example has a one-based source `record`. With `--trace` it also has a `location` using the same schema as exception items. At most ten selected examples are returned. Counts, distributions and comparisons use all selected records. `cellEvidence` describes the entire worksheet. Gaps between selected records prevent a lag-one estimate.
- A malformed condition, unknown column or empty selection yields `OPTION_VALUE_INVALID`. Vertical document labels used as filters require an explicit `--fill-merged` and a distinct metric. A worksheet filter column containing merged cells, an error or a formula without a cached result yields `DATA_READ_FAILED`.

## Weighted means

The [analysis schema](../schemas/zaowu.command.data-analyze.schema.json) keeps version 1. The following fields appear only when `--weight` is supplied with `--metric`.

- `weighted.metric` and `weighted.column` identify the measurement and the weight. `count` is the number of contributing rows, `weightSum` the sum of positive weights, `average` the weighted mean and `rowAverage` the mean of those same rows with equal weights. A weight sum outside the numeric output range is null. An unrepresentable nonzero mean or an empty weighted population yields `OPTION_VALUE_INVALID`.
- `weighted.count + weighted.excluded` equals `quality.recordCount`. The mutually exclusive `exclusions` counters are `missingMetric`, `invalidMetric`, `missingWeight`, `invalidWeight`, `precisionWeight`, `zeroWeight` and `negativeWeight`. `excludedRecords` contains the first ten excluded source record numbers at most.
- `grouping.weight` and `trend.weight` name the weight column. Each comparison counts weight failures in `exclusions.excludedWeight` before validating its own key. Each group, day and non-null group endpoint includes `weightSum` and `rowAverage` alongside `count` and the weighted `average`. `trend.rowDirection` compares equal-row means at the same endpoints. `trend.direction`, changes, shares, effects and reversals use weights.
- Ordinary row statistics retain their population after filtering. With `--trace`, each weight reason can appear separately. Key failures are sampled independently for each comparison. Up to ten examples per reason and column feed the final 50-item list, so a traced record may fall outside `excludedRecords`.

## Public package checks

`zw dev review --public-api --json` adds `impact.publicApi` under [the review schema](../schemas/zaowu.command.dev-review.schema.json). Without that option ordinary caller checks omit this object.

- `entries` lists each checked import path in `entry`, its earlier source in `before`, its current source in `after` when retained and its `checkedExports` count. The list length equals `checkedEntries`. Per-entry counts add up to the report's `checkedExports`. A removed entry is counted once with zero individually compared exports.
- When a retained public name needs a type comparison, the entry includes `typeEnvironment`. `es2022` supplies the baseline, `node20` adds Node 20, `dom` adds browser declarations and `node20+dom` includes both. A removed entry or a surface with no retained types or values to inspect can omit the field. This records the standard libraries used for that entry, independent of the Node executable running the CLI.
- `issues` keeps up to 50 findings. `omitted` counts the rest. Each finding has the public entry and a `before` location with one-based `line` and `column` in `filePath`. A `removed-entry` points to the previous manifest. Other findings include `exportName`. Retained names have an `after` location. `lost-type` and `lost-value` describe a namespace change. `removed-export` describes a missing name.
- `call-arity` and `construct-arity` include `argumentCount`, the smallest previous count missing from the new overloads. Zero is a valid count. An arity loss takes priority over type evidence for that value.
- `checkedCallables` counts complete strict assignment checks after the arity check. Each public path and name counts once, including overloads. An incompatible replacement produces one `parameter-type` with a one-based `parameter`, `return-type` or `signature-type` for complex cases. Input and result findings may include `memberPath`, up to eight declared field names or `[]` steps through array elements. For example, `["rows","[]","id"]` indicates `rows[].id`. Promise results are unwrapped when locating fields.
- `checkedTypes` counts fully checked type-only names, even when multiple directions or generic argument counts were compared. `type-input` means the previous type cannot be assigned to the new one. `type-output` means the reverse assignment fails. `checkedValues` counts other non-callable values. `value-type` means the replacement fails assignment to the original value type. These three issues can include `memberPath`. The three comparison counts together cannot exceed `checkedExports`.
- `type-arity` gives the smallest previously accepted generic `argumentCount` that is no longer valid. `type-constraint` gives the one-based `parameter` that rejects a previously accepted type. These failures stop the shape comparison for that name. `lost-member` identifies an optional property that readers can no longer access. An independent assignment failure on the same export can also contribute to `apiBreaks`. This includes type-only declarations, non-callable values and the returns of simple functions. Skip quoted, inferred, private and computed keys and applicable index signatures.
- Optional `memberDeclarations` gives one to five source locations in displayed path order. Match each record by `path`. A path can lack a record, for instance when several object variants declare the same identifier at different positions. `before` and `after` identify the property name in their respective snapshots, with at least one present. A removed field only has `before`. `beforeType` and `afterType` optionally point to a directly referenced project type alias on the corresponding side. Locations contain `filePath` and one-based `line` and `column` in TypeScript coordinates. These examples add no strict failures.
- `memberPath` remains the first example. If present, `additionalMemberPaths` adds one to four distinct paths to that finding. `memberPathsTruncated: true` means at least six examples were found. Inspect up to eight path segments, 128 fields per object and 1,024 property visits per comparison. Paths give examples within those limits. Extra paths do not change `apiBreaks`, `omitted` or the strict result.
- `unknown-types` means that the comparison was incomplete. Missing declarations, `any`, ambient modules, nominal identity or a type graph exceeding 512 nodes may trigger this gap. A simple function may also have a definite issue on an independent, fully checked parameter or result. Untyped JavaScript receives argument-count checks only. Unresolved conditional types, dependent bounds and probes exceeding the generic comparison limits may also produce gaps. Check runtime behavior and type-level operations in consumer builds.
- `gaps` counts unavailable checks. `examples` preserves the first ten reasons with the available entry, manifest or public name. A missing baseline counts as a gap. Patterns, unresolved sources, ambiguous names and unknown signatures require manual verification. The comparison is bounded to 512 entries and 20,000 previous names across entries. A single namespace over 10,000 names is unsupported.
- With `--strict`, `reviewChecks.apiBreaks` includes visible and omitted findings and `reviewChecks.apiGaps` equals `gaps`. Either nonzero count fails the check alongside the existing warning and caller totals. The report stays on stdout with exit 1.

## Saved analysis results

The current `data analyze` response requires `quality` and `distributions`. The package exposes the same guarantee on `DataAnalysisReport`. The broader `DataAnalyzeResult` accepts saved schema-v1 objects from earlier releases that lacked those fields. When a saved object lacks statistics, rerun the analysis on the original source if those statistics are needed. The CLI never fabricates counts for saved objects.
