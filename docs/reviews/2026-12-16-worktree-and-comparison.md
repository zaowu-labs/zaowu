# Reviewing new files and comparing revisions

This review uses generated files, the repository's own changes and local language fixtures. No customer documents, business exports or remote model inputs are required. See the [workflow spec](../experience/ZW_WORKTREE_AND_COMPARISON.md) for scope and defaults.

## What changed for a user

- From a nested directory in a disposable repository, a new two-line `src/new.ts` called `score("3")` against a tracked `score(n: number)`. Name-only review reported zero additions and zero checked consumers. Explicit local inclusion reported two additions, one consumer and TS2345 at line 2, column 7. The default still lists new paths only. Automated parity checks found both seeded caller regressions across three new files with the same results as staging in a disposable repository. The index fingerprint stayed unchanged during review.
- The same CLI now matches records by a unique key across a document table and a data file. In the checked-in example, `001` changes from 28 on CSV line 2 to 29 on Markdown line 6. Key `005` appears, `002` disappears and two records are unchanged. A second local check compares DOCX and an offset worksheet in both directions.
- The independent Python generator compares all 36 directed pairs of CSV, TSV, JSON, XLSX, DOCX and PDF. It checks 576 source positions and 252 changed cells, including sheet offsets, reordered rows and columns, schema changes, leading zeros, and a three-page table following a cover. Each pair uses the same underlying generated revisions. Markdown and HTML have separate CLI tests.
- Optional `--stress` runs passed 64 directed CSV/JSON comparisons from 32 seeded revisions with embedded newlines, Unicode, quotes and unusual header names. Two tables at the 250,000-record limit produced 250,000 changed rows with ten examples. The first source record matched physical line 250,001 in the reversed revision. Adding a record returned `DATA_INPUT_TOO_LARGE` on stderr, with no partial stdout.

## Reproduce

Run from the repository root after a build. The function below uses the built entry point for this example.

```sh
runWorkspaceCli() { node packages/cli/dist/index.js "$@"; }
runWorkspaceCli help dev --search 审查新文件
runWorkspaceCli dev review --worktree --impact --include-untracked --json
runWorkspaceCli data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id
corepack pnpm verify
corepack pnpm audit:prod
corepack pnpm eval:local
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/comparison_check.py --stress
python3 -B scripts/evaluation/reference_check.py
python3 -B scripts/evaluation/stdlib_callers.py
```

The worktree command needs unstaged changes or a nonignored new file. The Python checks used CPython 3.12, standard library sources and the libraries imported by the scripts. They run separately from the normal verification command. The comparison generator imports a helper from the reference script. Its combined Python dependencies include python-docx, openpyxl, ReportLab, NumPy, pandas and pdfplumber.

## Verification

- On macOS arm64 with Node 26.13.1 and pnpm 10.34.9, `corepack pnpm verify` passed. It checked 224 production TypeScript files, 43 command capability entries, schemas, examples, contracts, 1,030 Vitest tests in 85 files, 23 Node tests in two runs, lint, formatting, release checks and local tarball installation via pnpm. The production dependency audit passed with no exceptions. A frozen offline installation and forced build succeeded in a separate workspace. V8 measured 95.30% lines, 90.09% branches and 96.71% functions.
- Node 20.19.0, 22.14.0 and 24.12.0 each passed all 1,030 Vitest tests, 15 Node tests, local evaluation, controlled and history tasks and rich-format fixtures. Only Node 26 ran the complete workspace gate.
- The unmodified npm global-prefix workflow passed on Node 22.14.0 with npm 11.20.0, a fresh cache and all 11 local tarballs. Three Node 26 cold runs reached the 240-second install timeout while resolving SheetJS. A separate Node 26 run used a temporary copy of the verifier with a reusable scratch cache. The SheetJS download matched the lockfile SHA-512. Another dependency download reset once. Retrying with that cache passed installation and the installed CLI checks. These runs used process-local network options and isolated prefixes. No machine-wide npm settings or proxy changes were needed.
- Controlled tasks passed 400/400, including 80 separately replayed held-out cases. Repository history passed 300/300. Replays and repeated runs on different Node versions do not increase the number of distinct tasks.
- The separate references checked 34 Git comparisons, 7,199 file observations, 192 generated Python calls and 1,076 calls across 123 CPython files. Nineteen CPython calls were skipped. The script detected 40 missing arguments and accepted the corresponding 40 controls. It also checked generated document grids, numeric summaries, sequences and correlations.
- Earlier development runs caught a missing schema registration and public export expectation. An option-name search test also needed the documented `--search=--include-untracked` form. All were corrected and rerun.

## Self-review of the accumulated working tree

The working tree and a staged snapshot in a separate clone covered 339 changed paths, including work from earlier iterations. Both checked 342 JS/TS files, 293 consumers and 30 calls in three Python files. Both reported zero new caller issues and zero incomplete consumers. Three Python calls were skipped. The current Git index remained untouched.

Strict review returned exit 1 for both snapshots. Local inclusion read 198 new sources or project files and listed 28 other new paths by name. It reported 202 warnings, comprising 151 large hunks, one dependency metadata change, one untracked-files reminder and 49 execution or file-operation alerts. The staged snapshot reported 206 warnings, including 156 large hunks and no untracked reminder. Of the 49 operation alerts, 46 are in tests or verification scripts. The three production paths are the create-only file publisher, the confirmed local Swift recognition step and plugin removal after confirmation. The warning rules remain enabled.

## Reading the results

Review checks only statically resolvable calls within the configured bounds. For new files it excludes ignored paths and treats unsupported file types as names only. The full report can contain local paths and data. Check before sharing. Comparison uses parsed text and stored workbook values. It does not evaluate formulas or infer that similarly named columns have equivalent units. Added or removed columns are counted separately. Examples are capped at ten rows per kind and five changed cells per row. Counts include changes outside the sample. These checks do not establish real-world precision or a market ranking.
