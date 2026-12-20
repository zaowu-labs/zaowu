# Python callers, paged tables and paired measurements

## Scope and method

This extends the [caller and measurement evaluation](2026-12-16-callers-alignment-statistics.md). Inputs were generated locally, drawn from the local CPython standard library or replayed from ZaoWu history. No customer documents, application traffic, private business repositories or provider calls were used. The tests measure specific behavior and failure modes. They do not establish a competitive ranking.

## Reproductions and checks

| Area        | Reproduction                                                                                                                                    | Result                                                                                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review      | Change `score(n, weight=1)` to `score(n, *, weight=1)` and `> 10` to `>= 10`. The original strict review passed with zero Python files checked. | The second positional argument now produces `too-many-positional` at `use.py:2:7`. The boundary change has its own warning at `api.py:2`. The command exits 1 and preserves the JSON report. |
| Documents   | Select tables 2 through 4 from the third, fourth and fifth pages. Repeat a vertically merged label on each page.                                | CSV has one header and nine rows. Three invalid values map to their original tables, pages, rows and columns. The two commands reject a changed header and a skipped page.                   |
| Paired data | Four decimal inputs from `1000000000000.001` to `1000000000000.004` in equal increments, paired with 1 through 4.                               | Pearson changed from `0.9997166737441362` to `1`. A descending comparison gives `-1`.                                                                                                        |
| Outliers    | Quartiles of 0.4 and 0.6 put the upper fence at 0.9.                                                                                            | The old comparison incorrectly flagged 0.9. The new comparison includes it and flags 0.9000000000000001. The mirrored lower bound is tested as well.                                         |

### Independent checks

- Six trusted Python function signatures and 32 call shapes each gave 152 incompatible and 40 compatible calls, all matching [Python's signature binding](https://docs.python.org/3/library/inspect.html#inspect.Signature.bind). Only the harness uses Python. The CLI reads [Lezer syntax trees](https://lezer.codemirror.net/docs/ref/) and never imports reviewed code.
- CPython 3.12.16 provided 123 files from ten packages. Four initially triggered incomplete parsing for bare `yield` or a flat tuple after `with … as`. After the correction all 123 parsed. A generated caller made 40 valid and 40 invalid calls to public functions selected with Python's own AST. All 40 missing arguments were detected, with no unexpected diagnostics. The report covered 1,076 direct calls and skipped 19 recognized calls. Only the 80 generated calls have individual compatibility labels.
- ReportLab generated nine unruled grids across three scales and three alignments. Selecting tables 2–8 produced 105 records and 424 CSV cells including the header. All 28 trace positions agreed with the original grids. A fixed-mix estimate matched pandas. The separate ruled grid checks compared 96 cells with pdfplumber.
- For 22 paired series, the CLI matched 100-digit Decimal references for Pearson correlation, quartiles and outlier membership. Spearman uses [average ranks for ties](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.rankdata.html). The reference checks each rank against exact comparisons before computing the correlation of the ranks. This precaution caught pandas treating very small object-dtype decimals as tied. The 22 cases include ties, invalid values, large offsets and powers of ten between −250 and 225.
- The existing 24 Decimal sequence comparisons, 128 generated workbook checks, four public NumAcc datasets, two-page local OCR check, and Git comparisons against 34 ancestors remain separate from the task suite. Results are not added together.

## Verification and remaining warnings

- On macOS arm64 with Node 26.13.1 and pnpm 10.34.9, `corepack pnpm verify` passed. It checked the structure of 215 production TypeScript files, JSON contracts, fixtures, 984 Vitest tests in 82 files, 23 Node tests across two commands, lint, formatting, release checks and installation of local tarballs with pnpm. The first run exposed a test reading `reviewChecks` without specifying `--strict`. The fixed installed test checks exit 1 and both languages. The production dependency audit passed with no exceptions.
- Additional runs on Node 20.19.0, 22.14.0 and 24.12.0 each passed 984 Vitest tests, 15 Node tests, local evaluation, the controlled suite, history replay and rich-format fixtures. These runs used the built CLI. The full workspace verification ran on Node 26.
- The controlled suite scored 400/400, including the separately replayed 80 held-out cases. Repository history scored 300/300. These are bounded regressions. They are not 700 distinct production tasks.
- A frozen offline workspace installation and forced build passed. The isolated V8 run measured 95.11% lines, 90.01% branches and 96.60% functions. npm 11.20.0 initially timed out after 240 seconds. A fresh isolated prefix installation and the installed workflows passed with process-local IPv4 preference and a shorter retry delay. No proxy or global configuration was changed.
- A separate worktree copy included all tracked and untracked project files. Staging the full snapshot in that copy initially exposed a missing nullable input annotation in a test generator. After correction, 329 JS/TS sources with 280 checked consumers, plus two Python sources, yielded zero new caller issues and zero incomplete consumers. Three recognized Python calls were skipped.
- Strict review of this entire accumulated change still returns **exit 1** for 192 warnings. There are 148 large hunks, one dependency metadata warning and 43 execution or file-operation warnings. Of those 43, 40 are in test or verification code. The other three are the create-only text publisher, the local Swift recognition helper and confirmed plugin removal. The checks and thresholds remain enabled. The working index was left unchanged.

## Reproduce

From a built workspace, use the commands below. The first Python script requires the scientific and document libraries imported at its top. The second uses CPython 3.12 with standard library sources installed. It stages temporary copies in a disposable Git repository. Neither script changes the project's index.

```sh
corepack pnpm verify
corepack pnpm eval:local
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/reference_check.py
python3 -B scripts/evaluation/stdlib_callers.py
```

## Limits

A Python signature check does not predict effects of decorators, runtime imports, custom attribute access, methods or unpacked arguments. Patch-only hints require visible context. Review counts do not include every dynamic call. A range requires the reader to verify units, table purpose and column positions. Identical text headings do not guarantee compatible data. PDF inference requires a text layer. Decimal arithmetic is applied to accepted quantities. JSON numbers are still limited to the precision of a JavaScript number. Correlation measures association and provides no causal inference.
