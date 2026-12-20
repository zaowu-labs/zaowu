# Following a tolerance change through code, a PDF and a log

All inputs were generated locally or came from the checkout and its history. The results describe macOS on Apple silicon. No customer data, hosted model requests or competitor scores were used.

## Same checks on both builds

I rebuilt the working sources saved before these changes with the frozen lockfile, then ran the same workflow script and calibration log against both CLIs. Each task requires every check to pass, including the exit status and the output stream.

| Task                          | Before | After | What the change resolved                                                                                                                  |
| ----------------------------- | -----: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Review a change               |    1/2 |   2/2 | Locate two changed comparison limits and leave equivalent numbers, strings, docstrings and block comments alone.                          |
| Find the evidence             |    1/4 |   4/4 | Cite both occurrences on separate pages. Exclude generated footers, retain a genuine footer and keep each context window on its own page. |
| Analyze and reconcile samples |    0/5 |   5/5 | Match file and stdin results, preserve physical lines when records move, reject repeated names and validate the tail of a short preview.  |

All three tasks passed on the revised build. The controlled suite passed 400/400, including 80 held-out checks. History replay passed 300/300 separately. The held-out cases are part of the 400.

## Independent checks

- Git agreed on all 936 changed ranges in 72 generated TypeScript, JavaScript and Python files. Python Decimal supplied 432 changed comparisons and 432 equivalent controls. The reported locations matched exactly.
- pdfplumber agreed with all 18 query and context combinations on a 12-page ReportLab file with three blank pages and a real footer resembling an inserted separator. A separate run checked eight wrapped excerpts and seven page boundaries.
- Python and the CLI agreed on 450 sparse cells per extension across JSON, JSONL and NDJSON. The larger log contained 250,000 records on 269,231 lines. The check compared every group count and mean for 29 groups, the total of 1,102 exclusions and the first ten reported exception positions.
- Cross-format checks covered 36 single-key and 64 compound-key pairs. Separate stream checks verified each change and position in two 250,000-record comparisons and completed 500,000 search matches with a 96 MiB V8 old-space limit.

## Verification

The package build, 1,170 Vitest cases, 24 Node tests, production dependency audit and packed CLI checks passed locally. The install tests used pnpm 10.34.9 and an isolated npm 11.20.0 prefix. The Node 20.19.0, 22.14.0 and 24.12.0 runs each covered the workflow, controlled tasks, history, local checks, script type checking, 16 script tests and Vitest. Node 22 reported 95.59% line and 91.05% branch coverage. Hosted CI and release verification on other systems remain separate.

Self-review found two typing errors in the new evaluation script. Enabling JavaScript checking for all repository scripts exposed 14 diagnostics in total. All were corrected. The checks now run during local verification and CI.

The entire working copy and a separately staged temporary copy both reported zero new supported caller errors and no incomplete consumers. Review covered 412 paths, including 377 JS/TS files, 331 consumers and 31 standalone checks. The staged range headers matched Git in all 743 cases. Across eight Python files the analyzer checked 78 calls and skipped nine dynamic expansions. A separate local profile of `decision_check.py --stress` and `reference_check.py` observed calls to the expected helper at all nine sites, with 152 invocations in total. This covers the inputs executed here.

Strict review still exited 1 with 243 working-copy warnings and 249 staged warnings. The staged total comprised 189 large changes, 46 file operations, 13 shell operations and one dependency metadata change. The file and shell warnings include tests and tools, a create-only file writer, confirmed local OCR and confirmed plugin removal. No warnings were suppressed.

## Repeat locally

```sh
corepack pnpm verify
corepack pnpm audit:prod
corepack pnpm --silent eval:workflows --json
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/calibration_check.py --stress
python3 -B scripts/evaluation/comparison_check.py --stress
python3 -B scripts/evaluation/stream_check.py --stress
python3 -B scripts/evaluation/decision_check.py --stress
python3 -B scripts/evaluation/reference_check.py
python3 -B scripts/evaluation/evidence_check.py
```

The optional Python checks use Git, ripgrep, ReportLab, pdfplumber, python-docx, openpyxl, NumPy and pandas. See the [workflow specification](../experience/ZW_CALIBRATION.md) for the corresponding CLI calls.

## Interpretation

Review compares isolated edits using three surrounding Git lines. A delimiter outside the window, runtime rounding or a simultaneous rewrite may require manual inspection. PDF search needs a text layer. JSON Lines input is buffered within the existing 20 MiB and 250,000-record limits. Repeated top-level names in JSON records now produce an error even when one spelling uses an escape. Resolve ambiguous fields upstream before comparing or analyzing the table.
