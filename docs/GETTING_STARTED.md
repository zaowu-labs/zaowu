# Getting Started

This guide starts with the published CLI. Repository development instructions are provided separately below.

Upgrading from 1.x? [Refresh saved previews and update TypeScript integrations](UPGRADING_2.md).

## Requirements

- Node.js 20.19.0 or newer
- Git for developer commands
- pnpm is only required for repository development; doctor reports it as optional for CLI use.

Mac users can follow [macOS setup and workflows](MACOS.md) for architecture,
Terminal PATH, Apple Git, and clipboard examples.

## Find a task

Run `zw help --search sample` or `zw help doc --search links` to find a command, a copyable example and action help. Chinese terms such as `表格抽样` also work. A project or global `defaults.output: json` selects JSON for normal commands and errors. Use `--human` to read one result or `--raw` to pipe a supported command's payload.

## Install

```bash
npm install -g @zaowu-labs/cli@2.0.0
zw --version
zw doctor
```

To try the CLI without installing globally:

```bash
npx --package @zaowu-labs/cli@2.0.0 zw --help
```

### npm 12: `EALLOWREMOTE`

npm 12 disables remote URL dependencies by default. ZaoWu's XLSX support uses
SheetJS 0.20.3, pinned to its official distribution:
<https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz>.

If installation reports `EALLOWREMOTE`, allow URL dependencies for that command:

```bash
npm install -g --allow-remote=all @zaowu-labs/cli@2.0.0
zw --version
zw doctor --json
```

For a single invocation:

```bash
npx --allow-remote=all --package @zaowu-labs/cli@2.0.0 zw --help
```

