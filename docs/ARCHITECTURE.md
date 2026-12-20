# ZaoWu Architecture

This document defines the long-term structure of ZaoWu. It is meant to keep the
project coherent as new tools are added.

## Product Shape

ZaoWu is one CLI product:

```bash
zw <domain> <action> [target] [options]
```

Root commands are reserved for product lifecycle and diagnostics:

```bash
zw init
zw doctor
zw --help
zw --version
```

Feature commands should live under a domain:

```bash
zw ai ask "Explain this project"
zw dev review
zw dev commit
zw doc summary report.pdf
zw data analyze sales.xlsx
zw auto run workflow.yml
zw plugin install readme-gen
```

Avoid one-off root commands such as `zw pdf-summary`, `zw review-code`, or
`zw aiCommit`.

## Package Boundaries

The repository should grow through modular packages instead of unrelated scripts.

```text
packages/cli       Command parsing, command routing, process I/O
packages/core      Shared errors, error codes, capabilities, domains, and helpers
packages/config    Config discovery, loading, schema validation, path rules
packages/ai        Provider abstraction and model-facing interfaces
packages/dev       Development workflows such as review and commit help
packages/doc       Document workflows such as summary, extract, and convert
packages/data      Data workflows such as inspect, analyze, and clean
packages/auto      Automation workflow validation and execution
packages/web       Web workflows, added only when the CLI foundation is stable
packages/teach     Teaching workflows, added only when the foundation is stable
packages/plugin    Plugin workflows, added after the core product is stable
docs/experience    Product and command experience specs
```

Do not create a package just because a single helper exists. Create a package
when the command domain has a stable boundary and tests can describe its behavior.
The foundation may include empty domain scaffolds so later work has a clear
destination, but those packages should expose planned commands instead of fake
implementations.

## Dependency Direction

Dependencies should point in one direction:

```text
packages/cli
  -> packages/dev, packages/doc, packages/data, packages/auto, packages/plugin
    -> packages/core, packages/config, packages/ai
```

Allowed:

```text
cli -> dev
cli -> doc
dev -> core
dev -> config
dev -> ai
doc -> core
data -> config
```

Avoid:

```text
dev -> cli
doc -> dev
data -> doc
ai -> dev
config -> cli
core -> config
```

When two feature packages need the same helper, move the helper to `core` only if
it is truly generic. If the helper is domain-specific, keep it in the owning
package and do not share it prematurely.

The boundary guard in `packages/core/src/boundaries.test.ts` discovers workspace
packages and checks TypeScript imports, re-exports, literal dynamic imports,
relative paths, project references, manifest dependencies and cycles. Feature packages must not import each other,
shared packages must not depend on feature packages, and no package should
depend on `packages/cli`. Cross-domain behavior should flow through
`packages/cli` routing or a stable shared abstraction in `core`, `config`, or
`ai`.

## CLI Responsibilities

`packages/cli` should stay thin. It may:

- parse arguments
- choose the command handler
- format final human or JSON output
- set process exit codes
- call feature packages

It should not:

- contain Git review logic
- parse PDFs or spreadsheets
- call model providers directly
- mutate files outside clearly confirmed commands
- hold domain-specific business rules

### From arguments to a result

Every domain exposes a lightweight `./domain` entry with action names, status
and capabilities. Available actions define the required keys for CLI catalog
entries, lazy handler imports and help. The compiler checks option names against
the flag registry. The standalone version path loads only CLI and core modules.
The CLI parses an invocation once. `command-routing.ts` resolves help, checks the inputs and selects a handler. `command-catalog.ts` composes the registry. The data, dev and doc entries in `catalog/` own target limits, accepted options, search terms and examples. `DomainEntries` checks each group against the commands declared by its domain. The combined catalog checks completeness for all actions. Action availability and sensitivity come from the owning domain. Task search reads that metadata directly and never needs to execute a handler.

`presentation.ts` chooses the output mode before a handler streams or returns its result. It reads preferences on demand and shares the snapshot with AI provider selection. Help, version and explicit output modes can be rendered without reading a project file. Domain commands that depend on configuration still perform their required checks. The same output choice governs completed results and errors. The process entry point handles stdout, stderr and terminal-safe streaming.

## Feature Package Responsibilities

Feature packages own domain behavior.

For example, `packages/dev` should own:

- Git repository checks
- diff collection
- review planning
- commit message generation logic

