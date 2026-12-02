# ZaoWu Changelog

## Unreleased

## 1.4.0 - 2026-12-02

- Find commands by task in Chinese or English with `zw help --search`. Action help now exposes copyable examples and supported options in JSON.
- Apply project and global output preferences to ordinary results and errors. Override one run with `--human`, `--json`, or supported `--raw`.
- Read sample rows as a table, inspect example field values in schemas, and see headings, destinations and frontmatter in document extraction.

- Validate declared configuration before defaults can mask invalid fields. Sparse project settings inherit global preferences through single-key edits. Migration previews show the effective values that the canonical file will store.
- Preserve link destinations with parentheses, titles, reference labels and nested images when extracting Markdown. Text exports keep code examples intact. HTML summaries and outlines use HTML element boundaries.
- Apply the same reporting precision to equivalent fixed-point and scientific spellings of a quantity.

- Preserve exact numeric tokens in JSON samples and nested cells. Recognize grouped quantities such as `1,000` and report precision exclusions in statistics.
- Preserve body anchor destinations in HTML extraction and Markdown export. Plain text keeps readable link labels. Summaries use Unicode word segmentation for Chinese and Japanese text.
- Teaching commands identify file and topic input. Missing explicit paths fail, and a short quiz reports the requested count, actual count and reason. Canvas CSV uses stderr for the notice.

- Pipe document conversions and cleaned tables as exact UTF-8 with `--raw`.
  File previews use stderr and a confirmed export completes before stdout is emitted.
- Use `--display-values` to read formatted XLSX dates, percentages and padded
  identifiers. Table reports identify the worksheet and representation, inspection
  shows missing cells per column, and cleaning reports its changes. Schema
  inference retains at most three distinct examples per column while checking
  all values that can still affect the result.
- Recognize single-line underlined Markdown headings in outlines, summaries
  and teaching material. Preserve fenced and indented code during text conversion.
- Start from a working local example in root help and recover from common typos.
  AI previews describe input size and the environment setup needed to confirm.
- Git review and commit previews suggest checks for the selected diff across
  project types. Worktree reviews show the untracked paths that need inspection.
- Workflow previews display ordered steps and a copyable confirmation command.
  Confirmations bind resolved messages and the exact association of steps,
  destinations and contents. File-backed plans report occupied targets,
  duplicate physical paths and missing parents before confirmation. Obtain a
  fresh fingerprint after upgrading. Workflow files accept UTF-8 and BOM-marked
  UTF-16 and reject malformed text before planning.
- Add `--strict` to doctor, config/plugin/workflow validation, and workflow
  planning. CI can fail on a diagnostic while retaining the full stdout report.

## 1.3.1 - 2026-11-25

- Bind `zw dev sync` confirmations to the worktree and origin. Fetch the named
  branch, check for newly exposed discard risks, and reset to the verified commit.
  A deleted remote branch, edits to an obstructing file, or a new discard risk
  stop a fingerprinted reset. A tag sharing the branch name cannot redirect sync.
- Report repository-wide paths from subdirectories in Git status, commit previews,
  and reviews. Show the branch name before the first commit and preserve trailing
  whitespace in patches.
- Resolve the physical output directory in document and data export previews.
  Report occupied targets and missing directories before confirmation.
- Accept versioned provider URLs, preserve whitespace in multi-block AI
  answers, and recognize SSE events terminated by a carriage return.
- Read UTF-8 and BOM-marked UTF-16 documents, teaching material, CSV and TSV.
  Generate teaching plans and quizzes from Markdown headings and prose outside
  frontmatter and code blocks.
- Export CSV or TSV according to the requested extension. Preserve exact XLSX
  sheet names, count trimmed cells, and improve averages for very large or
  cancelling values.
- Validate workflow variable maps, preserve whitespace and check for occupied
  destinations and equivalent filenames on the destination volume before
  creating outputs. Report unreadable local configs and
  reject config edits larger than the one MiB read limit.
