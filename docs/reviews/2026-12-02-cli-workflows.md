# CLI workflow review, 2026-12-02

The review started from `aa79305` (`v1.3.1`). It followed users from an empty
directory through reading a report, interpreting a worksheet, preparing a Git
review, and confirming a workflow.

| Task                         | Observed in the baseline                                                                                                               | Change                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Try the CLI before setup     | Root help directed new users to create project configuration first. A misspelled action required browsing the domain list.             | Help opens with a runnable local lesson. A unique single-edit match links to the intended action's help.                         |
| Use a report in a pipeline   | Conversion mixed file paths and plan details into the text sent downstream. Underlined headings disappeared from the outline.          | Raw conversion emits the text payload. Outlines, summaries and lesson plans recognize single-line underlined headings.           |
| Export an order sheet        | The workbook displayed `00007`, a calendar date and `12.5%`. Sampling returned `7`, `46023` and `0.125`.                               | Select formatted worksheet text with `--display-values`. Stored values remain available for numeric analysis.                    |
| Review changes outside ZaoWu | A Python repository received pnpm build and test suggestions. Untracked content was excluded and the human review showed only a count. | Review gives a scope-specific Git check, names untracked paths, and describes project checks without assuming a package manager. |
| Approve a workflow           | Run previews omitted the resolved message. A plan could appear ready even when an output already existed.                              | The preview shows resolved steps, checks output paths, and supplies a confirmation command bound to the reviewed effects.        |
| Validate inputs in CI        | Warning reports could exit successfully, requiring a separate JSON filter in each script.                                              | Five read-only commands accept `--strict` and retain their full report on stdout.                                                |

## Table profiling

An 80,000-row, 10-column CSV (6,657,768 bytes) included distinct order IDs and
emails, repeating categories, numbers, booleans, dates, percentages and currency
text. Six fresh Node 24.22.3 processes per implementation ran `inferDataSchema`
on the same Mac. Run order alternated between pairs.

| Median per process    | Before the profiling change |   After |
| --------------------- | --------------------------: | ------: |
| Read, parse and infer |                      287 ms |  192 ms |
| Peak resident memory  |                     272 MiB | 248 MiB |

All twelve JSON results had the same SHA-256. The scanner retains at most three
distinct examples per column and continues reading until the inferred type,
nullability and examples are settled. These measurements describe this fixture.

## Verification

- On macOS, Node 20.19.0 and 24.22.3 each passed the 778 Vitest cases and 13
  release-tool cases. The JSON contract, schema, capability matrix and compiled
  CLI checks passed.
- The compiled CLI handled generated PDF, DOCX and XLSX fixtures. The XLSX
  check carried a formatted identifier through preview and confirmed export.
- All 11 package archives were inspected. A separate exercise unpacked the
  archives outside the repository and linked their external dependencies from
  the existing checkout. It ran 31 CLI invocations on each of Node 20.19.0,
  24.22.3 and 26.13.1, covering all nine domains.
- The full `corepack pnpm verify` gate passed on macOS with Node 24.22.3 and
  pnpm 10.34.9. The installation check used a fresh temporary project and an
  empty pnpm store. It installed all 11 candidate archives and verified the
  installed `zw --version --json`, `zw --help`, and `zw doctor --json`.
- The exercise checked the actual bytes passed from document conversion to an
  Ollama-compatible loopback server, and from the completed answer to disk.
  It also checked a confirmed HTTP fetch, a workflow write, local plugin
  registration and removal, config updates, and read-only Git review.

The [Chinese getting-started guide](../GETTING_STARTED.zh-CN.md) and
[workflow recipes](../WORKFLOWS.md) contain commands for repeating the user flows.

## Follow-up acceptance on the revised CLI

