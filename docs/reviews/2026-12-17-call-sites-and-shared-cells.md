# Call sites and shared cells

## Findings from the local CLI

This check uses generated inputs and local source history. The comparison point is the working tree before this round, including the earlier public API checks. It contains unpublished changes beyond Git HEAD. No production records, external AI requests or customer files enter the evaluation.

| Task                                                            | Before                                                                                 | After                                                                                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Identify the effects of a small JS/TS change                    | Three findings on declarations. Five call sites missed.                                | All five sites localized with the expected category and line. No findings on those declarations.                            |
| Group a label spanning scores of 10 and 30                      | The original cells give a group average of 10. A worksheet rejects explicit expansion. | The original view warns about the excluded label. Confirming the vertical label includes both records for an average of 20. |
| Filter the same group and weight scores by 3 and 1              | A merged worksheet filter is rejected.                                                 | Two matched records on rows 5 and 7. The row average is 20 and weighted average is 15. The empty row stays out.             |
| Match a renamed worksheet label and run ID against flat records | Projecting a worksheet label is unsupported.                                           | Three unchanged records in strict JSON Lines output.                                                                        |
| Analyze a shared metric or split a heading into the records     | The commands succeed on ambiguous input.                                               | Each error cites the region and a way to correct it.                                                                        |

The [call checks](../../scripts/evaluation/call-sites.mjs) and [table checks](../../scripts/evaluation/merged-cells.mjs) use the built command. The eight new checks failed against the corresponding earlier build. The complete local workflow set now has 22 review, 14 document and 20 data checks.

## Independent checks

- The [syntax test](../../packages/dev/src/script-call-syntax.test.ts) compares source positions with the TypeScript parser across 84 snippets. Its first run exposed 18 disagreements. A separate multi-line interface fixture caught a regression that the individual snippets missed. Both suites pass together.
- The [status check](../../scripts/evaluation/status_check.py) uses Word, PDF and workbook writers independent of the product. It checks eight Word groups, eight PDF pages of table data and five worksheet origins including a column beyond Z. The stress check matched 28,571 selected records from a 250,000-row CSV against decimal statistics.
- [Reference checks](../../scripts/evaluation/reference_check.py) matched Git counts for 34 local comparisons and 7,199 file observations. They also matched 192 Python calls against signature binding, 288 Excel records across two date systems, 24 decimal sequence references and 22 paired data cases.
- The [mixed-format check](../../scripts/evaluation/merged_check.py) matches 120 records across Word and XLSX. Each side contains 40 vertical groups. The worksheet has a renamed key, a different column order, shuffled rows, a non-default sheet and empty physical rows. Changing one reading from 84 to 91 produced one changed cell at Word row 85, column 3 and worksheet row 75, column 27.
- The same check used 201 records in HTML and XLSX. Repeating a 10,000-character label 200 times succeeded. A 10,001-character label returned a structured error on stderr with empty stdout. Both source hashes stayed unchanged. The [worksheet regression](../../packages/data/src/merged-cells.test.ts) also checks for stored values hidden by formatting.
- The independent declaration consumer accepted all 123 callable assignments from the working tree at the start of this round. Against Git HEAD, the [eleven previous compatibility findings](2026-12-16-public-types.md#before-upgrading-a-client) remain. The working tree and an isolated staged copy both return strict exit 1. File and process warnings were retained. Added test fixtures and large changes also produce warnings.

## Reproduce

```sh
corepack pnpm verify
corepack pnpm eval:tasks --held-out
corepack pnpm eval:tasks --history
corepack pnpm eval:workflows
node packages/cli/dist/index.js data analyze examples/docs/measurements.html --table 1 --metric value --group-by series
node packages/cli/dist/index.js data analyze examples/docs/measurements.html --table 1 --metric value --group-by series --fill-merged series --trace
```

With the optional reference libraries available, run `python3 -B scripts/evaluation/merged_check.py`, `python3 -B scripts/evaluation/status_check.py --stress` and `python3 -B scripts/evaluation/reference_check.py`. The [experience spec](../experience/ZW_MERGED_CELLS.md) describes the projection rules.

## Limits

Local syntactic checks have a bounded view of imports and scopes. Dynamic dispatch, complex shadowing and identifiers defined outside the patch can require manual review. A broad profile summarizes original cells. A label projection expresses a user decision about the meaning of the shared region. The controlled evaluation gives regression evidence on those tasks. It does not establish comparative market rank or real-world accuracy.