`packages/doc` should own:

- document input validation
- document extraction
- document summary workflows

`packages/data` should own:

- table input validation
- data inspection
- analysis result generation

## AI Boundary

AI behavior should flow through `packages/ai`. Network adapters declare their
endpoint, model settings, authentication, request format, response reader and
stream protocol together in `adapters.ts`. AI commands compare the model and
endpoint against the prepared target before sending. Secrets stay outside the
target object. Git-assisted commands derive metadata and evidence from the same
tracked patch as the prompt. The plan binds the full patch and the sent excerpt.

Feature packages should not import a concrete provider directly. They should ask
`packages/ai` for a provider through a stable interface. This keeps future model
changes from leaking into every command.

AI commands must be transparent about:

- what files or text are read
- what request is sent to the provider
- what output is generated
- whether any file or Git state will change

The OpenAI adapter uses the Responses API. OpenAI, Anthropic, and Ollama stream
text for interactive `zw ai ask` output and request a complete response for
`--json`. The provider interface keeps request shapes inside `packages/ai`.

## Config Boundary

`packages/config` owns `zw.yml` discovery and validation.

Config files may describe project behavior, defaults, paths, and provider names.
They must not store secrets such as passwords, API keys, private keys, ID
numbers, recovery codes, or tokens.

Secrets should come from environment variables or a later explicit secret
provider design.

`zw.yml` is versioned. `zw config migrate` owns future config rewrites and should
preview before writing unless `--yes` is provided.

## Safety Boundary

Commands that write files, delete files, modify Git state, run shell commands,
install dependencies, send network requests, or access secrets are sensitive.

Sensitive commands must support at least one of:

- preview
- confirmation
- `--dry-run`

Destructive actions should require confirmation by default.

Domain packages declare a capability ledger in their `DomainDefinition`. Sensitive
CLI handlers should also emit an operation plan that lists:

- files read
- files written
- files deleted
- Git or shell execution
- network targets
- secrets used
- plan schema version
- confirmation requirements

This gives users a predictable preflight view before ZaoWu reads, writes, sends,
or executes anything sensitive.

## Command Addition Checklist

Before adding a command:

1. Choose the command shape.
2. Confirm the owning domain.
3. Create or update a spec in `docs/experience/`.
4. Add behavior in the owning package.
5. Wire the command through `packages/cli`.
6. Add tests for happy path, invalid input, important errors, JSON output, and
   dry-run behavior when relevant.
7. Add its CLI metadata to the matching `packages/cli/src/catalog/` group or `packages/cli/src/command-catalog.ts` and author its action help. Available domain actions automatically enter the contract registry. Supply the matching result schema.
8. Add or update stable error codes in `packages/core/src/error-codes.ts`.
9. Update README or related docs.
10. Run the full validation suite.

## Current Priority

The project is in the foundation hardening phase. Do not jump to cloud services,
desktop apps, plugin marketplaces, browser automation, or long-running autonomous
agents until the CLI, config, safety model, AI abstraction, and first practical
document/data workflows are stable.

## Source layout and dependency direction

Library entry points declare the public surface. Domain metadata has a separate
import path so help can load without initializing a provider or a format reader.
Implementation modules import their siblings directly. [Source structure](source-structure.md)
describes the checks for entry points, cross-package imports and static cycles.

The CLI catalog binds actions to handlers. Help modules follow the domain definitions.
Handlers translate options and present results. Parsers, calculations and review
policies stay in their owning packages.

- Review builds Git snapshots, resolves manifests and direct compiler mappings in memory, then compares caller diagnostics. The CLI applies the optional CI exit policy to the completed report.
- Table readers send cells to one bounded grid builder. The document package exports data and CSV without importing the data package. CSV is the interchange format at the shell boundary.
- File and pipe inputs share decoding, parsing, numeric and quality rules. Optional location metadata travels alongside records, leaving source values unchanged.

## Local analysis boundaries

- `dev/review-with-impact` selects a tracked or committed patch and reuses the existing in-memory compiler. `dev/worktree-review` applies the same analysis after including explicitly selected new sources. Both finish the caller check before deriving findings.
- `dev/impact-patch` verifies added lines against the selected source. `dev/impact-calls` resolves direct Node imports at the use site. `dev/impact-comments` checks whether standalone comments explain a change in full. Only categories by line offset and a flag for the test check enter private hunks. Missing, malformed or mismatched sources use the same bounded patch scanner as ordinary reviews and commit previews. `dev/script-imports` supplies shared operation names.
- `dev/finding-set` bounds repeated line evidence. `cli/review-locations` sorts and groups examples after warnings have been counted. Display limits never change the strict outcome.