- Resolve named local plugin directories and verify manifest IDs and fields.
  Respect quoted response charset parameters and keep complete Unicode
  characters at web preview limits.

## 1.3.0 - 2026-11-21

- Preserve the command exit status and complete confirmed file saves when a
  downstream reader closes its output pipe early.
- Add `zw ai ask --raw` for scripts that consume complete model answers. Send
  previews to stderr and keep the existing confirmation rules.
- Exercise npm global installation with a temporary prefix on both Mac runners
  and stop standalone pnpm version switching in `zw doctor`.
- Add macOS doctor checks for native and Rosetta runtimes, Homebrew PATH, and
  competing ZaoWu installations. Diagnose missing Apple developer tools before
  invoking system Git and test Apple Silicon and Intel in CI.
- Let `zw ai ask --stdin` read UTF-8 text from a pipe or redirection. Keep
  network requests and saved answers preview-first, with fingerprints bound
  to the piped content and input metadata available in JSON.
- Validate model review locations against the exact patch sent to the provider.
  Truncate at complete diff lines, disclose the actual character count, and
  omit citations outside that patch.
- Enforce stream line limits across response chunk boundaries and reject
  incorrectly typed Anthropic stop reasons.
- Pin pnpm 10.34.9 for repository development and document Corepack setup for
  Node.js distributions that omit it.

## 1.2.1 - 2026-10-30

- Required AI review file, line, and hunk header to agree within one real new-file
  range. Deletion-only anchors are not new-file lines; unverifiable locations are
  omitted with an explanation, including header-only claims.
- Rejected invalid structured/fenced reviews, empty output, and explicitly unknown
  classifications instead of silently treating them as informational summaries.
  Missing classifications keep defaults; ordinary prose and empty findings remain supported.
- Focused review prompts on concrete introduced defects and marked diff content
  as untrusted evidence. This is guidance, not a semantic correctness guarantee.
- Added targeted regressions and real staged two-hunk/index-preservation evidence.
  Public commands, JSON keys/schema version, dependencies, and safety gates are unchanged.

## 1.2.0 - 2026-10-25

- Added `zw ai ask --output <path>` for clean reusable UTF-8 answers. Local and
  network writes preview the input, provider, and physical output destination;
  copyable confirmation binds all three. JSON adds optional `outputPath` and
  `wroteFile` fields only when saving was requested.
- Preflight output conflicts, parent existence, and permissions before generation.
  Save only completed answers via a private temporary sibling and exclusive final
  creation. Preserve concurrent targets, clean temporary files, and leave no final
  file after cancellation or incomplete provider output. No automatic model retry
  follows a generation/write failure; human answers retain streaming.
- Escaped terminal controls and directional overrides in human output/errors and
  streaming chunks. JSON and saved answer content preserve the original text.
  SIGINT handling also works when global flags precede AI commands.
- Rejected misplaced CSV quotes and invalid UTF-8 instead of silently changing
  cell content. Kept escaped quotes, multiline fields, and supported whitespace.
  Sheet listing verifies non-workbook input exists; named sheet selection on a
  single-table format fails with guidance instead of being ignored.
- Rejected conflicting Git review scopes and row counts beyond safe integer range
  before reading Git/data. Existing command names and schema version 1 are retained.
- Recorded a nine-domain product assessment, prioritized real task completion,
  and refreshed usage, capability, JSON/error contracts, maintenance, and roadmap.
  No dependency or shell/plugin execution capability was added.

## 1.1.1 - 2026-10-25

- Resolved CLI file targets against the command's working directory and disclosed
  absolute paths. Document/data confirmations cannot be reused in another project
  with identical relative filenames. Library CLI callers' `cwd` is honored across
  documents, data, AI file input, workflows, teaching, and plugin sources.
- Bound configuration confirmations to both source and generated content, including
  comment-only edits. Complete-file replacement preserves permissions, refuses
  linked targets and stale input, uses exclusive creation for new configs, and
  preserves existing files on write failure. Plugin removal rechecks target content.
