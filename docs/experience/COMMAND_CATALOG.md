# ZaoWu Command Catalog

This catalog describes the current runnable command set. Commands stay grouped
by domain so future work does not mix unrelated tools.

## Global Rules

- `zw help --search <keyword>` discovers commands in English and Chinese. Add a domain to limit the search. Each result includes an example and its direct help command.
- `defaults.output` configures presentation for ordinary commands. `--human` and `--json` override that choice for one invocation. Help and version use human output unless JSON is explicit.
- Default output is human-readable.
- Use `--json` for machine-readable output.
- Use `--help` on root, domains, and actions.
- Sensitive commands preview by default or require `--yes` before writing files,
  removing files, or sending network requests.
- Sensitive JSON output includes `operationPlan` with `schemaVersion`, subjects,
  reads, writes, deletes, execution, network, secrets, risk, confirmation
  requirements, and a `sha256-v2` fingerprint.
- Command-level read, write, Git, shell, network, secret, and safety boundaries
  are tracked in `docs/CAPABILITY_MATRIX.md` and checked by `pnpm verify`.
- `--plan-fingerprint <hash>` can be used with `--yes` to reject a confirmed
  sensitive action when the current operation plan no longer matches the
  previewed plan.
- `--dry-run` forces preview mode when it is used with `--yes`.
- Unsupported or misspelled options fail with an actionable error instead of
  being silently ignored.
- Unsupported formats return actionable errors instead of pretending to work.

## Root Commands

| Command         | Description                           | Example         |
| --------------- | ------------------------------------- | --------------- |
| `zw init`       | Preview a starter config              | `zw init`       |
| `zw init --yes` | Create `zw.yml`                       | `zw init --yes` |
| `zw doctor`     | Check local environment health        | `zw doctor`     |
| `zw --help`     | Show root help and registered domains | `zw --help`     |
| `zw --version`  | Show CLI version                      | `zw --version`  |

Aliases:

- `zw help` is equivalent to `zw --help`.
- `zw version` is equivalent to `zw --version`.

Common failure:

- Existing config: `zw init --yes` refuses to overwrite `zw.yml`.

## `zw config`

| Command              | Description                          | Example                                 |
| -------------------- | ------------------------------------ | --------------------------------------- |
| `zw config path`     | Print the resolved config path       | `zw config path`                        |
| `zw config show`     | Show resolved config                 | `zw config show --json`                 |
| `zw config validate` | Validate config and warnings         | `zw config validate`                    |
| `zw config get`      | Read one supported key               | `zw config get project.name`            |
| `zw config set`      | Preview or write one supported key   | `zw config set project.name demo --yes` |
| `zw config migrate`  | Preview or write canonical config v1 | `zw config migrate --yes`               |

Supported keys:

- `version`
- `project.name`
- `ai.provider`
- `defaults.output`
- `paths.workspace`
- `paths.cache`

Validation checks declared project and global fields before resolving defaults.
A partial project file inherits missing preferences. Inspect the proposed file
before confirming a canonical migration, which makes those values explicit.

The public config shape is documented in `schemas/zaowu.config.schema.json`.

Common failures:

- Missing config: run `zw init`, then `zw init --yes`.
- Secret-like config keys: move secrets to environment variables.
- Unsupported keys: extend `packages/config` before adding new keys.

## `zw ai`

| Command           | Description                        | Example                             |
| ----------------- | ---------------------------------- | ----------------------------------- |
| `zw ai ask`       | Ask through a registered provider  | `zw ai ask "Explain ZaoWu"`         |
| `zw ai providers` | List provider configuration status | `zw ai providers --provider openai` |

First-version behavior:

- Uses the local `echo` provider by default.
- `zw ai ask --file README.md` includes a readable file as explicit input.
- `--raw` writes the complete answer to stdout and previews to stderr. Choose
  either `--raw` or `--json` for scripts.
- `zw doc extract report.md --json | zw ai ask "List decisions" --stdin --provider echo --json`
  reads piped UTF-8 text. For a network or output preview, supply that same text
  again when running the confirmation command.
- `zw ai ask "List next actions" --file report.md --provider ollama --output actions.md`
  previews input, provider, and complete-answer creation. The directory must exist;
  confirm the displayed command to create a new private file. Existing targets
  are preserved; failed/cancelled generation creates no answer file. `--json`
  adds `outputPath` and `wroteFile` only when output was requested.
- The OpenAI provider uses the Responses API when `OPENAI_API_KEY` is set.
- Ollama uses its local HTTP API and therefore follows the same preview and
  `--yes` confirmation rule as other network providers.
