# Record matching, grouped headings and Python argument checks

These are local macOS results on generated inputs, the checkout's own history and a local Python 3.12 standard library. No business documents, customer data or hosted model requests were involved.

## What the initial CLI missed

- Repeating `--key device --key run` retained only the last header. A repeated run number could stop a valid comparison, and a change of device could appear as a changed field on the wrong record. The comparison now matches by the ordered tuple. A change of key produces a removal and an addition.
- A table with two header levels and four observations appeared to contain five observations. Its merged columns failed analysis. With `--header-rows 2` the preview, CSV, analysis and comparison agree on the column names. An invalid reading in the fourth record maps back to physical row six.
- After narrowing a Python function to one argument the original review missed three incompatible literal expansions and flagged a generator with two loop variables. The revised CLI reports the three errors, accepts the generator and locates one dynamic call for manual inspection.

## Independent checks

- Python tuple indexing agreed with comparisons in 64 ordered pairs drawn from CSV, TSV, JSON, XLSX, DOCX, PDF, Markdown and HTML. Both output modes agreed and the reference checked 1,024 physical positions. Single-key controls covered 36 ordered pairs, 576 positions and 252 changed cells. Additional runs covered 64 seeded pairs in both directions.
- A Word table and eight consecutive ruled PDF tables carried the same nested headings and vertical labels. The two CSV exports matched the generated records. All 16 traces matched physical coordinates. Editing the last Word value produced one change at the expected PDF page, row and column.
- In each of two 250,000-row comparisons, the reader validated every key, cell change and source position under reversed ordering. The compound case used 500 distinct values in each of two columns. Each combination appeared once. A separate run rejected row 250,001. The stream check also covered 500,000 search hits under a 96 MiB V8 old-space limit.
- Python signature binding agreed on 198 expansions and generators, including 155 incompatible calls, and 30 deliberate skips. The earlier 192 direct-call cases also passed. The local standard library probe covered 123 files, 1,076 checked calls and 19 skipped sites. It caught 40 introduced missing arguments with 40 valid controls.

## Larger repositories

The original review stopped at 401 files in a generated project with one API and 400 callers. The checkout itself had 394 eligible paths at that point. The revised analyzer checked all 400 callers and showed 50 diagnostics with 350 counted separately. It collects affected files before tracing the upstream paths for the diagnostics it will display. The comparison with exhaustive per-origin walks includes 128 pairs of generated dependency graphs, cycles and deleted files.

The scale check in `decision_check.py --stress` compares the number of errors with tsc at 2,048 files and checks the visible diagnostic locations and sources. All 2,047 calls failed after a parameter changed from number to string. Both the tracked and mixed snapshots reported 50 diagnostics and 1,997 omitted. Both rejected file 2,049. The byte limit remains 8 MiB per side. Separate simulated Git responses cover an exact fill with SHA-256 object headers and an oversized unchanged index that previously slipped through the transport buffer.

## Verification scope

- Node 26.13.1 passed the final `corepack pnpm verify` with 1,126 Vitest cases across 92 files, 23 Node tests, the structure check over 242 production TypeScript files, schema and command checks and a temporary install of 11 packed packages. A separate clean copy built after an offline frozen install. The production audit passed with zero exceptions.
- The final run passed 400 controlled tasks and 300 local history cases. The 80 held-out cases were also run separately and belong to the 400. The controlled review score counts locations across 20 CLI calls.
- Before the file budget change, Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1 passed 1,120 Vitest tests each and both task suites. Temporary npm prefix installations passed on Node 22 and 26.
- During the scale work an unnecessary simulated system error code tripped the error registry. Removing it kept the registry check intact. A parallel Node 20 rerun encountered timeouts in two suites and was stopped. Single-worker verification on the final sources passed all 173 cases in those suites and the affected impact and error tests, with unchanged test timeouts. Node 22 and 24 passed the same 27 impact and error tests. The final full run was on Node 26.

## Strict review of accumulated edits

Both the working tree and a copy staged only in a temporary clone covered 392 changed paths. Each produced exit 1. The working tree had 235 warnings and the staged copy had 241. The working tree included 227 untracked inputs and listed 43 other paths by name.

| Scope           | Large hunks | File operations | Processes | Dependency metadata | Untracked |
| --------------- | ----------: | --------------: | --------: | ------------------: | --------: |
| Working tree    |         178 |              43 |        12 |                   1 |         1 |
| Temporary index |         185 |              43 |        12 |                   1 |         0 |

Of the 55 operation warnings, 28 came from tests and 24 from tools. The three runtime sites are [create-only output](../../packages/core/src/fs.ts#L109), [local OCR](../../packages/doc/src/scan.ts#L68) and [plugin removal](../../packages/plugin/src/remove.ts#L47). The first writes an exclusive temporary file before linking it into place. The second invokes the bundled helper through Swift. The third removes a confirmed manifest. The warnings are preserved.

The analyzer reported zero new supported caller errors and zero incomplete consumers in either scope. It covered 367 JS/TS files, 320 consumers and 28 standalone checks. For seven Python files it checked 74 calls and identified nine runtime expansions to inspect. None of those nine sites counts as a checked call.

## Repeat locally

```sh
corepack pnpm verify
corepack pnpm audit:prod
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/decision_check.py --stress
python3 -B scripts/evaluation/stream_check.py --stress
python3 -B scripts/evaluation/comparison_check.py --stress
python3 -B scripts/evaluation/header_check.py
python3 -B scripts/evaluation/reference_check.py
python3 -B scripts/evaluation/evidence_check.py
python3.12 -B scripts/evaluation/stdlib_callers.py
```

The command and argument checks need the built packages, Git and Python. The stream check also uses ripgrep. The independent file readers and generators use python-docx, openpyxl, ReportLab, pdfplumber, NumPy and pandas. The standard library probe requires a complete local CPython 3.12 distribution.

## Limits

Inspect the raw header grid before choosing its depth. A user-specified depth can hide a data row. A vertical label is filled only inside an explicit merge. Text comparison uses the stored representations available to the reader. Keep project tests for dynamic call targets and runtime argument values. All checks here are bounded local evidence. Hosted CI, production use and competitive ranking remain unverified.
