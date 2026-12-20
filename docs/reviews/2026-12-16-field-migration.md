# Following a renamed field across code, Word and data

These local checks used generated inputs, the checkout and its own Git history on macOS arm64. They do not measure performance on customer data or rank ZaoWu against competitors.

## Regression and repair

The same workflow runner was used against the saved pre-change sources and the revised build. The original 11 checks remained green. The migration added eight checks, taking the combined result from 12/19 to 19/19.

| Migration checks  | Before | After | Acceptance                                                                                                |
| ----------------- | -----: | ----: | --------------------------------------------------------------------------------------------------------- |
| Consumer review   |    1/2 |   2/2 | Locate two invalid reads with TS7053, then accept the repaired caller.                                    |
| Guide             |    0/3 |   3/3 | Find the literal field, cite the instruction and exclude generated heading punctuation.                   |
| Record comparison |    0/3 |   3/3 | Identify one changed measurement, accept a pure rename and refuse conflicting pairs before emitting data. |

A separate test of ordinary property access surfaced three old errors reported as new. The receiver type and spelling suggestions had changed in compiler messages. Grouping equivalent diagnostic codes at the same property site kept only the new error and preserved its original code. Further Word controls caught an inherited heading that had been explicitly reset to body text and a deleted table row still present in XML.

## Independent checks

- A separate run of tsc with strict checking produced ten diagnostic positions after the declaration changed. Four already existed. The CLI reported all six new positions, preserved their codes and accepted the repaired consumer. Both checks use TypeScript. This tests change attribution and filtering.
- python-docx supplied 12 headings, 84 hits and eight sets of surrounding lines. The generated document included identifiers split across formatted runs, manual breaks, blank paragraphs, literal punctuation and Unicode. The plain-text export matched the reference lines.
- A Python tuple index supplied the expected changes across 81 ordered pairs of CSV, TSV, JSON, JSON Lines, XLSX, Word, HTML, Markdown and PDF. The CLI matched 486 changed cells across these pairs. Both JSON and JSON Lines were checked against the expected key, original value, revised value and physical coordinates.
- The stream check verified all 250,000 reversed records with three renamed columns and a two-part key. Unmapped single and compound controls also passed. The search run checked 500,000 matches under a 96 MiB V8 old-space limit and a separate early reader disconnect.
- A reversed 1,024-column table exercised the mapping limit. All 1,023 non-key changes carried the expected physical columns. The preview showed five cells and counted 1,018 more. Pair 1,025 produced an error without partial output.
- Eight PDF tables and a Word table with grouped headers retained all 16 trace positions and the altered value on the last page.

## Local verification

- The complete verification command passed with Node 26.13.1. It included 1,198 Vitest cases in 97 files, 24 Node tests, structure checks on 251 production TypeScript files, the published schemas, the command capability matrix, 11 compiled packages and an isolated pnpm installation. The production audit and a separate temporary npm 11.20.0 prefix installation passed.
- On Node 20.19.0, 22.14.0 and 24.12.0 each run passed all 1,198 Vitest cases, 16 script tests, JavaScript type checks and the local evaluation suites. Node 22 reported 95.65% line coverage, 91.17% branch coverage and 96.95% function coverage. The controlled suite passed 400/400 including the 80 held-out checks. Local history replay passed 300/300 separately.
- A check during editing stopped at formatting of a new test. After formatting, one test in `untracked-review.test.ts` exceeded five seconds while several verification jobs were running together. The file then passed three consecutive uncached runs. The complete verification run passed with up to three Vitest forks and the original timeout.
- Across all 424 changed paths, the working copy and a separate staged copy each reported zero new supported caller errors and zero incomplete consumers. The review covered 384 JS/TS files with 338 consumers and 31 standalone checks. It checked 87 Python calls and identified nine dynamic expansions separately. The staged copy matched all 771 Git range headers.
- Strict review exited 1 in both scopes. The working copy had 251 warnings, including large patches and untracked files. The staged copy had 257 warnings, including 195 large changes, 48 file operations, 13 shell operations and one dependency metadata change. These counts cover the entire checkout, including changes that predate this workflow. No warning filters were introduced.

## Repeat

```sh
VITEST_MIN_FORKS=1 VITEST_MAX_FORKS=3 corepack pnpm verify
corepack pnpm --silent eval:workflows --json
corepack pnpm audit:prod
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/migration_check.py
python3 -B scripts/evaluation/stream_check.py --stress
python3 -B scripts/evaluation/header_check.py
```

The optional Python checks here used CPython 3.12, Git, ripgrep, python-docx, ReportLab, pdfplumber, openpyxl, NumPy and pandas. See [the migration example](../experience/ZW_FIELD_MIGRATION.md) and [the earlier calibration checks](2026-12-16-calibration.md).

## Boundaries

- The analyzer uses supported TypeScript diagnostics on local snapshots. A new error on an already invalid expression may be indistinguishable from an old one. Moving or editing a line can affect matching.
- DOCX line numbers now refer to text export. Word pagination, hidden formatting and full revision history require inspection in the source application. A Markdown export can contain generated syntax.
- A mapping asserts that two columns have the same meaning and units. Values are still compared as parsed text. Strict equality honors these declared correspondences. The CLI reserves the equals sign in pairs. Library callers can supply structured pairs for other headers.