- Impact checks consider reverse dependencies and directly edited callers in both snapshots. A new type error in an edited caller can be found even if the dependency stayed unchanged. Syntax failures limit downstream comparisons. Clean repairs pass without inheriting baseline failures.
- PDF drawing and text coordinates feed separate grid and alignment readers. Only opt-in alignment sees the remaining unassigned text. Both readers use the same document-wide table budgets.
- Decimal moments use power-of-ten integer coefficients reconstructed from accepted quantities. The scale comes from finite numbers. The group comparison module consumes the same record numbers and calendar days as daily means. The CLI formats comparisons separately from quality and trace output.

- Committed reviews resolve the target and HEAD once. The patch reader and the caller analyzer share immutable commit IDs. The tree reader uses the same bounded Git object decoder as index reviews. No checkout or project execution is needed.
- Document readers normalize tables into a grid with explicit spans. The PDF.js operator adapter, grid reconstruction and text assignment live in separate modules. All document readers share validation and the policy for projecting a single vertical label. The CLI passes a selected grid and source coordinates in memory to the data package. There is no temporary CSV file, cross-domain dependency or duplicate statistics engine.

- Local JS/TS patch checks share one lexical pass per side. `dev/script-fragments.ts` preserves strings as tokens and masks them for text rules. `dev/script-bindings.ts` tracks visible import names and scoped aliases. `dev/script-calls.ts` classifies candidate calls before `dev/diff-rules.ts` selects the first changed site per category. Git context can establish an alias but never supplies a reported line. The syntax reference tests use TypeScript separately.
- The dev package builds bounded Git snapshots and resolves relative imports and tracked local package exports in memory. Only impact mode loads the pinned TypeScript compiler. The compiler host exposes snapshot sources and bundled ES2022 declarations. Imported projects cannot supply compiler plugins. Additional diagnostics stay separate from the patch findings.
- The doc package owns a single confirmed recognition step. Node reads and fingerprints one bounded input, then pipes those bytes into a packaged Swift helper. The helper returns normalized bounding boxes. Reading order, evidence selection and CLI rendering remain independently testable. Text extraction never starts OCR automatically.
- The data package maintains a separate mapping from parsed record numbers to workbook days. Grouping, duplicate checks and correlation retain the original values. A shared selection pass accounts for every excluded record once per comparison.
- The CLI owns help, routing and presentation. The local evaluation suite enters through the CLI, compares results with independent expectations, and keeps platform-specific skips explicit.

### Extending local analysis

- `dev/impact-snapshot` owns the shared input budget. `dev/impact` partitions by language before loading the required analyzer. The Python path separates grammar recovery, name binding, syntax extraction, argument binding and the two-snapshot comparison. It never starts an interpreter. A separate fragment scanner can review a Python patch without an impact snapshot.
- `doc/table-selection` validates PDF continuity, and `doc/table-projection` applies per-table fills and constructs one record sequence with page offsets. The data package independently validates contiguous segments. Trace coordinates are resolved only for example records. CSV export and direct analysis share the same projection.
- `data/decimal-moments` accumulates integer coefficients at decimal scales. The statistics layer handles sorted observations, rank ties and outlier selection. Both correlations share the same filtered pairs. Searching for the first and last in-range observations avoids running high-precision fence comparisons on every record.

### Local additions and revision comparison

- `dev/untracked` accepts Git's nonignored paths and extends only the current impact snapshot. `dev/worktree-review` derives addition hunks from those bytes. This path has no Git writes or AI transport. The ordinary staged, committed and name-only paths keep their original scope.
- `cli/handlers/document-input` adapts a document selection into a grid. `data/document-grid` and `data/trace` provide validation and source positions shared by analysis and comparison. Workbook and delimited readers share a named read context for positions, sampling, header policy and calendar projection.
- `data/comparison-input` builds the per-source index. `data/comparison-records` matches exact keys and shared columns. `data/compare` folds that sequence into the existing bounded report. `cli/comparison-output` presents the result. The data package has no dependency on a document reader.

