# Practical workflows

ZaoWu connects local files, data, developer work, and explicitly selected models
through one CLI. These recipes use existing commands. Each write or model request
has its own visible plan; a prior approval does not authorize a later step.

## From a merged table to a measurement report

Use a local build or an installation containing the commands below.
The repository includes a small calibration example.

```sh
zw doc tables examples/docs/measurements.html --json
zw data analyze examples/docs/measurements.html --table 1 --metric value --group-by series --fill-merged series --trend day --trace
zw doc tables examples/docs/measurements.html --table 1 --raw --fill-merged series | \
  zw data analyze --stdin --metric value --group-by series --trend day --trace
```

The direct command points to table 1, row 5, column 3. Table rows include the header.
Use this route to preserve page numbers for ruled PDFs and physical lines for Markdown.
Table numbers run through the document in reading order. Look for selectable text and
a closed rectangular grid with at least two rows and two columns. Check the preview
before accepting the results. Each page is processed separately.

The mean of series A is 12 across two measurements. Without filling the merged label
only one row has a group. The trend still counts both numeric values. Series B has
one usable value, 28. Check the fourth data record on CSV line 6. A line break inside
a quoted note accounts for the extra line. The line number refers to the CSV entering
analysis. Document coordinates remain available from `doc tables --json`.

Choose a single table for raw output or use an explicit range for repeated PDF tables.
For example, `zw doc tables readings.pdf --table 2-4 --raw` emits one header.
Check the three consecutive pages for the same meaning and units before combining.
For original cell coordinates run `zw data analyze readings.pdf --table 2-4 --metric value --trace`. When no table is found, check for explicit
table markup. Flatten nested tables first. A PDF scan has no reliable cell boundaries.
Raw output preserves cell text, including possible formula-like prefixes. Treat
untrusted CSV as text when importing it into a spreadsheet.

## Check the direction of change

```sh
zw doc tables checks.pdf --borderless --json
zw data analyze checks.pdf --borderless --table 1 --metric score --group-by bench --trend day --trace
zw data analyze examples/data/bench-series.csv --metric score --group-by bench --trend day
```

Use the first two commands on a text PDF with repeated column positions and numeric observations. Check inferred headers, row counts and missing cells against the original. Keep the same extraction options to preserve table numbering. The final example uses generated observations from the repository. The means for both benches rise by 10 while the overall mean drops from 68.33 to 31.67. Holding the first day's shares constant yields 78.33. A missing group on either day prevents that estimate. Use `--sequence` with a metric only for data in a meaningful record order. The coefficient is unavailable across gaps.

## Local review in CI

```sh
zw dev review --base origin/main --impact --strict --json
zw dev review --staged --impact --strict --json
```

On a clean checkout, use the first command with a locally available base and the
feature tip checked out. The review follows the common ancestor to HEAD. Check
`range` to confirm both endpoints when CI checks out a synthetic merge. Supply
sufficient local history first. The review neither fetches nor stages files.

The second command compares the index to HEAD. Use `--worktree` for unstaged
changes against the index. Pick a single scope.

With `--impact` a changed caller of a stable local API also gets checked. A syntax error may make downstream types unavailable. Fix the reported parse location and run the review again.

Check `strictPassed` and `reviewChecks` on stdout even if the command exits 1.
An incomplete caller may depend on a missing source. Inspect `impact.incompleteFiles`
and run the project type checker. A malformed request produces an error on stderr.
Run AI assistance separately.

## Ask about a command's output

Inspect the table schema locally, then pipe it into an Ollama request preview.

```bash
zw data schema examples/data/sales.csv --json
zw data schema examples/data/sales.csv --json | zw ai ask "Explain the columns and suggest two validation checks" --stdin --provider ollama
```

The preview shows the input size, endpoint, and fingerprint. Run the pipeline
again with the displayed confirmation command after the pipe. If the schema
output changes, the fingerprint requires a fresh preview. Use `--provider echo`
for a local demonstration, and add `--output checks.md` to save only the
completed answer after confirmation.

The same input option works with build logs and document extracts. For a file
whose exact contents you want to replay, redirect it with `< input.txt`.
Pass either `--file` or `--stdin`.

