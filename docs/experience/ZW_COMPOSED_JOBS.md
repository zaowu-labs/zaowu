# Composed jobs

## 1. Feature Name

Explicit file-to-model and change-to-review recipes.

## 2. Problem

Users need repeatable outcomes across domains without hidden file reads, network
requests, or execution privileges.

## 3. Target Users

Developers, technical creators, and small teams processing local reports/tables.

## 4. User Story

Extract a report locally, inspect the output, then choose a model to interpret it;
inspect a table before cleaning it; review changes before preparing a commit.

## 5. Command Design

Use existing `doc`, `data`, `ai`, and `dev` actions described in
[Practical workflows](../WORKFLOWS.md). No implicit pipeline runner is introduced.

## 6. Golden Path

`doc outline` → `doc convert --output` preview → confirmed create-only write →
human inspection → `ai ask --file` preview → separately confirmed request.

## 7. Inputs and Outputs

Inputs are explicit paths, sheet names, staged/unstaged diff selection, provider,
and model. Intermediate files belong to the user and survive downstream failure.
JSON envelopes stay independently parseable. Binary documents are converted to
reviewed UTF-8 text before `ai ask --file`.

## 8. AI Behavior

Only explicitly selected model steps send input. Local summaries/rules and Echo
diagnostics are labeled. AI sees the prepared text/diff, not the entire project.

## 9. Safety

Every write and network step has its own plan fingerprint, covering its exact
input/output or payload/endpoint. File or prompt changes invalidate confirmation.
No approval transfers to later steps. The CLI composes domains; domain packages
do not import one another. No shell execution, inherited workflow authority,
automatic commits, or automatic retries after partial model output.

## 10. Errors

Stop at the failed command, preserve existing files, show why/how to recover.
Do not continue with stale intermediate content after a failed conversion.

## 11. Help Text

Each action retains its normal help. The guide explains where to inspect output
and which full confirmation command to copy.

## 12. Tests

Test conversion preview/no write, confirmed creation, file-bound AI preview,
fingerprint rejection after edits, and zero provider calls on stale approval.

## 13. Documentation

README links to the recipes; package guides document limits and non-model output.

## 14. Acceptance Criteria

Recipes work with the installed CLI, preserve files/Git state, and expose each
approval boundary. Changes to intermediates cannot reuse old authorization.

## 15. Open Questions

A future structured runner needs typed inputs/results, per-step plans, aggregate
approval semantics, failure receipts, and dedicated execution tests before implementation.

## Local exports and worksheet display values

A reader can pipe converted text or a cleaned table into another program with
`zw doc convert report.docx --raw` or `zw data clean sales.xlsx --raw`.
Successful piped stdout contains exactly the converted UTF-8 payload. File
previews and errors use stderr. A confirmed save completes before emitting the
payload. The same flags, content fingerprint, and exclusive-write rules apply.
`--json` and `--raw` select mutually exclusive output formats.

For spreadsheets, the five table commands accept `--display-values` on XLSX
input. This selects the workbook's formatted cell text, including padded
identifiers, dates and percentages. The default uses stored values. Inspection
and cleaning show the selected sheet, missing counts and cleanup counts in
human output. A preview must bind the selected representation and keep the
option in the generated confirmation command. Analysis in display mode only
aggregates strings that pass the usual numeric rules.

## Source fidelity across local commands

- JSON samples and schema examples preserve numeric spellings, including numbers inside nested cells. Analysis reports cells excluded for numeric precision or range, including columns where every value was excluded. Schema and statistics recognize conventional comma-grouped quantities. Currency, percentages and padded identifiers retain their own types.
- HTML extraction lists supported body anchor destinations in source order. Markdown exports carry those links, and text exports, summaries and heading titles use their labels. Relative destinations stay relative to the source document.
- Teaching commands distinguish explicit paths from literal topics and report unreadable materials. A local quiz produces up to the requested number of distinct source-based questions. A shortfall includes the requested and actual counts and guidance to supply more material, with a clean stdout for CSV export.