### Source evidence across readers

- `dev/impact-compiler` selects compiler diagnostics and builds stable site keys. `dev/impact-graph` traverses each revision independently and reconstructs upstream paths only for visible diagnostics. `dev/impact` counts edited standalone sources separately and subtracts baseline diagnostics. `dev/impact-objects` enforces per-snapshot byte and file budgets independently of Git framing.
- `doc/prose` separates paragraph and line-boundary rules from ranking and presentation. Wrapped search maps normalized offsets back to physical lines. Only extracted text is returned. `cli/search-output` marks ranges and overlapping context.
- `data/workbook-evidence` reads cell types and cache state inside the selected rectangle before filtering blank rows. The ordinary readers share the resulting counts and addresses. Formula mode stores the physical cell identity separately from its text so a literal cannot be mistaken for a formula. `cli/workbook-output` renders evidence and worksheet addresses.

### From evidence to reports

- [Condition changes](../packages/dev/src/condition-changes.ts) builds the expression key and checks every changed token in a uniquely paired expression. The [behavior scanner](../packages/dev/src/behavior.ts) owns source order, language state and advice. A partial token explanation must never suppress other change checks.
- [Text differences](../packages/core/src/text-difference.ts) locate the middle remaining after matching the common prefix and suffix. Document hunks determine which lines pair. Data comparison previews decide when a cell needs this evidence. The CLI formats the same bounded spans in both reports. Source positions count code points and always refer to original text.

- `cli/review-findings` computes strict counts once and ranks copies for display. Grouping never mutates the domain findings or changes CI decisions. `cli/review-output` arranges the report sections.
- `doc/search` exposes `searchRecords` and uses the same iterator to build `searchDocument`. Overlapping windows advance one location cursor in document order. Wrapped excerpt limits are checked before yielding a header.
- `data/comparison-records` validates both inputs and all keys before returning a generator. Only a single difference needs to be materialized at a time. Readers still hold bounded source data, indexes and locations in memory.
- `cli/jsonl-output` handles framing, control escaping and the final strict result for both iterators. The executable awaits stdout writes. Embedded callers of `executeCli` can pass `onJsonl` for sequential batches of complete LF-terminated lines. Without a sink, capture is capped at 16 MiB. The sink receives no success trailer until preceding writes finish. The AI text callback is independent.

### Preserving evidence until presentation

- `dev/impact-compiler` classifies supported TypeScript diagnostics, including nullable use and required returns. `dev/impact` subtracts baseline sites and applies coverage limits. `cli/review-output` owns the user advice.
- `doc/read-document` identifies formats eligible for soft wrapping. `doc/prose` owns the shared span index and overlap limit. `doc/evidence` ranks original paragraphs and matched spans. `doc/search` enumerates hits and context without the ranking step.
- `scripts/evaluation/cli_runner.py` owns checkout paths, isolated Git settings and exit and output checks for local reference runs. It uses only the standard library. Each evaluation imports the independent readers or numerical libraries that it needs.
- `data/weights` aligns positive weights with parsed observations by original record number after filtering. `data/mean` accumulates decimal totals, products and weights for a population, group, day or endpoint without expanding records. The same eligible rows produce the equal-row control. The CLI only formats these results.
- `data/trace` samples decisions per column and reason as observations pass through analysis. This keeps evidence of a late invalid date even when ten earlier exclusions are all bad weights. It resolves physical positions after ordering and limiting the samples.
- `data/analysis` selects observations. `data/decimal-moments` supplies exact decimal totals and rounds ratios to the nearest binary64 value, resolving ties to even from the integer remainder. `data/trend` keeps means as integer ratios until final conversion, including the fixed-share calculation. `data/group-trend` checks group eligibility at common endpoints. `cli/analysis-trend` renders the resulting numbers and dates without deriving directions from displayed averages.

## Preserving source identity across workflows

