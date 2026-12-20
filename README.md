<div align="center">

# 🛠️ ZaoWu / 造物

**面向开发者和技术创作者的本地优先 AI 工作工具箱。**

One CLI for development, documents, data, teaching, and controlled automation.

[![Version](https://img.shields.io/badge/version-2.0.0-blue.svg)](package.json)
[![CI](https://github.com/zaowu-labs/zaowu/actions/workflows/ci.yml/badge.svg)](https://github.com/zaowu-labs/zaowu/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-green.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-orange.svg)](package.json)

</div>

[中文上手指南](docs/GETTING_STARTED.zh-CN.md) · [Getting started](docs/GETTING_STARTED.md) · [升级到 2.0 / Migration](docs/UPGRADING_2.md)

ZaoWu brings repeated technical work under one entry point: `zw`. Review Git
changes, extract document content, inspect tables, draft teaching material, and
preview automation with consistent commands, configuration, errors, and JSON
output. Choose a model provider when a task needs AI.

Sensitive operations preview by default or require explicit confirmation. The
operation plan shows the files, network targets, and actions involved before you
confirm. Local document and data commands work without a model account.

## Quick Start

Requires **Node.js 20.19+**. Git is needed for developer commands. pnpm is only
needed for repository development.

On a Mac, see the [macOS setup and workflows](docs/MACOS.md) for Apple Silicon,
Intel, Terminal PATH, and clipboard pipelines.

```bash
npm install -g @zaowu-labs/cli@2.0.0
zw --version
zw doctor
zw teach plan "Git staging"
```

`doctor` checks your environment. The teaching command prints a local lesson
outline and works before project setup. Run `zw --help` to see all domains.

**npm 12:** XLSX support uses the pinned official
[SheetJS 0.20.3 tarball](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz).
If npm reports `EALLOWREMOTE`, allow URL dependencies for this installation:

```bash
npm install -g --allow-remote=all @zaowu-labs/cli@2.0.0
```

The flag applies to that command only. See the
[installation guide](docs/GETTING_STARTED.md#install) for details.

To try help without a global install:

```bash
npx --package @zaowu-labs/cli@2.0.0 zw --help
# With npm 12:
npx --allow-remote=all --package @zaowu-labs/cli@2.0.0 zw --help
```

Find a command by task in English or Chinese:

```bash
zw help --search 抽样
zw help doc --search links
```

Each match includes an example and its action help. Use `--human` for a
readable report or `--json` for a structured result in scripts.

### Set up a project

Run these from your project directory:

```bash
zw init
zw init --yes
zw doctor
```

`zw init` previews the file. `--yes` creates it. An existing `zw.yml`, `zw.yaml`,
`zaowu.config.json`, or `.zaowurc` is preserved. `doctor` reports setup issues
and recovery steps; an absent pnpm installation is optional for CLI users.

### Get a useful local result

In an empty demo directory, create two small inputs. Existing files with these
names are preserved by exclusive creation:

```bash
node -e "require('node:fs').writeFileSync('zaowu-demo.md', '# Project notes\n\n## Tasks\nReview the release.\n', {flag:'wx'})"
node -e "require('node:fs').writeFileSync('zaowu-demo.csv', 'name,amount\nalpha,12\nbeta,18\n', {flag:'wx'})"
zw doc outline zaowu-demo.md
zw data schema zaowu-demo.csv
zw data sample zaowu-demo.csv --rows 1 --json
```

The document command lists headings. The schema identifies `name` as text and
`amount` as numeric. The sample returns one row as structured JSON. These
commands read the inputs without changing them or calling a model.

To preview cleaning a sheet exported as Unicode Text from Excel, give the
tab-separated file a `.tsv` suffix and run `zw data clean sales.tsv --output sales.csv`.
The preview shows the physical destination. Text documents, CSV and TSV accept
UTF-8 and UTF-16 with a byte-order mark. [macOS export examples](docs/MACOS.md)

Inside a Git repository:

```bash
zw dev status
zw dev review
zw dev commit
```

Review summarizes available changes; commit suggests a message from staged
changes. If there are no changes, the error explains what to prepare. These
three commands keep Git state unchanged. To align the local branch with
`origin/<branch>`, run `zw dev sync` for a preview. Check the branch and any
tracked edits, local commits, or obstructing untracked and ignored paths before
confirming the hard reset. [Sync behavior](docs/experience/ZW_DEV_SYNC.md)

### Choose AI explicitly

```bash
zw ai providers
zw ai ask "Explain this project" --provider echo
zw ai ask "Review these notes" --file zaowu-demo.md --provider openai
```

Echo demonstrates the supplied input locally. OpenAI, Anthropic, and Ollama are
real model providers. The OpenAI example previews the request; sending it needs
the provider environment setup and explicit confirmation. Copy the confirmation
command from the preview to bind it to the exact input and plan.

Use `--stdin` to pass another command's output directly to AI. This example
uses the demo CSV above.

```bash
zw data schema zaowu-demo.csv --json | zw ai ask "Describe the table" --stdin --provider echo --json
```

For network previews, supply the same piped text again with the displayed
confirmation command.

You can save a project preference after initialization:

```bash
zw config set ai.provider ollama
```

This also previews first and prints the exact command to apply the change.
Provider precedence is explicit `--provider`, project preferences, global
preferences, then Echo. Invalid configuration produces a recovery error.
Human model answers stream; Ctrl+C cancels. `--json` stays one complete result.
To save a reusable answer without CLI headings:

```bash
zw ai ask "List decisions and next actions" --file report.md --provider ollama --output actions.md
```

Review the input, endpoint, and output path, then copy the full confirmation
command. The destination directory must exist; existing files are preserved.
Only a completed answer creates the UTF-8 file. Cancellation or generation
failure leaves no answer file; local Echo output also previews before writing.
See [provider setup](docs/GETTING_STARTED.md#common-workflows) and the
[report, spreadsheet, and Git recipes](docs/WORKFLOWS.md).

## Current Capabilities

| Domain   | Useful commands                                                                   | Current behavior                                                                 |
| -------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `ai`     | `providers`, `ask`                                                                | Echo, Ollama, OpenAI, Anthropic; previewed requests and complete-answer saving   |
| `dev`    | `status`, `review`, `commit`, `sync`                                              | Git inspection, heuristic or AI review, commit suggestions, guarded sync         |
| `doc`    | `extract`, `convert`, `summary`, `outline`, `search`, `compare`, `scan`, `tables` | Document extraction, conversion, search, local summaries and revision comparison |
| `data`   | `inspect`, `analyze`, `schema`, `sample`, `sheets`, `compare`, `clean`            | CSV, TSV, JSON, JSON Lines, workbook inspection and document table comparison    |
| `auto`   | `validate`, `plan`, `run`                                                         | Workflow messages and bounded new-file writes; shell execution stays blocked     |
| `web`    | `inspect`, `fetch`                                                                | Previewed HTTP requests with bounded responses and redirect rejection            |
| `teach`  | `plan`, `quiz`                                                                    | Template-based teaching outlines and practice-question drafts with CSV output    |
| `plugin` | `validate`, `install`, `list`, `remove`                                           | Local plugin manifest management; manifests do not execute plugin code           |
| `config` | `show`, `path`, `validate`, `get`, `set`, `migrate`                               | Project/global preferences, validation, previewed writes and migration           |

Commands use `zw <domain> <action> [target] [options]`. Discover an action with
`zw help data schema` or `zw data schema -h`; `--json` gives structured output.
See the [command catalog](docs/experience/COMMAND_CATALOG.md) for complete usage.

### Try the development CLI

The development CLI supports piping a document body directly into another tool
and exporting formatted Excel identifiers. From a built checkout:

```bash
corepack pnpm --silent zw dev review --worktree --impact --strict
corepack pnpm --silent zw dev review --staged --public-api --strict
corepack pnpm --silent zw dev review --base HEAD~1 --impact --json
corepack pnpm --silent zw data analyze examples/data/bench-series.csv --metric score --group-by bench --trend day
corepack pnpm --silent zw data analyze examples/data/bench-batches.csv --metric score --weight samples --group-by bench --trend day
corepack pnpm --silent zw data analyze examples/docs/measurements.html --table 1 --metric value --group-by series --fill-merged series --trace
corepack pnpm --silent zw doc tables examples/docs/measurements.html --raw --fill-merged series | \
  corepack pnpm --silent zw data analyze --stdin --metric value --group-by series --trend day --trace
corepack pnpm --silent zw doc scan examples/docs/scan.pdf --focus 周五
corepack pnpm --silent zw doc summary examples/docs/deliveries.md --focus 运费
corepack pnpm --silent zw data analyze examples/data/deliveries.csv --metric freight --trend day
corepack pnpm --silent zw doc convert examples/docs/report.md --format text --raw
corepack pnpm --silent zw data sample orders.xlsx --sheet Orders --display-values
corepack pnpm --silent zw auto plan examples/workflows/message.yml --strict --json
```

Use `--impact` to check tracked JS/TS and Python callers. JS/TS resolution follows
relative imports, local package exports and direct tsconfig path mappings.
For Python, check how direct callers bind positional and named arguments to local functions.
See [caller checks and combining consecutive PDF tables](docs/experience/ZW_PYTHON_AND_PAGED_TABLES.md).
Add `--strict` in CI to flag warnings, caller errors and incomplete caller checks.
For a package used outside the repository, run `zw dev review --staged --public-api --strict`. Changing `read(offset = 0)` to `read(offset: number)` can break `read()` even when every local caller supplies an argument. The [public API check](docs/experience/ZW_PUBLIC_API.md) shows the affected import, both source locations when available and an argument count to test. It also checks whether the new callable fits the previous type. Follow a field path such as `rows[].id` to inspect nested changes. The report identifies the standard libraries used for each callable comparison, including Node 20 and DOM. Verify gaps and runtime behavior in a consumer build.

To include new modules before staging, run `zw dev review --worktree --impact --include-untracked`.
This reads eligible nonignored source files locally. Without this option only untracked names are listed.

Python review follows direct imports at module and function scope. It checks fixed argument expansions and detects calls that fail for every possible expansion. For example, `report(path, *rows)` cannot supply a required keyword-only `unit`. Review the [skipped call locations](docs/experience/ZW_PYTHON_ARGUMENTS.md) when a verdict depends on runtime arguments.

Impact checks also cover edited standalone JS/TS files, including conflicting declarations, possibly absent values, optional calls and missing required returns. The report counts independently checked files separately from callers.

To locate a phrase that wraps across lines, try `corepack pnpm --silent zw doc search examples/docs/wrapped.md 发布日期 --join-lines --context 1`. The source text and line range are retained. For a focused summary of the same passage, run `zw doc summary examples/docs/wrapped.md --focus 发布日期`.

The `bench-series.csv` example above shows both groups gaining 10 points while their combined mean falls by 36.67. The report holds the first day's shares constant to separate the change within groups from the shift in observation shares. Try `zw help --search reversal`.

The four rows in `bench-batches.csv` summarize the same twelve observations. Giving each batch one vote suggests an increase from 45 to 55. Using [sample counts as weights](docs/experience/ZW_WEIGHTED_MEANS.md) recovers the decrease from 68.33 to 31.67. The report shows both readings together. Try `zw help --search 加权平均`.

Check how a release instruction changed. The [document comparison](docs/experience/ZW_DOC_COMPARE.md) shows both versions of line 5. Add `--strict` in CI to return exit 1 for changed text.

```sh
corepack pnpm --silent zw doc compare examples/docs/status.md examples/docs/status-revised.md --context 1
```

To compare a table by key across two formats, use

```sh
corepack pnpm --silent zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id
```

For every edit, changed cell or search hit, add `--jsonl` to the comparison or search command. Each line carries one record. Check for the final `summary` before using the results. Added and removed records include all parsed values. See the [stream contract](docs/JSON_CONTRACTS.md#json-lines) or run `zw help --search jsonl`.

If headers changed, pair them explicitly. Try `corepack pnpm --silent zw data compare examples/data/calibration.jsonl examples/data/calibration-revised.csv --key rig --key run --map-column rig=device --map-column elapsed=duration_s`. A single changed value remains after matching all four runs.

When two worksheets have matching results, a formula may still have changed. Use `zw data compare old.xlsx new.xlsx --key id --formulas` to check the expressions. No formulas are executed. See [evidence and limitations](docs/experience/ZW_LOCAL_EVIDENCE.md).

When a series occurs on multiple days, use both columns as the key. For multi-level headings, inspect the projected names before choosing a metric.

```sh
zw data compare examples/data/measurements-before.csv examples/docs/measurements.html --against-table 1 --key series --key day --fill-merged series
zw doc tables examples/docs/trials.html --header-rows 2
zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
```

The first command locates a reading that changed from 12 to 14 and a change of series. The last command locates a pending reading at row 6, column 4. See [matching repeated identifiers](docs/experience/ZW_COMPOSITE_KEYS.md) and [grouped headings](docs/experience/ZW_TABLE_HEADERS.md).

For an Excel workbook, start with `zw data inspect trials.xlsx --header-rows 2 --json`. Check the original heading grid and use the joined names with `--metric`. With `--trace`, field exceptions point to cells such as `F9`. See the [worksheet comparison walkthrough](docs/GETTING_STARTED.md#two-heading-rows-in-excel).

In the single-key example, reading `001` changed from 28 to 29. The comparison links CSV line 2 to Markdown line 6. See [comparison options](packages/data/README.md#compare-two-versions).

In the table example the mean of series A is 12. The last measurement needs review
on line 6 of the emitted CSV. See [reference checks and limits](docs/reviews/2026-12-16-workflow-comparison.md).

The scan command previews
on all platforms. Add `--yes` on macOS with Swift to recognize both pages
locally. Run `corepack pnpm eval:local` for synthetic caller changes,
a two-page OCR check on macOS and independently scored spreadsheet calculations.
See the [local evaluation results and limits](docs/reviews/2026-12-16-local-analysis.md).

The delivery example flags record 7. Check the amount against the two cited
passages before deciding how to handle it. See the [evaluation protocol](docs/reviews/2026-12-13-core-tasks.md)
for the offline tasks and Git history replay.

`--strict` gives CI an exit status while preserving its diagnostic report.
See the [workflow recipes](docs/WORKFLOWS.md) for file previews, pipelines,
and worksheet examples.

## Safety and Current Limits

- Use `--dry-run` to keep sensitive commands in preview mode, even with `--yes`.
  Boolean flags take no value: `--yes=false` is rejected.
- Preview fingerprints bind confirmation to the planned targets and content.
  Document/data outputs and automation file creation refuse existing targets.
  File paths are absolute; preview again after changing directories or upgrading
  from an older relative-path plan. Config updates also bind their original content.
- Network AI and web commands require confirmation. API keys belong in provider
  environment variables; ordinary config files reject secret-like keys.
- Document summaries and teaching drafts use local rules/templates. They are
  useful starting points; inspect their output before using it as finished work.
- A provider's explicit failure or incomplete-generation status is an error,
  including HTTP 200 replies containing partial text. No automatic continuation
  or retry resends an incomplete answer.
- Human terminal output displays control bytes and directional overrides visibly.
  JSON and saved answers preserve their original text. Invalid text encoding and
  malformed CSV quoting produce actionable read errors.
- Workflows currently support messages and structured new-file creation. Plugin
  management handles metadata. Broader workflow execution and distribution remain
  future work, tracked in the [roadmap](docs/ROADMAP.md).
- Production dependency auditing has no active exceptions; the DOCX dependency
  chain behind the previous exception has been removed. See the [dependency review](docs/security/dependency-review.md).

## Develop and Contribute

The monorepo uses TypeScript and pnpm `>=10.34.9 <11` through Corepack.
If `corepack` is missing, see [contributor setup](docs/GETTING_STARTED.md#repository-development).

```bash
corepack install
corepack pnpm install --frozen-lockfile
corepack pnpm verify
corepack pnpm --silent zw --help
```

See the [public API and workflow migration report](docs/reviews/2026-12-20-public-readers-and-plans.md), the [test and Office checks](docs/reviews/2026-12-20-test-and-office-evidence.md) and the [worksheet and package checks](docs/reviews/2026-12-20-worksheet-integrity.md) for reproducible examples, independent readers and compatibility limits.

Run `corepack pnpm eval:workflows` after building to check a tolerance change, locate a passage in a generated PDF and reconcile measurements from JSON Lines. See the [calibration workflow](docs/experience/ZW_CALIBRATION.md). The same command verifies [field migrations](docs/experience/ZW_FIELD_MIGRATION.md) across typed callers, Word instructions and renamed log fields. The [status migration](docs/experience/ZW_STATUS_MIGRATION.md) checks branches, guide text and filtered records.

Try `zw doc search examples/docs/status.md active --whole-word` and `zw data analyze examples/data/status.csv --where phase=active --metric ms --trace`. The first command finds the exact term on line 5. The second selects four records and identifies the value excluded from the average.

After building, run `python3 -B scripts/evaluation/decision_check.py --stress`
to compare caller diagnostics with TypeScript and trend results with exact fractions.
See [reproductions, document checks and limits](docs/reviews/2026-12-16-decision-evidence.md).

Domain behavior belongs in its package under `packages/`; `packages/cli` composes
commands, and `packages/core` provides shared errors and operation plans. Every
public package is versioned and released together.

Start with [contributing](docs/CONTRIBUTING.md), the
[maintenance priorities](docs/MAINTENANCE.md), and the
[experience specification template](docs/experience/PRODUCT_SPEC_TEMPLATE.md).

[Getting Started](docs/GETTING_STARTED.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Security](SECURITY.md) · [Support](SUPPORT.md) · [Privacy](docs/PRIVACY.md) ·
[Commercial direction](docs/COMMERCIALIZATION.md)