- The JSON order sample retained both adjacent IDs `9007199254740993` and `9007199254740992` and the nested buyer ID `9223372036854775807`. Analysis reported one precision exclusion. The CSV quantities `1,000` and `2,000` averaged 1500, with marked currencies excluded from quantity statistics.
- HTML extraction returned a relative source URL with its decoded query parameters. The preview and fingerprint-confirmed Markdown export retained the link. Plain text retained the label. Summary tests covered unspaced Chinese text and a long repeated passage.
- Missing lesson paths returned `TEACH_INPUT_READ_FAILED`. A one-topic request for five questions produced one CSV question and a shortfall notice on stderr. A lesson generated from the exported file identified that file as its source.
- The final macOS runs on Node 20.19.0 and 24.22.3 each passed 786 Vitest cases and 13 release-tool cases. The complete `corepack pnpm verify` gate passed on Node 24.22.3. Both runtimes also exercised the compiled CLI with the order-to-report inputs.
- The first clean-store pnpm installation retried one registry timeout successfully. The final installation used a new temporary project with the isolated store. It checked all 11 candidate packages and exercised order statistics, source links, Chinese word counting and the short quiz through the installed binary.

## Iterative review of the CLI

| Round | Input and observation                                                                                                                                                                                                                                                                                                  | Result                                                                                                                                                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | A partial project config hid a global cache path and output setting. A misspelled key and an invalid output format passed strict validation. A Markdown manual included examples as sources and truncated a parenthesized destination. Three spellings of the same integer produced different statistical decisions.   | Validate declared fields, inherit absent preferences and preserve sparse edits. Use the same Markdown destinations in extraction and text conversion. Compare the source against both the internal integer and its JSON spelling for fixed-point output. |
| 2     | A second handbook used an image as a link label, a reference definition and an autolink. HTML had literal heading punctuation, a heading wrapped across source lines and a preformatted block.                                                                                                                         | Resolve the handbook's destinations in source order. Use HTML heading and paragraph elements for summaries and outlines, and preserve literal code through Markdown export.                                                                              |
| 3     | Compare 257 independently generated orders with the CSV and JSON readers, a CSV export and exact rational statistics. Re-read a confirmed HTML-to-Markdown export. Change global preferences between project edits and between a migration preview and confirmation. Run the normal workflows across all nine domains. | The expected values, output channels, file effects and stale-plan rejection matched on both tested Node versions. No new reproducible issue appeared in this round.                                                                                      |

On macOS, Node 20.19.0 and 24.22.3 each passed 793 Vitest cases and 13 release-tool tests.
Outside the checkout, the newly packed CLI completed 31 workflow invocations across nine
domains and 32 independent checks of data, documents and config on **each** runtime.
These exercises used a loopback provider and local HTTP fixture. The full
`corepack pnpm verify` gate passed on Node 24 with pnpm 10.34.9, including
installation of all 11 tarballs in a fresh temporary project and store.

To repeat the focused regression tests from the checkout, run
`corepack pnpm exec vitest run packages/config packages/data packages/doc`.
The package README files document inherited config fields, numeric precision and
the supported Markdown link forms. Windows, Linux and live commercial providers
were outside this run.

## Discovering a task and reading its results

Searching for `表格抽样` or `links`, saving `defaults.output: json`, and comparing actual sales rows exposed three gaps. The CLI now shares command metadata between validation and help, applies output preferences consistently, and formats samples and extracted links for terminal reading.

Verification on macOS used Node 20.19.0 and 24.22.3. Each passed 808 Vitest cases, 13 release-tool tests and 31 packaged CLI invocations across the nine domains. In a separate terminal check, a Chinese query led to the sample command, a project preference produced JSON, and an explicit human override displayed the same data as a grid at 80 columns and individual records at 18 columns. An invalid file returned parseable JSON on stderr.

The complete `corepack pnpm verify` gate passed on Node 24. pnpm 10.34.9 installed the 11 local tarballs into a temporary project. npm 11.20.0 also installed the candidates into a temporary global prefix, where the executable passed discovery, configuration, file and pipeline checks. Network workflow checks used local fixtures. This pass covers macOS.

To repeat the focused checks, run `corepack pnpm exec vitest run packages/cli/src/discovery-output.test.ts` after building.