- `cli/args` collects values in invocation order. `getValue` preserves the last-value rule for singular options. Comparison explicitly consumes `getValues` for keys.
- `data/comparison-key` constructs the index and validates blank or repeated identities. Scalar lookup retains the original text. Compound lookup uses a JSON-encoded tuple of strings. The public key comes directly from the ordered row fields. Both previews and JSON Lines consume `comparison-records`. `data/location-output` describes physical source positions for errors, traces and comparisons.
- `cli/table-options` binds a heading depth to the same input as the sheet or table selector. Each side of a comparison keeps its own selection. The CLI validates options before reading a file. The package readers also validate direct library calls.
- [Header resolution](../packages/core/src/header-names.ts) reserves literal names and records physical positions before allocating aliases. Readers retain original spellings until that decision. [Data import](../packages/data/src/header-names.ts) accepts assignments for a single file and rejects them in comparisons. A selected document table also requires unique names. [Source metadata](../packages/data/src/source.ts) carries the decision through to CLI output. Callers should reuse the resolved names for selection and export.
- `core/header-labels` joins unambiguous labels within a shared expansion budget. `doc/table-headers` and `data/workbook-headers` supply format-specific spans and keep the original grid. `doc/table-projection` and `data/workbook-merges` apply explicit body-label choices separately.
- `data/workbook` lists sheet names and loads only the selected sheet's cells. `data/workbook-grid` owns the used rectangle and translates from zero-based reader indexes. `data/workbook-evidence` checks sparse cells against that rectangle before a sample, export or comparison can escape. It checks formula keys against the final projected names.
- `data/source-location` resolves original records after filtering. Each worksheet record keeps its physical row and left edge. Column-specific traces include the column offset. A PDF range resets the header offset on every page. Formatting these positions belongs to `data/location-output`.
- `dev/python-syntax` recognizes a top-level Python main guard from the syntax tree. `dev/python-modules` considers a sibling file for that caller in that snapshot only. The package index stays independent of script directories. Competing candidates are reported as unresolved.
- `dev/python-arguments` derives parameter modes and call shapes from grammar nodes. `python-syntax` collects references. `python-scopes` resolves declarations after inspecting the whole lexical scope. `python-modules` follows explicit imports within each snapshot. `python-signature` indexes keyword slots once per function. It checks guaranteed keys, the minimum number of positions and the first slot already bound by keyword. A possible outcome stays undecided unless all expansions agree. `python-impact` subtracts previous failures by resolved definition and argument shape. Skipped examples expose only locations and reasons.

## From a change to the supporting records

- `dev/local-patch` derives changed ranges from a contextual Git diff. `dev/behavior` keeps separate old and new fragment scanners for each context window. `dev/comparison-limits` identifies standalone operands. The shared `core/decimal` key normalizes decimal spellings without rounding, while data analysis independently decides which numbers are usable.
- `doc/pdf` constructs the export layout from physical pages and supplies their source intervals. `doc/search` clips matches and context to those intervals. A string that looks like a separator can be genuine content.
- `data/json-records` validates JSON grammar, top-level field uniqueness, positions and table budgets. `data/json-cells` reads the original tokens without recursive descent so that columns, identifiers and nested numeric text survive decoding. CLI output framing remains independent of record input.
- `scripts/evaluate-workflows.mjs` exercises the built CLI as separate processes, including standard input and output, error streams and strict decisions. Its task results are separate from the pinned regression corpora.
- `corepack pnpm typecheck:scripts` checks the JavaScript under `scripts/` after the packages build. Script parameters can rely on inference or JSDoc. The exception for implicit `any` applies only to these scripts and leaves the package and test TypeScript settings unchanged.

## Field names across source formats

