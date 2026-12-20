# Local analysis evaluation, 2026-12-16

The inputs are generated examples and ZaoWu source history. No customer data, external business cases, model service or blind production sample is involved. Run from a built checkout on a machine with Git. Native recognition needs macOS with Swift and Vision.

```sh
corepack pnpm build
corepack pnpm eval:local
corepack pnpm eval:tasks
corepack pnpm eval:tasks --held-out
corepack pnpm --silent eval:tasks --history --json
corepack pnpm verify
```

## What the new checks measure

[The local evaluation](../../scripts/evaluate-local.mjs) runs the CLI in an isolated temporary directory. It produces JSON and fails on a mismatch. CI runs it separately from the [existing controlled tasks and history replay](2026-12-13-core-tasks.md). The scores use different units, so keep them separate.

| Check        | Local observation                                                                                       | How the check works                                                                                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Callers      | 12 of 12 broken contracts located, zero unexpected diagnostics in the 24 cases                          | The same consumer sees a breaking edit and a compatible edit in separate modules. Match the expected file, line and TypeScript code. Keep an existing error in each consumer. Twelve consumers use re-exports and eight use named package imports, with overlap.                                                |
| Scan         | Both pages had zero normalized character edits. The focused excerpt matched page 2.                     | Compare recognition against two short transcriptions in reading order. Apply NFKC normalization and ignore case, punctuation and whitespace. Fail above 10% edit distance on either page, incorrect column order or an ungrounded focus match. Other platforms run preview and explicitly skip recognition.     |
| Measurements | 128 of 128 generated workbooks passed. Maximum absolute difference in Pearson r was about 1.67 × 10⁻¹⁶. | Use seeded integer series, some shifted by 10¹², plus deliberately incomplete rows. Compute sums and cross products with BigInt and compare against the CLI within 10⁻¹². Verify observed dates, daily counts, averages, pair counts and exclusion reasons independently. Alternate 1900 and 1904 date systems. |

[The two-page PDF](../../examples/docs/scan.pdf) contains rasterized English text in two columns followed by a single Chinese note. The normalized score does not measure punctuation or formatting fidelity. Manual checks also covered PNG, JPEG, a blank image, a blank middle page, an unreadable PDF, page selection on a 13-page document and an out-of-range selection. Handwriting, dense tables and irregular columns still need manual inspection.

## Review of the working changes

This was the earlier snapshot. The [subsequent workflow check](2026-12-16-workflow-comparison.md) revisits generated imports and CI coverage.

The original checkout includes untracked new modules. A disposable local clone with all candidate sources in its own index allowed a staged comparison against the current commit without changing the original index. The first relative-only check exposed 21 apparent errors related to missing workspace types and the import.meta environment. After resolving tracked local package exports and supplying the standard module URL, the repeat check found no new supported diagnostics across 142 dependent files. It covered 185 tracked JS/TS sources, 12 manifests and 89 resolved workspace imports.

Three relative imports target generated CLI output under dist. Two of the dependent scripts therefore received import checks only. The build, execution of both evaluation scripts and packed CLI smoke checks exercise those paths separately. The check deliberately excludes external dependencies, untracked files, project-specific aliases and compiler plugins. Further validation still requires the project's own compiler and tests.

## Verification record

On Apple Silicon running macOS 27.3, Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1 each passed 869 Vitest tests, 21 Node tests, the local evaluation, 400 controlled tasks and 300 fixed history checks. The 80 held-out tasks also passed separately on Node 26. They are a subset of the 400. The controlled suite does not establish general production accuracy.

The full Node 26 gate covered build, test types, structure, schemas, rich fixtures, JSON contracts, 41 command capability entries, smoke tests, lint, format and artifacts for all 11 packages. An isolated frozen-lockfile install with lifecycle scripts disabled passed the build and local evaluation. Packed pnpm and temporary npm prefix installations exercised the caller check and the bundled native OCR helper. The production audit policy passed. Linux, Windows and Intel Mac behavior remains unverified locally.

## Reproduce individual tasks

```sh
corepack pnpm --silent zw dev review --worktree --impact --json
corepack pnpm --silent zw doc scan examples/docs/scan.pdf --focus 周五 --dry-run
corepack pnpm --silent zw doc scan examples/docs/scan.pdf --focus 周五 --yes --json
corepack pnpm --silent zw data analyze examples/data/deliveries.csv --metric freight --trend day --json
```

A clean worktree has no patch to review. Select an existing staged patch with the staged option when appropriate. Check the coverage fields before interpreting an empty issue list. Scan evidence and coordinates belong to recognized text. Verify exact wording against the source image.