`--allow-remote=all` permits URL dependencies for that command, without changing
global npm configuration. Review the pinned URL before opting in. See npm's
[`allow-remote` policy](https://docs.npmjs.com/cli/using-npm/config/#allow-remote).

## First Project

Preview config creation:

```bash
zw init
```

Create `zw.yml` only when confirmed:

```bash
zw init --yes
```

Check the environment and config:

```bash
zw doctor
zw config validate
zw config migrate
```

## Prepare local inputs

From an empty demo directory, create small document and table inputs:

```bash
node -e "require('node:fs').writeFileSync('zaowu-demo.md', '# Project notes\n\n## Tasks\nReview the release.\n', {flag:'wx'})"
node -e "require('node:fs').writeFileSync('zaowu-demo.csv', 'name,amount\nalpha,12\nbeta,18\n', {flag:'wx'})"
zw doc outline zaowu-demo.md
zw data schema zaowu-demo.csv
zw data sample zaowu-demo.csv --rows 1 --json
```

Existing files are preserved. Document output lists headings, the table schema
identifies text and numeric columns, and the sample JSON contains one data row.
These operations read the inputs without writing results or using a model.

## Common Workflows

Inspect input through the local Echo demonstration provider (no model inference):

```bash
zw ai ask "Explain this project" --provider echo
zw ai ask "Show input" --file zaowu-demo.md --provider echo
zw doc extract zaowu-demo.md --json | zw ai ask "List next actions" --stdin --provider echo --json
zw ai providers
```

Use OpenAI only through environment variables:

For bash/zsh, set `export OPENAI_API_KEY="your-key"`. For PowerShell, use
`$env:OPENAI_API_KEY="your-key"`. Then preview before confirming:

```bash
zw ai ask "Explain ZaoWu" --provider openai
zw ai ask "Explain ZaoWu" --provider openai --yes
```

Do not put API keys or tokens in `zw.yml`.
Network providers preview by default, require `--yes`, and are additionally
guarded inside `packages/ai` so internal callers cannot bypass confirmation.
The preview reads the selected file or standard input and reports combined input
size. Choose `--stdin` for a pipe or file redirection, and supply the same text
again with the full confirmation command. An empty pipe, invalid UTF-8, or
combining `--file` with `--stdin` produces an actionable error.

For scripts, `--raw` writes only the completed answer to stdout. Previews and
errors use stderr. Preview keeps its ordinary exit status, so check for a
nonempty result before passing an answer to a command that writes or publishes it.

Ollama also uses HTTP, even when it runs on localhost, so it follows the same
preview-first rule:

```bash
zw ai ask "Explain ZaoWu" --provider ollama
zw ai ask "Explain ZaoWu" --provider ollama --yes
```

Review Git state without modifying it:

```bash
zw dev status
zw dev review
zw dev review --staged
zw dev commit
zw dev sync
```

Review output includes change categories, diff hunk summaries, deterministic
risk signals, and recommended validation commands so the next check is explicit.
Worktree review lists untracked files by name; stage them when you need full Git
diff context.
`zw dev sync` previews the fetch and hard reset to `origin/<branch>`. Review
the branch, tracked edits, local-only commits, and any untracked or ignored paths
the reset would replace. Those risks require `--discard-local` in addition to
`--yes`. Keep a copy of any work you want to save before confirming. On a
case-insensitive volume even `Notes.txt` can obstruct a tracked `notes.txt`.
The command checks the fetched branch again before resetting. If it reports a
changed plan, run `zw dev sync` again and inspect the new preview.
See the [sync specification](experience/ZW_DEV_SYNC.md).

Work with supported documents. Text, Markdown-like files, HTML, PDF, and DOCX
are handled as extracted text in this foundation version. HTML headings and
lightweight table rows retain useful structure:

```bash
zw doc summary zaowu-demo.md
zw doc outline zaowu-demo.md
zw doc search zaowu-demo.md Tasks
```

For a TextEdit plain-text export, use `.txt`. UTF-8 and UTF-16 with a
byte-order mark are supported. `zw doc outline` lists Markdown headings outside
code blocks. In a development checkout, `zw doc summary` ranks local passages and
cites extracted line numbers. Try `zw doc summary report.md --focus budget --points 2`,
then `zw doc search report.md budget --context 2` to inspect nearby text.

Work with CSV, TSV, or XLSX data. XLSX reads the first worksheet by default and
supports `--sheet <name>` when a workbook has multiple sheets:

```bash
zw data inspect zaowu-demo.csv
zw data inspect workbook.xlsx --sheet Q1
zw data schema zaowu-demo.csv
zw data sample zaowu-demo.csv --rows 3
zw data clean zaowu-demo.csv --output clean.csv
zw data clean zaowu-demo.csv --output clean.csv --yes
```

For Excel's Unicode Text export, give the tab-separated file a `.tsv` suffix.
ZaoWu reads UTF-8 and BOM-marked UTF-16 CSV or TSV. To generate UTF-8 CSV, run
`zw data clean sales.tsv --output sales.csv`. For a workbook, use
`zw data sheets workbook.xlsx` to see the exact worksheet names, then quote the
name when passing `--sheet`. A `.csv` or `.tsv` output suffix selects the
delimiter. The preview shows the physical destination directory even when you
opened the project through a symbolic link. Confirm after checking that path.

Blank and duplicate headers are normalized to stable names such as `column_3`
and `name_2` before schema or sample JSON is produced.
Schema inference also recognizes valid calendar dates, percentages, and common
currency values while preserving the original cell text.

The `examples/` paths below require a repository checkout. Installed CLI users
can substitute their own workflow or plugin manifest paths. Validate and preview
automation workflows:

```bash
zw auto validate examples/workflows/message.yml
zw auto plan examples/workflows/message.yml
zw auto run examples/workflows/message.yml
zw auto plan examples/workflows/write-file.yml
```

Workflows default to `version: 1`; unsupported explicit versions produce a
warning and remain visible in validation and plan output.
Workflow `permissions` can declare `shell`, `fileWrites`, and `network` as
`blocked` or `prompt`. In this foundation version, shell steps still stay
blocked even when `permissions.shell: prompt` is present. Structured
`writeFile` steps may create a new file only when `fileWrites: prompt` is
declared and the run is confirmed with `--yes`. Absolute paths, parent-directory
escapes, existing targets, and linked directories that resolve outside the
workflow directory are refused. JSON output includes the runtime `policy` and
execution `sandbox`, including the resolved workflow-directory boundary.
`zw auto plan --json` includes per-step `operationPlan` entries so automation
can inspect risk and planned execution before anything runs.

Manage local plugin manifests:

```bash
zw plugin validate examples/plugins/hello
zw plugin validate readme-gen
zw plugin install readme-gen
zw plugin install readme-gen --yes
zw plugin list
```

Local plugin manifests may declare `schemaVersion: 1`. Unsupported schema
versions, duplicate command names, and invalid command summaries are reported
before installation from a local source. Plugin commands are not executed in
this foundation version.

## Safety Defaults

- File writes preview by default.
- Confirmed document and data writes refuse to overwrite inputs or existing
  outputs.
- Network requests preview by default.
- Network AI requests preview by default and require `--yes`.
- Plugin install/remove previews by default.
- Confirmed plugin install refuses existing manifests, and confirmed plugin
  remove refuses missing manifests.
- Automation shell steps are detected but not executed. Structured file writes
  are confirmation-gated, sandboxed, and create-only.
- Git status, review, and commit preview are read-only. `zw dev sync --yes`
  performs the explicitly previewed fetch and hard reset only when no discard
  risk exists; otherwise add `--discard-local`.
- Config rejects secret-like keys such as `token`, `password`, and `apiKey`.
- Sensitive JSON outputs include a schema-versioned `operationPlan` that lists
  subjects, reads, writes, deletes, network requests, secrets, execution,
  confirmation requirements, and a stable fingerprint.
- For stricter automation, preview first and confirm with
  `--yes --plan-fingerprint <operationPlan.fingerprint>` so changed plans fail
  before writing files or sending network requests.
- File input/output paths resolve against the command's working directory and
  appear as absolute paths. Confirm in the same project; preview again after a
  directory change or upgrade from an older relative-path plan. Config confirmation
  also binds the original text, including comments, before complete-file replacement.
- Config, plugin, and teaching files are limited to one MiB. Workflows have a
  four-MiB byte cap and one-million-character text cap. Only workflow version 1
  can authorize file writes; shell/network steps remain blocked.
- Explicit provider errors and unfinished answers fail even when HTTP status is
  200 and text exists. Partial output is incomplete; review the error and retry
  deliberately. ZaoWu does not automatically continue or resend that answer.
- Versioned JSON contracts are documented in `docs/JSON_CONTRACTS.md`; public
  machine output should evolve additively unless the schema version changes.

Use `--json` for machine-readable output and `--help` on any command for
command-specific usage.

### Save a complete model answer

```bash
zw ai ask "List decisions and next actions" --file report.md --provider ollama --output actions.md
```

Inspect the disclosed input, endpoint, and output, then copy its full confirmation
command. The output directory must already exist and be writable. Only a complete
answer creates the private UTF-8 file; existing files/links are preserved. `--dry-run`
also previews local Echo saving. JSON adds `outputPath` and `wroteFile` only when
saving was requested. A failed save after generation does not retry the provider.

For an offline demonstration, use `--provider echo`. Human terminal output shows
control characters visibly; JSON and saved answers keep the original text.

## Analyze a document table locally

Inspect `zw doc tables notes.docx` first. To export one table, select its number.
If the header row contains a unique `series` column with merged group labels,
you can repeat just those labels. Keep measures unfilled.

```sh
zw doc tables notes.docx --table 1 --raw --fill-merged series | \
  zw data analyze --stdin --metric value --group-by series --trace
```

An invalid number is excluded from the mean. Inspect the indicated CSV lines
or pass the original Excel file to `zw data analyze` to get worksheet rows and cell addresses for individual fields.
See the [local workflows](WORKFLOWS.md) for an example and a CI review check.

## Repository development

The workspace pins pnpm `10.34.9` through Corepack. Check `corepack --version`
first. If the command is missing, install it with `npm install -g corepack`.
[Node.js 25 and later omit Corepack](https://nodejs.org/download/release/v25.8.0/docs/api/corepack.html).
Then run these commands from the checkout:

```bash
corepack install
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm --silent zw --help
```

In this checkout, substitute `corepack pnpm --silent zw` for `zw` in the examples
above. Published CLI users can run the `zw` examples directly.

## Validation

Run these before committing:

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm verify
```

This gate also checks `examples/` against runtime parsers, validates the schema
files, generates temporary PDF/DOCX/XLSX fixtures for CLI checks, and installs
the packed CLI into a temporary project before running `zw`. It also checks
versioned package and CLI JSON contracts against command-output schemas, plus
release-facing package metadata before package dry-run.

Windows:

```powershell
.\scripts\verify-local.ps1
```

macOS or Linux:

```bash
sh ./scripts/verify-local.sh
```

## Common Errors

`ZaoWu config not found.`

Run:

```bash
zw init
zw init --yes
```

`No staged changes found.`

Run:

```bash
git add <files>
zw dev commit
```

`Data format is not supported yet.`

Use `.csv`, `.tsv`, `.json`, or `.xlsx`. XLSX reads the first worksheet by default; pass
`--sheet <name>` when you need a specific worksheet.

`Document format is not supported yet.`

Use `.txt`, `.md`, `.markdown`, `.csv`, `.json`, `.yml`, `.yaml`, `.html`,
`.htm`, `.pdf`, or `.docx`. PDF and DOCX are extracted as text.

`Workflow format is not supported yet.`

Use `.json`, `.yml`, or `.yaml` workflow files for `zw auto`.

## Command recovery

- `zw help <domain> <action>` and `zw <domain> <action> -h` show the same help.
- `-V` shows the version. Short aliases stop being options after a literal `--`.
- Boolean flags have no assigned values. Omit `--yes` to preview; writing
  `--yes=false` or `--dry-run=1` returns `OPTION_VALUE_INVALID` before execution.
- Extra targets return `ARGUMENT_UNEXPECTED`. For example, use
  `zw data clean input.csv --output output.csv`, rather than two positional paths.
- Quote a multiword config value: `zw config set project.name "My project"`.
  Config write and migration previews print a copyable command with a fingerprint.
- Confirmation commands use POSIX shell quoting on macOS/Linux and PowerShell
  quoting on Windows. Literal prompt text follows `--` so option-like text stays
  input.
- Invalid project/global configuration is reported rather than silently choosing
  Echo. `--provider` explicitly overrides provider preferences. Without a project
  config, AI commands can still use an optional global preference; doctor checks
  that same provider.

## Check for missing or disabled tests

Run `zw dev review --staged --strict` with the implementation and test staged together. Changing code in `packages/<name>/src` while only deleting or commenting out its assertions leaves a `Tests not detected` warning. A test elsewhere can still leave `Package tests not detected` for the affected package. For `Disabled test marker added`, inspect the reported JS/TS lines for `test.skip` or `it.todo` and run the relevant tests.

## Check local Python callers

Run `zw dev review --worktree --impact --strict`. A change from `def score(n, weight=1)` to `def score(n, *, weight=1)` breaks `score(12, 3)`. Check the reported file and line, try `score(12, weight=3)` and rerun. The parser reads tracked source locally. It never imports the project. Use the project's own tests for decorators, dynamic attributes, parameter unpacking and runtime search paths.

For `def report(path, *rows, unit)`, the call `report(path, *rows)` always misses the required keyword. Try `report(path, *rows, unit="ms")`. In `report(path, *rows, **options)` the keys may change the outcome. Check the skipped call locations even when strict mode passes. The report follows direct imports inside functions, including local aliases.

## Combine tables on consecutive PDF pages

Use `zw doc tables readings.pdf` to check the table numbers, page numbers, headers and units. If tables 2 through 4 form one series, try

```bash
zw doc tables readings.pdf --table 2-4 --raw
zw data analyze readings.pdf --table 2-4 --metric value --trace --json
```

A range uses table numbers. Each selected table must be on the next page with the same headers in the same order. Check that units and meaning also agree. For different headers or a page gap, select one table at a time. CSV keeps one header. The analysis includes record offsets in `documentTable.segments`. Traces use the original table, page and local row. Repeat `--borderless` throughout if using inferred columns.

## Compare two measurements

Run `zw data analyze readings.csv --metric time --correlate size --trace`. The output compares linear association (Pearson) and rank association (Spearman) on the same complete pairs. Ties receive their average ranks. Both coefficients are null if fewer than three pairs remain or a column is constant. Inspect exclusions before drawing conclusions. Neither statistic establishes causation.

In the repository, try `corepack pnpm --silent zw data analyze examples/data/deliveries.csv --metric freight --correlate units --trace`. The ten pairs yield a Pearson coefficient around −0.028 and a rank coefficient around 0.787. The order tends to agree even though linear association is weak. Check record 7 at CSV line 8 against the accompanying notes before interpreting the difference.

## Compare a revision before accepting it

Run `corepack pnpm --silent zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id`. Reading `001` changed from 28 to 29. The CSV line and the original Markdown line appear together. For missing or duplicate identifiers, check the indicated source and use a column unique in both inputs. Add `--strict --json` to fail on differences and keep the report on stdout. See [the data guide](../packages/data/README.md#compare-two-versions) for column selection and limits.

For new code files, `zw dev review --worktree --impact --include-untracked` reads eligible nonignored modules locally before staging them. The report identifies which new paths were read. Leave the flag off to list names only. Strict mode still warns that the paths are untracked.

## Check standalone edits, wrapped text and formulas

`zw dev review --worktree --impact` checks supported JS/TS diagnostics in edited standalone files and reports them separately from caller counts. Include eligible new files locally with `--include-untracked`.

Try `corepack pnpm --silent zw doc search examples/docs/wrapped.md "release window" --join-lines --context 1`. Both lines are marked. Use `--json` for the inclusive source range. Markdown, plain text and text-layer PDFs support this option.

For workbooks with a shared literal identifier, try `zw data compare before.xlsx after.xlsx --key id --formulas`. Saved results can be stale or missing. Expression comparison looks for changes to the calculations even when their saved results agree. See [limits and examples](experience/ZW_LOCAL_EVIDENCE.md).

## Follow all results

Run `zw help --search jsonl` for examples. From a source checkout, try these read-only commands.

```sh
corepack pnpm --silent zw doc search examples/docs/wrapped.md "release window" --join-lines --context 1 --jsonl
corepack pnpm --silent zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id --jsonl
```

For a single JSON object, replace `--jsonl` with `--json` in the search example. Both formats can be piped to a slow reader. Check the exit code. If you see `OUTPUT_WRITE_FAILED`, discard partial output and check the destination before retrying.

The second command locates the change to `001` in both files and gives full rows for `002` and `005`. Look for one added, one removed, one changed and two unchanged records in the last line. Discard a stream without a final summary. Check for private values before sharing. See [JSON Lines](JSON_CONTRACTS.md#json-lines).

Before shipping a JS or TS package, check what a downstream user can still import.

```sh
zw dev review --worktree --public-api
zw dev review --staged --public-api --strict --json
```

If the report says `Calls with 0 arguments are no longer accepted` for `read`, try the old `read()` call in a consumer. Restore a default or overload when that call should still work. For an unchecked entry, verify the export target in `package.json` and whether it is present in the selected Git snapshot. `--public-api` already includes `--impact`.

When a function keeps the same argument count, check for `parameter-type` or `return-type`. For example, requiring a formerly optional `tag` can break the first parameter. Look for `Parameter 1` and `Check tag.` Restore the optional field if old inputs remain valid. For an unchecked type, compile a downstream example with its usual dependencies.

Suppose `load()` returns a promise for a page of readings. Removing optional units and comments can break readers of `rows[0].unit` and `rows[0].note`. One `lost-member` finding lists `rows[].unit` and `rows[].note` together. Each finding shows up to five examples. If it says `and more`, compile the downstream project to check the remaining reads.

If a public `Options` type now requires `limit`, `type-input` points to the old objects that may need a value. If a required result field becomes optional, `type-output` tells you to check existing readers. `lost-member` identifies a missing optional property. A missing default on `Page<T = string>` can trigger `type-arity` for code using `Page` without a type argument. Restore a compatible default or migrate those consumers.

For platform types such as `Buffer` or `HTMLElement`, inspect `Type environments`. A package with `@types/node` declared on both sides normally uses the built-in Node 20 model. A direct `types: []` in `tsconfig.json` disables that automatic selection. Browser types come from an explicit DOM library setting or reference. Check the selected revisions and type environment before investigating a missing declaration in the consumer build.

In a large `zw dev review --worktree --impact`, start with the suggested locations. The report separates large hunks from line warnings and counts matching lines in tests, scripts and other paths. If a file operation reports `also lines 8–10`, check those lines as well as the first. The same rule counts once per hunk. `--impact` can find a call like `move(src, dst)` even when `import { rename as move } from 'node:fs'` is outside the patch. Plain reviews and commit previews only see the patch.

For the missing-test check, `--impact` ignores verified changes to ordinary standalone comments and blank lines between JS/TS statements in both code and tests. Stage a new test with the source or include its contents with `--worktree --impact --include-untracked`. A listed path alone cannot satisfy the test check. Use `--json` for every finding and `--strict` to fail a check on any warning, new diagnostic or incomplete caller check.

## Check an apparent reversal

```sh
corepack pnpm --silent zw data analyze examples/data/bench-series.csv --metric score --trend day --group-by bench
corepack pnpm --silent zw doc summary examples/docs/wrapped.md --focus 发布日期
```

Both groups gained 10 points, yet the average dropped by 36.67. The change in their shares accounts for −46.67 points using the first day as the reference. The report also flags missing dates and explains why a zero or negative starting mean has no relative percentage.

If each row holds a batch mean, compare the two ways to average it.

```sh
corepack pnpm --silent zw data analyze examples/data/bench-batches.csv --metric score --weight samples --group-by bench --trend day
```

Across four batches, the daily average rises from 45 to 55 when each batch has equal weight. Weighting by the number of samples recovers the decrease from 68.33 to 31.67 in the twelve original observations. Use the count that went into each mean. A batch total needs a different calculation. Add `--trace` to locate excluded weights, or `--json` to compare `trend.direction` with `trend.rowDirection`.

The summary preserves lines 3–4 of the source. Focused summaries automatically consider soft wraps in Markdown, plain text and text-layer PDFs. Use search to inspect all occurrences.

When changing a required property to an optional one, use `zw dev review --worktree --impact --strict`. Look for nullable access or invocation sites. A required return that can be skipped also needs review. Check the reported file and line with the project's own compiler.

## Check a calibration change

From a built checkout, inspect the sample log. Rig A has two measurements with a mean of 0.0013. Rig B has one usable measurement. The trace points to `pending` on physical line 4.

```sh
corepack pnpm --silent zw data analyze examples/data/calibration.jsonl --metric elapsed --group-by rig --trace
corepack pnpm --silent zw data analyze --stdin --format jsonl --metric elapsed --trace < examples/data/calibration.jsonl
```

Use `.jsonl` or `.ndjson` for one UTF-8 object per line. Remove duplicate top-level fields within each record before reading either JSON format. Sample checks also validate the tail. Choose `--jsonl` for output from search or comparison only.

`zw dev review --worktree --strict` flags a change from `dt < 1.25e-3` to `dt < 0.0015`. Writing the original number as `0.00125` alone keeps the same value. To check the source report use `zw doc search report.pdf tolerance --context 2`. Each result includes the page and context stops at the page edge. Try all three steps in a temporary repository with `corepack pnpm eval:workflows`.

## Grouped headings and repeated identifiers

```sh
zw doc tables examples/docs/trials.html --header-rows 2
zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
zw data compare examples/data/measurements-before.csv examples/docs/measurements.html --against-table 1 --key series --key day --fill-merged series
```

The first command shows the joined column names. The analysis excludes the pending reading in physical row 6, column 4. Series A averages 12 and series B averages 16. The comparison matches by series and day. It finds the reading that changed from 12 to 14 and reports the switch from series C to B as one removal and one addition. Inspect the original grid with `zw doc tables <file> --json` if headers overlap the data or labels are ambiguous.

### Two heading rows in Excel

Use your workbook in place of `trials.xlsx`. To reproduce the example, place the [HTML table](../examples/docs/trials.html) at C4 in a blank sheet. Preserve the merged cells and store `01` and `02` as text. Start with `zw data inspect trials.xlsx`. A merge at C4:C5 suggests checking where the first observation begins.

```sh
zw data inspect trials.xlsx --header-rows 2 --json
zw data analyze trials.xlsx --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
zw data compare trials.xlsx examples/docs/trials.html --header-rows 2 --against-table 1 --against-header-rows 2 --key series --key run --fill-merged series --strict
```

Inspect `headerGrid` for the original labels and `columns` for usable names. The second command repeats `series` only inside its vertical merges. It identifies `pending` in F9. The comparison selects the two depths independently. With the original layout and values, four records match by series and run.

Preview the export with `zw data clean trials.xlsx --header-rows 2 --raw`. The output has one header row and keeps the original blank body cells. A row containing only a formula without a saved result or an error remains a missing observation in analysis. `--sequence` reports a gap. If a cell lies outside the saved range, save a fresh copy with all records included. The CLI stops before streaming changes or writing a partial file.

### Compare identifiers from Word and Excel

With a unique `id` in the first Word table and Excel worksheet, inspect both inputs before comparing them.

```sh
zw doc tables readings.docx --json
zw data sample readings.xlsx --json
zw data compare readings.docx readings.xlsx --table 1 --key id --strict --jsonl
```

Check the exit code and the summary's `identical` field. A decoding failure leaves standard output empty. If `DOCUMENT_READ_FAILED` or `DATA_READ_FAILED` mentions text encoding, check the input path in `why` and save a new copy with UTF-8 or byte-order-marked UTF-16 XML. Workbook XML checks include unselected sheets.

## Check JSON field types

Run this example in the repository to see how a measurement can change type while its displayed digits stay the same.

```bash
corepack pnpm --silent zw data compare examples/data/calibration.jsonl examples/data/calibration-typed.jsonl --key rig --key run --json-types --strict
```

The report locates line 2 in both files. For rig `B` and run `001`, `elapsed` changed from the number `0.00125` to the string `"0.00125"`. Strict mode exits 1 with one changed cell and three unchanged records. Remove `--json-types` to compare text instead. All four records then match. Use two JSON, JSON Lines or NDJSON inputs. A key changing type counts as a removal and an addition.

## Check a field migration

After a rename, run `zw dev review --worktree --impact --strict`. For TS7053 inspect the indicated access, for example `row['sample_id']`, and the upstream type. Check the guide with `zw doc search guide.docx sample_id --context 1`. The line numbers refer to the plain-text conversion.

```sh
corepack pnpm --silent zw data compare examples/data/calibration.jsonl examples/data/calibration-revised.csv --key rig --key run --map-column rig=device --map-column elapsed=duration_s
```

The compound key identifies run 002 on device A. The value changed from 0.0014 on line 3 to 0.0015 on line 4. The three other records match. Verify units before pairing headers. See [the field migration workflow](experience/ZW_FIELD_MIGRATION.md) for strict checks, ambiguous names and examples.

## Trace a renamed status

If the allowed values change from `active | idle` to `ready | idle`, review each TS2367 comparison or TS2678 switch case reported by `zw dev review --worktree --impact --strict`. Confirm how the caller should handle the new value. Rerun the review after fixing the branch.

```sh
corepack pnpm --silent zw doc search examples/docs/status.md active --whole-word --context 1
corepack pnpm --silent zw doc summary examples/docs/status.md --focus active --whole-word
corepack pnpm --silent zw data analyze examples/data/status.csv --where phase=active --metric ms --trace
```

Search and summary both cite line 5. Matching ignores case, preserves underscores inside words and does not segment continuous Chinese text. The analysis selects four of seven rows. Three measurements average 12 ms. Source record 4 (line 5) contains `pending`.

Use `--where run=005 --where run=006` alongside `--where phase=active` to average just these two runs (13 ms). Values are trimmed and case-sensitive. Use `--where phase=` for missing data. Check `zw data sample` for spelling and leading zeros if no rows match. Filter values appear in reports and can appear in shell history. See the [workflow and limits](experience/ZW_STATUS_MIGRATION.md).

If a group name spans multiple rows, the default grouping uses the original cells. Check the warning before interpreting the mean. After confirming that the label applies to every row of its vertical merge, pass `--fill-merged`. Ordinary blanks stay blank. The document example selects rows 3 and 4 for an average of 12.

In an XLSX file, use `zw data analyze trials.xlsx --metric score --group-by team --fill-merged team --trace`. A shared team label above scores of 10 and 30 now gives a mean of 20 for both records. Use `zw data compare prior.csv trials.xlsx --key team --key run --fill-merged team --strict` to check the same records against a flat file. For a shared measurement, date, weight or correlation value, provide a separate value for each record in a copy.

```sh
corepack pnpm --silent zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --where series=A --fill-merged series --trace
```

## Check a revised guide

```sh
corepack pnpm --silent zw doc compare examples/docs/status.md examples/docs/status-revised.md --context 1
zw doc compare draft.docx final.pdf --strict --jsonl
```

Line 5 changes from “Replace active with ready before the next import.” to “Use ready for new imports.” The minus line cites the earlier text and the plus line cites the replacement. `--context 1` adds an unchanged line on either side. Add `--strict` to fail CI on different text. A completed difference keeps its report on stdout and exits 1. A read error appears on stderr.

The [comparison](experience/ZW_DOC_COMPARE.md) accepts two supported document paths, including Word and searchable PDFs. PDF evidence includes physical page numbers. The result concerns extracted text only. Fonts, pictures, layout and link targets behind a label may change without a text difference. `--ignore-space-change` trims and collapses spaces and tabs within each line. Omit it for indentation-sensitive content. If exact alignment exceeds the work budget, compare corresponding sections separately. Use `zw data compare` for rows identified by keys.
