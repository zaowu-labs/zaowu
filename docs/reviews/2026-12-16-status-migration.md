# Tracing a changed status through code, guidance and measurements

## Same inputs before and after

The [workflow runner](../../scripts/evaluate-workflows.mjs) ran the same 28 checks against a saved build from before this change and the revised build. The original 19 checks passed in both runs. The status workflow added nine checks. The repaired caller already passed on the original build.

| Domain    | Before | After | Evidence                                                                                                                                          |
| --------- | -----: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review    |    5/6 |   6/6 | Strict mode previously returned success with two stale branches. The current report identifies TS2367 and TS2678 and accepts the repaired caller. |
| Documents |    7/9 |   9/9 | Search and focused summary cite line 5. The previous CLI lacked the whole-word option.                                                            |
| Analysis  |   8/13 | 13/13 | The previous CLI lacked row selection. The new checks include text codes, empty selections and labels spanning rows.                              |

The first version of the filter produced a plausible but incomplete answer for [the HTML table](../../examples/docs/trials.html). The first A label spans two readings, 10 and 14. Filtering the stored cells alone returned 10. The CLI now asks for explicit expansion and reports 12 with both source rows after `--fill-merged series`.

## Independent checks

The [reference script](../../scripts/evaluation/status_check.py) generates its inputs in an isolated temporary directory. It does not require business files, credentials or a model.

- The compiler reported nine new comparison sites and nine pre-existing sites. All new positions and codes matched. Repairing the new sites cleared the strict review.
- Unicode categories in Python agreed with JSON and JSON Lines over 533 lines, including 124 matches. These cases include non-BMP letters, combining marks and join controls.
- Eight generated PDF tables and one Word table verified explicit label expansion, the rejected reading and its original coordinates for each of eight groups. Four worksheet offsets verified that merges block only affected filters.
- Python checked 468 selected records out of 4,096 for each of CSV, JSON Lines and XLSX. The large CSV selected 28,571 out of 250,000. Checks included the median, mean, numeric exclusions, selected examples and physical coordinates.

## Repeat

```sh
corepack pnpm build
corepack pnpm eval:workflows
python3 -B scripts/evaluation/status_check.py --stress
```

The optional Python check uses the same environment as `reference_check.py`, including python-docx, NumPy, pandas, openpyxl, pdfplumber and ReportLab. The ordinary workflow suite uses the workspace dependencies.

These checks cover local compiler diagnostics, normalized literals and exact text selection. They cannot establish production accuracy, natural-language word segmentation or performance relative to other tools. See [the task and its limits](../experience/ZW_STATUS_MIGRATION.md).
