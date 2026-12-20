# Local workflow comparison, 2026-12-16

## Scope

All inputs came from generated examples or this repository. No business documents, customer repositories, external model requests or blind production inputs were used. These checks establish behavior on the listed cases. They cannot establish a market ranking.

## Design references

| Workflow    | Reference                                                                                                                                                                       | Decision for ZaoWu                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Code review | [ESLint warning limits](https://eslint.org/docs/latest/use/command-line-interface#--max-warnings) and [reviewdog exit policy](https://github.com/reviewdog/reviewdog#exit-code) | An explicit strict switch rejects warnings and incomplete caller checks. Keep the report on stdout.                                       |
| Documents   | [Docling document structure and table support](https://github.com/docling-project/docling)                                                                                      | Preserve structural cells, merged spans and source coordinates where available. Require an explicit choice to repeat merged labels.       |
| Data        | [Polars CSV reader options](https://docs.pola.rs/api/python/stable/reference/api/polars.scan_csv.html)                                                                          | Keep format and metric selection visible. Account for exclusions and report source positions. The CLI processes bounded in-memory tables. |

These are feature references. No speed or accuracy comparison against those products was run.

## Reproduce

From a built checkout, the required suite uses the workspace dependencies. History replay needs the Git history.

```sh
corepack pnpm verify
corepack pnpm eval:tasks --held-out
corepack pnpm eval:tasks --history
corepack pnpm verify:pack-install:npm
```

The additional [reference test](../../scripts/evaluation/reference_check.py) requires Python with python-docx, openpyxl, lxml, NumPy and pandas. The [extended checks](2026-12-16-branch-document-checks.md) also use ReportLab, pdfplumber and available local Git history. Run `python3 scripts/evaluation/reference_check.py` after building. It only writes to a temporary directory, generates its own data and calls the built CLI. Python is optional and adds no CLI dependency.

## Findings and regression cases

- **Review.** A change repaired one wrong argument and broke a different call in the same file with an identical diagnostic message. Comparing message counts missed the new error. The new comparison matched the line and TS2345 returned by a separate execution of the workspace TypeScript compiler. Both paths use TypeScript. This tests the diff and location logic.
- **Imports.** In an isolated Git copy of the working changes, three imports originally stopped at generated output paths. Explicit tracked root and output directories resolved all three to source. The wider check surfaced four property diagnostics in evaluation bookkeeping. Declaring timing arrays and initializing report fields fixed them. No generated JavaScript or project plugins were loaded.
- **Tables.** Python-generated Word and HTML files yielded 40 matching cells, including two vertical Word merges. A separate CSV reader checked quoting and a pandas group calculation matched four means. The two formats exercise different whitespace conventions.
- **Measurements.** Two openpyxl workbooks with different date systems contained 288 valid rows plus one invalid value each. The test compared 50 daily or group means to pandas, two correlations to NumPy and checked the two errors at worksheet row 151.
- **Installation.** Temporary npm and pnpm installations run the installed command through a table pipeline, a rejected review, OCR where supported and existing workflows. A first pnpm attempt included the installation directory in the sample repository. Its untracked paths exceeded the subprocess buffer. The fixture now excludes its dependency directory and archives.

## Validation record

These measurements apply to the local worktree on macOS arm64. The isolated Git review staged the complete worktree, including changes present before this pass, in a temporary copy against `27fd780`. The original index was left alone.

| Check          | Observation                                                                                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public surface | All 217 previous TypeScript exports retained across ten libraries, including 117 runtime values. One literal type changed when `tables` was appended to `DOC_DOMAIN.commands`. The original command entries matched. Consumers depending on the exact tuple length should recheck their types. |
| Structure      | 197 production TypeScript files checked. The nine domain entry points contain only exports. The largest production module has 315 lines.                                                                                                                                                       |
| Local impact   | 301 source files, 12 package manifests and 12 tracked project configurations. Checked 254 affected files, with zero new supported diagnostics or incomplete consumers.                                                                                                                         |
| Strict review  | Exit 1 with 163 warnings, including 127 large hunks, 26 file mutation signals, 8 subprocess signals, a dependency change and a Git command quoted in test data. These are review prompts. The check remains strict even when tests pass.                                                       |
| Unit coverage  | 902 Vitest checks in 75 files. V8 reported 94.97% lines, 89.83% branches and 96.44% functions. The development, document and data packages reached 95.85%, 91.97% and 98.15% lines respectively.                                                                                               |
| Isolation      | Repeated the generated reference checks and CLI fixtures with an inherited temporary Git index path. The sentinel file remained byte-for-byte identical.                                                                                                                                       |
| Corpus         | 400 controlled tasks including an 80-task held-out subset. The 300 history replay tasks are counted separately.                                                                                                                                                                                |

For strict review, inspect large patches in smaller logical groups. File and process warnings included temporary fixture setup, explicitly confirmed local recognition, exclusive file publication and confirmed manifest removal. A passing caller check alone gives no assurance that these actions are intended.

## Working tree and complete snapshot

The working tree also exercises a partial input. Its untracked new modules are excluded by design. Before coverage propagation, missing upstream types produced 23 spurious property diagnostics. Each version now has its own dependency graph. The tracked-only check marked 89 consumers as limited to import checks and reported no new caller diagnostics. An isolated complete snapshot supplied the missing sources and checked all 254 affected files without that limitation.

The reference toolchain used macOS arm64. The local matrix ran Node.js 20.19.0, 22.14.0, 24.12.0 and 26.13.1. These local results give no evidence for Windows, Linux or a published release.

## Interpretation

The 80 held-out tasks belong to the 400 controlled tasks. The 300 historical checks replay project inputs and use their own expectations. Neither set measures independent production accuracy. See the [evaluation protocol](2026-12-13-core-tasks.md) and [local checks](2026-12-16-local-analysis.md). The repository-wide refactor produces size, dependency and operation warnings. The caller check and strict review answer different questions.