- `dev/impact-packages` indexes exact manifest targets once per snapshot. `dev/public-entries` pairs them by import path. `dev/public-surface` reads the local TypeScript namespace and export declarations. `dev/public-signatures` compares the sets of accepted argument counts across overloads. `dev/public-api` groups public surfaces by their common type environment. `dev/public-report` owns evidence limits and coverage totals. `cli/review-public-api` handles display only. The existing snapshot size limits also apply to public API checks.
- `dev/virtual-compiler` supplies the closed TypeScript host for caller diagnostics and package checks. `dev/public-type-program` puts the two reachable module graphs and a baseline copy under separate roots. It replays each snapshot’s own import map and excludes graphs with ambient augmentation, file references or unsupported library references. The copy distinguishes private declaration identity from an incompatible edit.
- `dev/platform-declarations` follows supported standard reference directives across the reverse import graph. The nearest direct compiler options and ancestor manifests supply defaults. Only the libraries shared by the revisions can affect a type comparison. Each environment receives its own lazily built program so DOM globals cannot leak into a Node package. The Node profile uses a pinned runtime dependency on `@types/node` and its `undici-types` declarations. The reviewed project supplies no dependency paths. `dev/caller-programs` groups local diagnostics by the environment selected for each file in its own revision. It replays resolved imports in a closed program per profile. In a mixed project, even the default profile receives a separate program so a DOM reference cannot add globals to unrelated files.
- `dev/public-shapes` checks a replacement value against the original value type. For a type-only contract it checks both assignment directions. The same control copy rules out false failures on private identities. `dev/public-type-probes` binds each supported generic use once in the old declaration's scope and applies it to both revisions and the control. Its private imports resolve only in that compiler. Generated aliases never enter the original export inventory or the repository.
- `dev/public-types` checks replacement of callable exports only after the arity check passes. `dev/public-type-coverage` inspects reachable parameter, predicate, result and member types. Unavailable types produce coverage gaps. For a simple function, independently resolved slots can still prove a break. `dev/public-fields` follows a bounded path of declared public properties for that evidence. It never formats diagnostic messages or type text.
- `dev/impact-compiler` builds the virtual program and resolves dependencies. `dev/impact-diagnostics` classifies indexed reads, type queries, tuple bounds and writes. Baseline subtraction uses the expression at the diagnostic site and groups spelling suggestions with their corresponding property errors. This keeps changes to an inferred type from recreating old errors.
- `doc/document-text` defines the text, native structure and physical page intervals consumed by the readers. `doc/docx-styles` resolves Word styles. `doc/docx` creates positions while emitting text, before any Markdown formatting. HTML supplies the same structure contract. Only inputs without native structure fall back to Markdown heading recognition.
- `data/comparison-mapping` validates the one-to-one correspondence before indexing records. `data/comparison-input` uses the source-specific keys for formula checks, label projection validation and lookup. `data/comparison-records` joins by those indices, keeping the original layouts and coordinates. The CLI translates the selected merged label before asking the document adapter for the revision grid.

## Delivering and verifying reports

- `packages/doc/src/search.ts` prepares a replayable search over one read. Every traversal starts a fresh section and page cursor. `searchRecords` retains its generator API. `searchDocument` still collects results for package callers.
- `packages/cli/src/search-output.ts` writes one ordinary JSON object or a human report in batches. Searching with context can require a second pass over the snapshot. The extra traversal trades CPU time for lower peak memory. `jsonl-output.ts` emits one ordered sequence without replay. The executable waits for write callbacks in `output-transport.ts`. Captured responses from `executeCli` still require room for the resulting string.
- `scripts/verify-json-contracts.mjs` selects domain suites. `scripts/contracts/runner.mjs` owns the temporary workspace and checks process results. `schemas.mjs` loads command schemas and enforces coverage. `semantics.mjs` checks relationships between records. Installed-package checks in `scripts/installed/` use those same consistency checks through the installed executable.
- A change to the verifier itself needs a negative control. The tests in `scripts/contracts/integrity.test.mjs` corrupt valid responses, interrupt writes and throw during setup to exercise cleanup.

## Keeping selection and source identity together

The [status migration](experience/ZW_STATUS_MIGRATION.md) exercises three independent packages through public CLI output. The workflow runner owns the fixture and expected results. Domain code has no knowledge of the example states.

- `dev/impact-diagnostics.ts` classifies comparisons by compiler code. It matches existing issues by site and source span so a change in the printed union does not resurrect an old issue. The matching text stays internal.
- `doc/phrase.ts` owns normalized literal search and Unicode boundaries. `prose.ts` maps normalized spans onto original lines. Summary windows carry clipped edges so a cut cannot create a new word. CLI output reuses the prepared query.
- `data/row-filter.ts` validates and copies conditions before stream consumption. `data/analysis-columns.ts` assigns column roles for both readers. `doc/table-projection.ts` and `data/workbook-merges.ts` translate source coordinates and errors around `core/merged-cells.ts`. The shared projection checks column coverage using prefix counts, copies only changed rows and accounts for repeated characters across document segments. Worksheets check stored cells as well as displayed text before projection. After complete input validation the filter selects row references, preserving the original record index. Use `recordAt` to translate an iteration position and `sourceRow` to dereference a record. Dates and locations are always keyed by original record. `source-location.ts` projects those IDs into reader coordinates for matching rows, exceptions and comparisons.

## Document revisions

[Document comparison](experience/ZW_DOC_COMPARE.md) separates extraction, line alignment and report delivery.