Use `--raw` when another command needs the completed answer as plain text.
It sends previews to stderr and leaves stdout empty during preview. To copy
a confirmed result, capture the answer first and check it before writing to
the clipboard. See the [macOS clipboard example](MACOS.md#use-the-clipboard-with-zaowu).

To send the report body through a pipe, convert it with `--raw`. This works
without an intermediate file. Try it with the local Echo provider first.

```bash
zw doc convert examples/docs/report.md --format text --raw | zw ai ask "List decisions" --stdin --provider echo --raw
```

The converter emits only the converted text, preserving its final newline
when present. With an output path, preview and errors go to stderr. A successful
confirmation emits the same bytes it saved. Choose `--json` when the consumer
needs file paths, counts, or the operation plan.

## Read a DOCX report, then ask a model

Start with local inspection:

```bash
zw doc outline report.docx
zw doc summary report.docx
zw doc convert report.docx --format markdown --output report.md
```

The development CLI cites local excerpts. Use `zw doc summary report.docx --focus deadline`
and `zw doc search report.docx deadline --context 2` to check an exact passage. Inspect the conversion
preview and copy its complete confirmation command, including the fingerprint.
It creates `report.md` only if that path does not already exist. Open the result
and remove private material before sending it to a provider.

```bash
zw ai ask "Find decisions, unresolved questions, and next actions. Cite source headings." --file report.md --provider openai --output actions.md
```

This displays the input size and endpoint without sending a request. Copy its
complete confirmation command after reviewing the plan. Changes to the file,
prompt, provider, or model invalidate the old fingerprint. Execution also rejects
content that changes after the plan is checked but before writing/sending. Human answers stream;
Ctrl+C stops the request with exit code 130. `--json` produces one complete result.
The new `actions.md` contains only the completed model answer. Its directory must
exist; output conflicts are rejected before contacting the provider. Files created
by another program during generation are preserved. Failed/cancelled generation
creates no answer file. If saving fails after generation, the error explains that
the request may already have been billed and was not retried.

Use `--provider ollama --model <installed-model>` for an explicitly chosen local
Ollama endpoint. HTTP requests to localhost still need confirmation.

## Inspect a spreadsheet before cleaning or interpreting it

```bash
zw data sheets sales.xlsx
zw data inspect sales.xlsx --sheet Sales
zw data schema sales.xlsx --sheet Sales
zw data analyze sales.xlsx --sheet Sales
zw data clean sales.xlsx --sheet Sales --output sales-clean.csv
```

`count` in numeric analysis means valid numeric cells. `missingCount` and
`nonNumericCount` explain excluded cells. ZaoWu does not fill missing values,
execute formulas, or infer units. Check mixed columns before interpreting means.
Cleaning previews a new CSV; copy the displayed confirmation command to create
it. The original workbook remains unchanged. Do not send an entire workbook to
`ai ask --file`, which accepts UTF-8 text. Choose a small, reviewed text extract.

For orders with padded identifiers, percentages or dates, preview the same
representation that you intend to export. By default a cell displayed as
`00007` can have the stored numeric value `7`.

```bash
zw data sample orders.xlsx --sheet Orders --display-values --rows 3
zw data clean orders.xlsx --sheet Orders --display-values --output orders.csv
```

Display mode uses the worksheet's number formats and cached values. A formatted
percentage such as `12.5%` is text for numeric analysis. Use the default mode
to analyze the stored fraction.

## Review a change, then prepare a commit

```bash
zw dev status
zw dev review --worktree
```

Untracked paths are listed by name; their contents are not reviewed. Stage the
intended files yourself, then inspect exactly the staged diff:

```bash
zw dev review --staged
zw dev commit
zw dev review --staged --ai --provider openai
```

The first two commands use local heuristics. The third previews a model request;
copy its confirmation command to send the displayed diff context. AI findings
carry `origin: "ai"`, and `method` identifies heuristic, AI-assisted, or Echo
diagnostic output. Neither review nor commit suggestions create Git commits.
Run the recommended checks and review the final message before committing.

## Check inputs before running a workflow

```bash
zw plugin validate examples/plugins/hello --strict --json
zw auto plan examples/workflows/write-file.yml --strict --json
zw auto run examples/workflows/write-file.yml
```

A completed strict check prints the report on stdout. A blocked plan returns
exit code 1. Review the run preview to see the resolved step order, then copy
its confirmation command. Editing a resolved message or write requires a new
preview fingerprint. When a write destination is already occupied or its
directory is missing, the plan command returns a step error. Choose an unused
filename in an existing directory, then preview again.

## Boundaries and recovery

- Use fresh output paths. Existing files are never overwritten by these recipes.
- A failed extraction or model call stops that step; do not treat partial output
  as a completed result. Previously created files remain available for inspection.
- Document/data inputs are limited to 20 MiB. DOCX requested XML parts are limited
  to 8 MiB; extracted document text to two million characters. Scanned PDFs need OCR.
- Tables allow 250,000 data rows, 1,024 columns, and two million cells. XLSX
  decompression is limited to 64 MiB and 2,000 entries.
- Model input is limited to 200,000 characters. Large Git diffs disclose their
  100,000-character AI context limit. Review smaller staged changes for full coverage.
- Workflow shell/network steps and plugin-code execution remain blocked. These
  recipes do not grant workflows authority to execute arbitrary `zw` commands.

## Recovering from an interrupted run

Run `zw auto run workflow.yml --json` to preview. On failure during execution,
inspect `error.receipts` on stderr. If step one created a file and step two
ran out of space, keep the first file and free disk space. Check its path and
contents before removing the completed step from a separate copy of the
workflow in the same directory. Preview that copy, review the new plan, and
confirm using its new fingerprint. A retry never silently skips an existing
output. Publishing a new file requires hard-link support in the destination.