- Provider operation plans disclose the resolved HTTP endpoint.
- `--model` or `OPENAI_MODEL` can override the default model. Preview output,
  operation-plan subjects, fingerprints, and confirmed requests use the same
  resolved model.
- API keys must come from environment variables, not from `zw.yml`.
- Network providers preview by default; use `--yes` to send the request.
- Network providers require explicit confirmation in the AI package API, not only
  in the CLI layer.
- Human model answers stream; `--json` remains non-streaming. Ctrl+C cancels
  headers, body, and retry waits with exit code 130. Incomplete streams fail
  without automatically resending partial output.
- Provider requests bound input, response bytes, event size, generated text, and
  the timeout including the body; see the AI package guide for exact limits.
- Provider HTTP errors are classified so authentication, timeout, rate-limit,
  bad-request, and provider-side failures get clearer fixes.
- Preview mode reads any selected file or standard input and reports input
  character counts without sending a network request.

Common failures:

- Missing input: pass a prompt, use `--file`, or pipe nonempty text with `--stdin`.
- Conflicting input sources: choose one of `--file` and `--stdin`.
- Unknown provider: run `zw ai providers`.
- Missing OpenAI key: set `OPENAI_API_KEY` in the shell environment.

## `zw dev`

| Command         | Description                                                    | Example                                       |
| --------------- | -------------------------------------------------------------- | --------------------------------------------- |
| `zw dev status` | Show branch, staged, unstaged, and untracked                   | `zw dev status`                               |
| `zw dev review` | Review local or committed changes and optionally check callers | `zw dev review --base main --impact --strict` |
| `zw dev commit` | Suggest a structured commit preview                            | `zw dev commit`                               |
| `zw dev sync`   | Reset the local branch to the same branch on origin            | `zw dev sync`                                 |

Safety:

- `zw dev status`, `zw dev review`, and `zw dev commit` do not modify Git state.
- In `zw dev review --staged` and `zw dev commit`, inspect the reported JS/TS call location for file writes, subprocesses and network requests. [The local call check](../../packages/dev/README.md#check-new-calls-in-a-patch) follows optional calls and visible named Node imports within the patch.
- `zw dev review --public-api` includes local caller checks and compares [public JS/TS imports, call counts and callable types](ZW_PUBLIC_API.md). It works with staged, working-tree and committed changes. New source files require explicit `--worktree --include-untracked`. AI review is separate.
- `zw dev sync` updates Git state by fetching `origin` and hard-resetting the
  current branch to `origin/<branch>`. It previews by default and requires
  `--yes` to execute. If tracked changes or local commits ahead of the remote
  branch would be discarded, `--discard-local` is also required. The same
  acknowledgement protects obstructing untracked and ignored paths; unrelated
  untracked files are preserved. Risk is rechecked after fetching.
- Its operation plan lists both Git commands and the origin network remote.
  The fingerprint also binds the current HEAD, cached origin target, normalized
  Git status, and tracked/staged content digests so stale confirmations are
  rejected when local state changes.
- `zw dev commit` reads staged changes only.
- Use `zw dev review --worktree --impact --include-untracked` to read new eligible modules locally before staging. The default only lists new paths.
- `zw dev review --impact` checks edited JS/TS sources, standalone files and direct Python callers. Supported TS diagnostics include indexed reads and writes, tuple slots, nullable accesses, optional calls and missing required returns. Python static checks do not run project code.
- `zw dev review --staged` and `zw dev review --worktree` keep sources explicit.
- Commit previews include a structured Conventional Commit suggestion, suggested
  body lines, staged risk findings, change categories, and recommended checks so
  users know what to review before copying the message.
- Human reviews show priority locations first. Grouped advice does not change strict counts or JSON findings.
- Review output includes diff hunk summaries and deterministic risk signals for
  large hunks, shell execution, file mutation, network access, secret-like
  literals, destructive Git commands, and focused tests.
- Review and commit findings keep `severity`, `priority`, and `category` for
  automation-friendly grouping.
- Review hunks expose new-file `startLine` and `endLine`; line-specific findings
  expose `line` when a precise added line is available.
- Worktree review lists untracked files by name; stage them when full Git diff
  context is required.

Common failures:

- No staged changes for commit: run `git add <files>`.
- No changes to review: change files or stage changes first.

## `zw doc`

| Command          | Description                                             | Example                                       |
| ---------------- | ------------------------------------------------------- | --------------------------------------------- |
| `zw doc tables`  | Inspect tables or select a table or PDF range for CSV   | `zw doc tables notes.docx --table 1 --raw`    |
| `zw doc scan`    | Preview OCR on scanned pages                            | `zw doc scan notes.pdf --pages 1-2`           |
| `zw doc summary` | Summarize supported documents                           | `zw doc summary notes.md`                     |
| `zw doc extract` | Extract headings, links, code blocks, frontmatter       | `zw doc extract notes.md`                     |
| `zw doc convert` | Convert with explicit output control                    | `zw doc convert notes.md --output notes.txt`  |
| `zw doc outline` | Create a heading outline                                | `zw doc outline notes.md`                     |
| `zw doc search`  | Search by keyword or wrapped phrase with `--join-lines` | `zw doc search notes.md install`              |
| `zw doc compare` | Find text changes between two versions                  | `zw doc compare old.docx new.pdf --context 2` |

Safety:

- `zw doc summary --focus` considers soft wraps in Markdown, text and text-layer PDF prose. It preserves the matched line range.
- PDF search results cite the physical page. Context stays on that page and excludes generated separators.
- DOCX and HTML search cite extracted text lines. Native headings, hyperlinks and prose come from the parser. Use `zw doc convert guide.docx --format text --raw` to inspect the lines.
- `zw doc compare --strict` returns 1 on text changes and retains the report on stdout. See [document comparison](ZW_DOC_COMPARE.md) for original line locations, normalization and streaming.
- `zw doc search --jsonl` streams all matches and requested context. Require a final summary even for zero hits.
- `zw doc tables` reads Markdown, DOCX, HTML or ruled text PDF tables. Use `--borderless` for opt-in alignment inference on a text PDF. CSV output accepts a single table or a range such as `--table 1-3` on consecutive PDF pages with the same headers. Use `--fill-merged` only for vertical group labels.
- `zw doc scan` uses local macOS Vision and Swift only after confirmation.
- `zw doc convert notes.md --format text --raw` writes only converted text to a pipe.
- Conversion previews by default when `--output` is used.
- Use `--yes` to write the output file.
- Confirmed conversion refuses to overwrite the input file or an existing output
  file.

Current format support:

- Supported: `.txt`, `.md`, `.markdown`, `.csv`, `.json`, `.yml`, `.yaml`,
  `.html`, `.htm`, `.pdf`, `.docx`
- PDF and DOCX are extracted as text. Rich layout, comments, tracked changes,
  and embedded media are not preserved in this foundation version.
- HTML extraction preserves heading levels, table rows and body anchor destinations. Markdown exports carry links. Plain text uses their labels.

## `zw data`

| Command           | Description                            | Example                                        |
| ----------------- | -------------------------------------- | ---------------------------------------------- |
| `zw data inspect` | Show table shape and missing values    | `zw data inspect sales.xlsx --sheet Q1`        |
| `zw data compare` | Match rows by key across two versions  | `zw data compare old.csv new.csv --key id`     |
| `zw data analyze` | Analyze a file, document table or pipe | `zw data analyze --stdin --format tsv --trace` |
| `zw data clean`   | Trim values and export CSV or TSV      | `zw data clean sales.tsv --output clean.csv`   |
| `zw data schema`  | Infer lightweight column schema        | `zw data schema sales.xlsx --sheet Q1`         |
| `zw data sample`  | Show sample rows                       | `zw data sample sales.csv --rows 3`            |

Safety:

- For batch means, use `--metric score --weight samples` to compare the sample mean and the equal-row mean. Positive weights determine group shares and daily changes. Use `--trace` to find exclusions and check the [weighted mean rules](ZW_WEIGHTED_MEANS.md) before interpreting the result.
- Use `--group-by` and `--trend` with a metric to compare groups on the first and last dates. Two usable dates give differences and missing-day counts. Complete groups support a breakdown using the first day’s shares. `--sequence` checks lag-one autocorrelation in input order.
- `zw data compare old.csv new.jsonl --key id --map-column id=sample_id` pairs renamed fields explicitly. Repeat for each pair. Unpaired names must still match exactly to compare their values.
- `zw data compare old.json new.jsonl --key id --json-types` distinguishes missing, null, empty and typed values. Type changes in keys count as removals and additions.
- `zw data compare --jsonl` includes complete changed cells and full added and removed rows. Check the final summary and protect sensitive values.
- `zw data compare` matches a unique shared column or a combination selected by repeating `--key`. `--header-rows` and `--against-header-rows` control worksheet or document header depth on each side. The same `--header-rows` selection is available for XLSX in `inspect`, `sample`, `schema`, `analyze` and `clean`. `--fill-merged` selects a vertical label within a composite key. For two XLSX files, `--formulas` checks individual formulas using literal keys and headers. Use `--sheet` or `--table` for the baseline and `--against-sheet` or `--against-table` for the revision. `--strict` returns 1 on differences and keeps the report on stdout.
- Use `zw data analyze readings.jsonl --metric elapsed --trace` for UTF-8 measurement logs. Piped inputs accept `--format jsonl`. See [calibration checks](ZW_CALIBRATION.md) for supported shapes and failure cases.
- Use `zw data analyze report.pdf --table 1 --trace` for source coordinates. For [merged cells](ZW_MERGED_CELLS.md), choose one vertical group or filter label in a worksheet or document with `--fill-merged` and a separate `--metric`.
- Cleaning previews by default when `--output` is used.
- Use `--yes` to write the output file.
- Confirmed cleaning refuses to overwrite the input file or an existing output
  file.

Current format support:

- Supported file types include `.csv`, `.tsv`, `.json`, `.jsonl`, `.ndjson` and `.xlsx`.
- XLSX support reads the first worksheet by default. Use `--sheet <name>` on
  inspect, analyze, clean, schema, or sample to select a worksheet by name.
- JSON sampling preserves exact number text in identifiers and nested cells. Grouped quantities such as `1,000` are included in statistics. Analysis reports precision and range exclusions by column.
- XLSX values are normalized to strings for this foundation version.
- Reserve all original names before generating `column_<index>` for blanks and numeric suffixes for duplicates. Exact spellings have priority over padded spellings. Inspect `headerAdjustments` in JSON when a conflict was repaired. Comparisons still require unique nonempty source headers.
- Schema inference recognizes numbers, booleans, valid `YYYY-MM-DD` or
  `MM/DD/YYYY` dates, percentages, common currency values, strings, empty
  columns, and mixed columns. Source values are not normalized or rewritten.

Use `--display-values` to select the formatted text in an XLSX worksheet.
For example, `zw data clean orders.xlsx --sheet Orders --display-values --raw`
writes a CSV stream with the workbook's displayed order identifiers. Add
`--output orders.csv` to get a fingerprinted file-creation preview on stderr.
The JSON result names the worksheet and its cell representation.

## `zw auto`

| Command            | Description                             | Example                                           |
| ------------------ | --------------------------------------- | ------------------------------------------------- |
| `zw auto validate` | Validate a simple workflow              | `zw auto validate examples/workflows/message.yml` |
| `zw auto plan`     | Show variable substitution and blockers | `zw auto plan examples/workflows/message.yml`     |
| `zw auto run`      | Run messages or bounded file writes     | `zw auto run examples/workflows/message.yml`      |

Workflow support:

- JSON or simple YAML files ending in `.json`, `.yml`, or `.yaml`.
- Workflows default to `version: 1`; unsupported explicit versions are reported
  as warnings.
- `vars` can be referenced as `{{name}}`.
- `permissions` can declare `shell`, `fileWrites`, and `network` as `blocked` or
  `prompt`. `fileWrites: prompt` enables only the structured `writeFile` action;
  it does not enable arbitrary filesystem or shell access.
- JSON output separates the parsed workflow permissions from the runtime
  `policy` and blocked execution `sandbox`.
- The `sandbox` reports the resolved workflow directory and whether structured
  writes are confined to that directory.
- Plan steps include per-step `operationPlan` entries for risk, confirmation,
  and planned execution.
- `message` steps can run when confirmed.
- `writeFile` steps can create new files inside the workflow directory when
  confirmed. Absolute paths, path escapes, existing files, and linked-directory
  escapes are refused.
- Write content is bounded to 262,144 characters, and its SHA-256 digest is
  included in the confirmation plan so changed content invalidates an old
  fingerprint.
- `run` shell steps are detected, planned, and blocked.
- The public workflow shape is documented in `schemas/zaowu.workflow.schema.json`.
- Shell execution must not be enabled until
  `docs/experience/ZW_AUTO_EXECUTION.md` acceptance criteria are met.

Safety:

- `zw auto run` previews by default.
- Use `--yes` to execute supported `message` and `writeFile` steps.
- Shell execution is not enabled in this foundation version.
- Shell-like steps remain visible in plans so users can see exactly what is
  blocked.
- Shell steps stay blocked even when `permissions.shell: prompt` is declared.
- The execution sandbox reports the workflow directory, keeps shell and network
  access blocked, and enables only bounded structured writes when declared.

## `zw plugin`

| Command              | Description                               | Example                                     |
| -------------------- | ----------------------------------------- | ------------------------------------------- |
| `zw plugin list`     | List local plugin manifests               | `zw plugin list`                            |
| `zw plugin install`  | Preview or write a local plugin manifest  | `zw plugin install readme-gen`              |
| `zw plugin remove`   | Preview or remove a local plugin manifest | `zw plugin remove readme-gen`               |
| `zw plugin validate` | Validate a plugin id or local manifest    | `zw plugin validate examples/plugins/hello` |

Manifest support:

- Local source directories can contain `zaowu.plugin.json` or `plugin.json`.
- Local manifests may declare `schemaVersion: 1`.
- Duplicate command names, unsupported schema versions, non-string manifest
  names, and non-string command summaries are validation errors.
- The public manifest shape is documented in `schemas/zaowu.plugin.schema.json`.
- Install/remove writes only under `.zaowu/plugins`.
- Linked `.zaowu` or `.zaowu/plugins` directories are rejected to prevent
  reads, writes, or removals from escaping that directory.
- Plugin manifests are metadata only; no package or CLI API executes manifest
  commands in this foundation version.
- There is no public marketplace in this foundation version.

Safety:

- Install/remove previews by default.
- Use `--yes` to write or remove files.
- Operation-plan fingerprints bind the current plugin target state. Removal
  also binds the manifest content that is about to be deleted.
- Confirmed install refuses to overwrite an existing plugin manifest.
- Confirmed remove refuses missing plugin manifests instead of pretending a file
  was removed.

## `zw teach`

| Command         | Description                     | Example                             |
| --------------- | ------------------------------- | ----------------------------------- |
| `zw teach plan` | Create a local teaching outline | `zw teach plan "TypeScript basics"` |
| `zw teach quiz` | Create local practice questions | `zw teach quiz notes.md`            |

First-version behavior:

- Uses local deterministic generation. An explicit path such as `./lesson.md` must resolve to a readable file. Output identifies the source.
- `--count` is an upper bound. A quiz with fewer distinct prompts reports the shortfall. With `--format canvas-csv` the notice goes to stderr.
- Does not call external AI services.

## `zw web`

| Command          | Description                    | Example                                  |
| ---------------- | ------------------------------ | ---------------------------------------- |
| `zw web inspect` | Preview or inspect URL headers | `zw web inspect https://example.com`     |
| `zw web fetch`   | Preview or fetch URL body      | `zw web fetch https://example.com --yes` |

Safety:

- Network requests are not sent by default.
- Use `--yes` to make the request.
- Redirects are not followed automatically, so the confirmed target remains the
  only requested URL.
- Fetch output is previewed up to 4,000 characters, and native streaming
  responses stop after 1 MiB by default. JSON output reports whether the
  observed body length is exact.

## Contract Guards

The CLI derives available action contracts and schema paths from domain declarations in `packages/cli/src/command-contracts.ts`. `packages/cli/src/command-catalog.ts` supplies the input limits, examples and options used for validation and discovery.
Every registered command must keep action help available in both human and JSON
forms. Every runnable JSON command except help must also register a versioned
result schema, and the JSON contract gate validates both package and real CLI
output against it.

The `corepack pnpm verify` script runs build, JSON contract checks, CLI smoke,
tests, lint, format check, release readiness, and package dry-run. The smoke
check in `scripts/verify-cli-smoke.mjs`
exercises the built CLI across init, doctor, config, AI provider preview, dev
Git previews, data, document, automation, plugin, and web preview paths.
`scripts/verify-local.ps1` and `scripts/verify-local.sh` add frozen install and
`git diff --check` before pushing.

Domain packages also declare capability ledgers. The boundary guard test checks
source imports and package manifests so feature packages do not import each other
directly, shared packages do not depend on feature packages, and no package
depends on the CLI.

## Foundation quality contracts

[Real-input and reliability spec](ZW_FOUNDATION_QUALITY.md) defines DOCX/PDF/table
limits, cancellable streaming, Git assistance labeling, and compact human plans.
The full operation-plan JSON and every sensitive target remain unchanged.
[Practical workflows](../WORKFLOWS.md) compose existing actions with separate
approval boundaries; [composition ownership](ZW_COMPOSED_JOBS.md) stays in the CLI.