- Rejected explicit provider errors, truncation, unfinished generation, and
  unsupported continuation in JSON and streaming answers. Anthropic streams require
  a final text stop reason; no incomplete answer is retried. Ollama JSON usage is
  reported, and invalid/unsafe token counts are omitted.
- Blocked workflow writes for unsupported or malformed versions. Required object
  JSON roots and own-property variables; prototype names cannot supply values.
  Bounded workflow input before parsing and capped config/plugin/teaching files.
- Validated and sanitized installed plugin metadata, refused linked manifests,
  resolved local sources consistently, and made directory/removal errors actionable.
  Install plans bind id/source and disclose the generated confirmation timestamp.
- Closed web responses after inspection, success, failure, or reaching the byte
  cap. Cleanup cannot extend the request deadline or wait indefinitely. Rejected
  credentials embedded in URLs without exposing them in errors.
- Kept command names and JSON keys/schema version stable, with three registered
  read/size errors. No new dependency or workflow execution capability was added.

## 1.1.0 - 2026-10-21

- Added real streaming for OpenAI Responses, Anthropic, and Ollama human output;
  JSON stays one complete result. Ctrl+C / AbortSignal cancels headers, bodies,
  and retry waits with exit code 130. Incomplete or malformed streams fail without
  resending partial output. Added byte/event/text limits and local HTTP fixtures.
- Replaced the retired Anthropic Sonnet 3.5 default with `claude-sonnet-4-6`;
  explicit model/environment overrides still win. Missing models now get setup hints.
- Replaced Mammoth with focused, bounded DOCX ZIP/XML extraction, preserving
  headings, lists, tables, safe links, and strict/inherited heading styles.
  Removed eleven unused dependencies and the temporary production audit exception.
- Bounded document/table input and workbook inflation. Added corrupt/encrypted,
  OCR, nesting, and size guidance; serialized PDF runtime shims for concurrent calls.
  Local document summaries identify their extractive method and ignore metadata/code.
- Preserved unnamed extra table columns and nested JSON values; rejected malformed
  CSV/unsupported JSON shapes. Numeric results explain missing/non-numeric cells,
  reject non-finite values, and avoid average overflow.
- Hardened Git previews against external diff/textconv drivers and optional index
  writes; preserved Unicode, whitespace, and Unix newline paths. Added method/origin
  labels, project scopes for cross-package commits, visible AI context limits, and
  validated model commit titles. Echo diagnostics retain useful local suggestions.
- Closed content-change races after fingerprint verification for document/data
  writes and AI file requests; changed execution payloads now fail before side
  effects. Binary/invalid UTF-8 AI inputs get conversion guidance. Hardened
  malformed HTML/Markdown extraction against repeated delimiter scanning.
- Compacted human plans while preserving every target, confirmation instruction,
  fingerprint, and JSON field. Added tested report/table/Git recipes with separate
  write/network approvals and rejection of edited intermediate content.
- Kept command names, schema version 1, protected publishing, and six-platform CI
  gates. New JSON fields are additive; no shell workflow execution was enabled.

## 1.0.6 - 2026-10-21

- Made `zw help <domain> [action]` resolve command-specific help and added `-h`
  and `-V` aliases while preserving literal input after `--`.
- Rejected assigned boolean flags such as `--yes=false` before they can authorize
  writes or requests; rejected excess positional arguments instead of ignoring
  targets. Existing command names and missing-input errors remain intact.
- Prevented initialization from shadowing any supported local config filename,
  including directories or dangling links, while allowing nested project setup.
- Honored optional global provider preferences outside projects and surfaced
  invalid project/global config instead of silently reverting to Echo.
- Kept pnpm diagnostics visible but optional for users of the published CLI,
  with additive `required: false` metadata in doctor JSON.
  Bounded diagnostic subprocesses to five seconds and disabled Corepack network
  access, download prompts, and project auto-pinning during diagnostics.
- Added copyable config/migration confirmation commands, preserved POSIX literal
  quoting, and protected option-like AI prompts, file targets, and option values in generated
  confirmation commands.