1. `comparison-source.ts` retains each text snapshot and its original locations. It excludes generated PDF separators. Normalization affects only comparison keys.
2. `line-alignment.ts` matches common ends, prunes lines with no partner and finds a longest common subsequence. Up to a million candidate pairs use increasing subsequences of revision positions. Dense candidates use a bounded Myers frontier with a subsequence fast path. If that frontier exceeds 2,048 edits or 32 million successful line comparisons, `repeated-lines.ts` tries a bit-vector alignment, storing every 512th row and replaying one block at a time. This fallback caps the product of remaining lengths at 1.5 billion and the symbol masks at 100 million bits. Above the limits the CLI returns a structured error before any output.
3. `comparison-hunks.ts` merges context windows and emits before and after records in one forward pass. `compare.ts` exposes a materialized report and a reusable prepared comparison. Both use the same immutable counts. No output sink triggers a second source read.
4. The CLI shares `report-writer.ts` with document search and `jsonl-output.ts` with data comparison. `scripts/contracts/doc-comparison.mjs` checks record ordering, original positions, range consumption, totals and strict exit behavior independently of schema validation.

## Input streams

`core/input-encoder` converts bounded string chunks into UTF-8 bytes, preserving a trailing high surrogate between reads. It validates byte chunks without copying them. The data reader accumulates bounded bytes before choosing an encoding. The AI reader decodes UTF-8 incrementally and enforces its character limit and cancellation policy. Neither reader accepts an incomplete character at end of input.

[Office XML decoding](../packages/core/src/office-xml.ts) charges each decompressed chunk to a caller-owned budget before decoding. It detects the byte order across chunk boundaries, validates the XML declaration and finishes the decoder before handing off a result. [Word](../packages/doc/src/docx-xml.ts) supplies a per-part budget and parses the returned text. [Excel](../packages/data/src/workbook-archive.ts) shares one budget across all entries, including binary data. It keeps the original archive for UTF-8, replacing UTF-16 parts in memory only when needed. It charges the larger of the input and replacement sizes for each converted part. Sheet selection, cell ranges and projection belong to the worksheet reader.

## Local test evidence

[The behavior scanner](../packages/dev/src/behavior.ts) provides the removed and added tokens for each contiguous edit to [the test check](../packages/dev/src/test-evidence.ts). The check compares token order within that edit and tracks matching package paths. It also looks ahead within the added lines for static disabled test calls. [Diff rules](../packages/dev/src/diff-rules.ts) emit bounded line evidence for the hunk. The summary uses the set of edited test paths to report packages with no matching test change. A review never imports or runs the project's tests.

## Explaining public changes

The TypeScript comparison owns assignment checks and coverage. [Public field inspection](../packages/dev/src/public-fields.ts) walks a pair of types for two purposes. It traces incompatible assignments to their declared members and checks previously readable optional fields even when the assignment succeeds. It tracks recursion on the active path so shared child types can produce evidence under different fields. The CLI groups bounded path examples under the existing finding. The [consumer check](../scripts/evaluation/public_shapes_check.py) compiles one property access per line outside the reviewed repository.

[Field locations](../packages/dev/src/public-member-locations.ts) resolve property and type alias positions from their own source snapshots. They keep evidence separate from the compatibility decision. The [CLI summary](../packages/cli/src/review-declarations.ts) groups identical pairs of locations across visible findings, leaving strict counts unchanged. [Terminal text](../packages/cli/src/terminal.ts) quotes ambiguous spaces in paths, document lines and data values at display time. Machine reports retain the original strings.

[Variant matching](../packages/dev/src/public-variants.ts) pairs explicitly tagged object branches within the field walk's shared inspection budget. Only unambiguous literal tags participate. Paths omit tag values, so the walker deduplicates them before applying the preview limit. Compiler assignment checks remain independent of these limits.

## Confirmed workflow execution

[Planning](../packages/auto/src/plan.ts) owns the rules for deriving steps. The [execution snapshot](../packages/auto/src/execution-snapshot.ts) copies the caller's plan synchronously, derives the expected steps from the captured workflow and checks the current operation plans. Any mismatch stops the entire run before destination probes or file creation. The executor still checks physical output paths and publishes each file exclusively. [Receipt construction](../packages/auto/src/receipts.ts) keeps failure-only states on the error path. A write failure can leave earlier complete files in place.