- Reworked README and Getting Started around useful local results, explicit AI
  selection, accurate domain boundaries, and installation recovery. Recorded
  maintenance priorities and regression acceptance criteria.
- Retained the existing scoped dependency exception and its 2026-11-19 expiry.

## 1.0.5 - 2026-10-20

- Prepared the next candidate after npm rejected the 1.0.4 upload with E404.
  All 11 public 1.0.4 versions remain unpublished; the failed tag is unchanged.
- Documented the exact npm Trusted Publisher fields and direct-publish permission
  required by the protected release workflow. Logged-in inspection confirmed all
  11 prior connections had expired; their approved replacements now use the same
  repository, workflow, environment, and direct-publish scope.
- Retained the reviewed CLI fixes, compiled-artifact release gates, and the
  previously approved dependency exception without expanding its scope or expiry.

## 1.0.4 - 2026-10-20

- Fixed the release job to build its own fresh checkout, pack all 11 public
  packages with resolved workspace dependencies, and verify their compiled
  entry points, declarations, executables, names, and versions before publishing.
- Published verified tarball paths through npm directly, replacing the pnpm
  publish invocation that failed with EUSAGE before uploading any 1.0.3 package.
- Added six artifact regression cases and an artifact verification gate to both
  the CI matrix and local release verification.
- Carried forward all CLI safety fixes and the explicitly approved, expiring
  dependency exception from the 1.0.3 candidate. The failed v1.0.3 tag is retained
  without modification; no 1.0.3 packages were published to npm.

## 1.0.3 - 2026-10-20

- Hardened Git sync against missing/different upstreams, rewritten origin history,
  obstructing untracked or ignored files, detached HEAD, and ref-name ambiguity.
  Confirmation fingerprints bind staged and working-copy contents, and local
  state is rechecked after fetch.
- Rejected AI provider redirects and bounded both response-header and JSON-body
  reads; malformed provider payloads now use stable errors.
- Preserved YAML scalar boundaries, comments, multiline/empty values, and unknown
  config keys; rejected non-object JSON config and handled recursive aliases.
- Preserved JSON dataset values when headers are normalized and treated absent
  prototype-named fields as missing data.
- Updated the compatible XML parser patch to 0.8.15, clearing all eight high-severity
  dependency advisories in the reviewed lockfile.
- Added 41 regression cases and refreshed command specs, contracts, and documentation.
- Added a production audit policy with seven gate tests and one maintainer-approved,
  path/version-specific sprintf-js exception expiring on 2026-11-19. CI and the
  release workflow retain full audit coverage and reject all other findings.
- Pinned the reviewed Mammoth library version and made packed CLI version
  verification derive from the release manifest.

- Made `zw ai ask` honor `ai.provider` from the resolved project config when
  `--provider` is absent, matching `zw dev --ai` and `zw doctor`; previously it
  silently fell back to the local echo provider. The preview confirm command
  now pins the resolved provider id explicitly.
- Restored CI installs by recording the `xlsx` CDN tarball's integrity hash in
  the lockfile; pnpm now refuses URL-tarball entries without one.
- Stopped classifying files that merely end in `package.json` (for example
  `my-package.json`) as dependency changes in `zw dev commit` type inference
  and `zw dev review` findings; only real package manifests and the root
  lockfile count now, matching the file-category and scope logic.
- Routed `zw init` flag handling through the shared argument parser, so
  `--dry-run=1` can no longer be ignored (writing despite a requested preview)
  and `--yes` after the `--` separator can no longer confirm a write.
- Titled `zw config show` human output `ZaoWu Config Show`, matching its help
  text and command contract.
- Added macOS to the CI matrix alongside Ubuntu and Windows.
- Supported the standard `--` end-of-options separator so targets beginning
  with dashes stay expressible, and hardened option parsing edge cases.
- Derived command-contract sensitivity from each domain package's own command
  declaration instead of a second hand-maintained boolean table, and added a
  contract test keeping every command's help text in exact sync with its
  supported option list.
- Refused `zw data clean` on JSON input instead of silently converting it to
  CSV output.
- Decoded numeric HTML entities (`&#233;`, `&#x2014;`) during document text
  extraction, and reported a missing mammoth markdown capability as an
  actionable error instead of "file was not readable".
- Kept dotted names and decimals (`Node.js`, `3.14`) whole when splitting
  teaching material into sentences.
- Honored the response `Content-Type` charset when decoding streamed web
  bodies, with UTF-8 fallback for unknown labels.
- Added direct tests for the Windows command sanitizer and CLI version
  resolution.
- Capped AI provider retry waits at 30 seconds so a server-controlled
  `Retry-After` header can no longer stall the CLI indefinitely.
- Fixed dormant shell-safety rules for standalone `base64 -d`/`--decode` and
  `del -s`/`rd -recurse` flags that a word-boundary regex could never match.
- Classified test-only staged changes as `test` commits; the previous check
  order made that branch unreachable for tests under `src/`.
- Stopped classifying leading-zero identifiers (ZIP codes, SKUs) and hex text
  as numbers in data schema inference and numeric analysis.
- Flushed the streaming text decoder when a web response hits the download
  cap, so a trailing multibyte character is no longer dropped.
- Reported empty XLSX sheets with zero removed rows instead of a negative
  count, and read BOM-prefixed plugin manifests consistently in `plugin list`.
- Verified the capability matrix's safety columns (reads, writes, Git, shell,
  network, secrets, safety mode) against each domain's capability ledger and
  the sensitive-command contracts, instead of only checking command names.
- Corrected capability disclosures the new check surfaced: `zw teach` commands
  read optional topic files, and the dev domain ledger now declares fixed Git
  subprocess execution and repository reads.
- Type-checked and linted test files (previously excluded from both gates) and
  made lint warnings fail the build.
- Added CI steps for source-structure limits, test type-checking, and
  production dependency audits, plus weekly Dependabot updates.
- Wired test coverage collection with floor thresholds so the existing
  coverage configuration actually runs.
- Added a `ZAOWU_DEBUG` escape hatch that surfaces the underlying stack trace
  for unexpected internal errors in human output while keeping JSON error
  output contract-stable.
- Derived the doctor command-surface count from the shared root-surface list
  instead of a hand-synced constant.
- Gave `zw dev commit --ai` and `zw dev review --ai` a real preview-and-confirm
  flow for network providers: the preview shows the operation plan with the
  exact prompt content bound into the fingerprint, and a confirmed run whose
  staged diff changed after preview is rejected before any network request.
- Moved AI commit/review prompt building and response parsing from the CLI
  layer into `@zaowu-labs/dev`, restoring the CLI-composition boundary.
- Unified operation-plan formatting so `zw init` previews use the same
  multi-line plan layout as every other sensitive command.
- Stabilized the JSON help contract: `domain` is now always a string, with
  domain commands exposed under a separate `commands` key.
- Reported unknown commands and actions before option validation, so
  `zw ai bogus --file x` says `UNKNOWN_DOMAIN_ACTION` instead of blaming the
  option.
- Declared every CLI option once in a shared option registry that both the
  parser and per-command validation derive from, with a contract test.
- Quoted generated confirmation commands consistently in `zw plugin remove`
  and `zw dev sync`.
- Consolidated duplicated file-system and Git helpers into `@zaowu-labs/core`
  (`assertSafeOutputPath`, `writeTextFileExclusive`, `readTextFileOrThrow`,
  `isPathEscapingDirectory`) and a shared dev `runGit`.
- Bound `zw ai ask` operation-plan fingerprints to the exact prompt and `--file`
  content sent to the provider, so a prompt or file changed between preview and
  confirmation now invalidates the plan instead of silently sending different
  content over the network.
- Fixed CSV parsing to keep quoted fields that contain newlines as a single
  record instead of tearing them across lines.
- Fixed `zw data analyze` to compute column min/max without spreading large
  numeric columns into argument lists (previously threw a call-stack RangeError
  on very large files).
- Stopped `zw config set` and `zw config migrate` from silently dropping
  unrecognized keys during a full rewrite; they now refuse with an actionable
  error, while surgical YAML edits continue to preserve surrounding keys.
- Fixed `zw teach plan` to keep every heading as a section when the first line of
  the input is plain text instead of a heading.
- Added a protected, manual Trusted Publishing workflow with tag/version validation and provenance.
- Reworked public onboarding around the published npm CLI instead of repository-only commands.
- Added explicit security reporting, support, privacy, and open-core commercialization boundaries.
- Added documentation and support links to root CLI help.

## 1.0.2 - 2026-07-17

- Republished the npm package family with workspace dependencies converted to installable `1.0.2` versions.
- Preserved the `zw` executable mapping in the published CLI package.

## 1.0.1 - 2026-07-17

- Published the first public npm release of the ZaoWu package family.
- Added versioned JSON contracts for `zw ai ask`, `zw ai providers`,
  `zw dev commit`, and `zw dev status`.
- Hardened document/data/AI/automation boundary coverage and release-readiness
  checks.
- Upgraded SheetJS from the vulnerable npm `xlsx@0.18.5` build to the official
  `0.20.3` distribution and cleared production dependency audit findings.
- Hardened web request failures and bounded fetch response reporting.
- Added default timeouts for confirmed web requests and response body reads.
- Stopped native streaming web responses at a bounded download limit and exposed
  whether the observed body length is exact.
- Restored the foundation safety boundary that keeps all automation shell steps blocked.
- Classified Ollama as an HTTP-backed provider that requires preview and confirmation.
- Restored the non-streaming OpenAI Responses API adapter and disclosed resolved AI endpoints.
- Stabilized `zw ai ask --json` endpoint and provider usage fields for preview
  and confirmed responses.
- Hardened YAML config serialization and bound config confirmation fingerprints to values.
- Expanded `zw dev sync` operation plans to disclose fetch, hard reset, and origin access.
- Added a second `--discard-local` acknowledgement when `zw dev sync --yes`
  would discard tracked changes or local commits ahead of the remote branch.
- Added structured, confirmation-gated automation `writeFile` steps confined to
  the real workflow directory, with overwrite and linked-directory escape
  protection.
- Added line ranges and line-specific findings to developer review output.
- Added semantic data schema inference for calendar dates, percentages, and
  common currency values without changing source values.
- Preserved HTML heading and lightweight table structure during document text
  extraction.
- Added Ollama and Anthropic response fixtures and stricter Anthropic output
  validation.
- Removed the public mock plugin-command execution API; plugin support remains
  limited to local manifest validation and lifecycle management.
- Added a practical release checklist and automated release-document checks.
- Disabled automatic web redirects so confirmed requests stay on the disclosed target.
- Fixed numeric analysis so partially numeric text is not treated as a number.
- Bound generated file content into CLI operation-plan fingerprints for init,
  config, document conversion, and data cleaning previews.
- Tightened AI provider response parsing so empty successful outputs are treated
  as invalid provider responses.
- Rejected missing option values such as `--output --json` with a structured
  `OPTION_VALUE_REQUIRED` error instead of silently ignoring the option.
- Rejected invalid constrained option values such as unsupported `--format`,
  non-numeric `--rows`, or out-of-range `--count` with structured
  `OPTION_VALUE_INVALID` errors.
- Rejected unsupported or misspelled command options with a structured
  `OPTION_UNSUPPORTED` error instead of silently ignoring them.
- Bound plugin install/remove operation plans to local target state, and bound
  `zw dev sync` confirmations to the current HEAD and Git status digest.
- Rejected linked plugin directories so install, list, and remove operations
  cannot escape the project `.zaowu/plugins` boundary.
- Added structured automation execution receipts while preserving the existing
  human-readable executed/skipped output.
- Documented `--plan-fingerprint` in `zw init --help` and `--count` in
  `zw teach quiz --help`.
