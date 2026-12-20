# Product Experience Spec: `zw dev review`

## Summary

`zw dev review` reviews staged or working-tree Git changes without modifying Git
state.

## Target User

Developers and technical creators who want a fast local sanity check before
running the full validation suite or opening a pull request.

## Core Job

Turn a Git diff into a concise review preview with change size, changed domains,
diff hunks, risk signals, and recommended checks.

## Golden Path

```bash
zw dev review --staged
```

Expected output:

```text
ZaoWu Dev Review

Source: staged
Files: 1
Changes: +3/-1

Findings:
- info/low/summary: Change size - 1 file(s), +3/-1.

Diff hunks:
- packages/dev/src/index.ts @@ -10,0 +11 @@: +1/-0
```

## Command Design

```bash
zw dev review [--staged|--worktree] [options]
```

Options:

| Option       | Meaning                              |
| ------------ | ------------------------------------ |
| `--staged`   | Review only staged changes           |
| `--worktree` | Review only unstaged working changes |
| `--json`     | Output machine-readable JSON         |

## Input Rules

- Default mode first reads staged changes.
- If no staged changes exist, default mode falls back to working-tree changes.
- `--staged` disables fallback.
- `--worktree` reads unstaged working-tree diff and untracked file names.
- Untracked files are listed by name only until staged.

## Output Rules

JSON output includes stable top-level keys:

```json
{
  "schemaVersion": 1,
  "status": "ok",
  "source": "staged",
  "summary": {},
  "diffHunks": [],
  "findings": [],
  "recommendedChecks": []
}
```

`diffHunks` reports file path, hunk header, new-file start/end lines, added line
count, and removed line count. It does not include raw diff text by default.
Each finding includes the legacy `severity` plus `priority` and `category`; a
line-specific finding also includes `line` so human output can render
`file:line` and JSON output can locate the addition precisely.

## Imported operations

Recognize visible named, default and namespace Node imports, simple destructuring, and literal `require` or awaited imports. Only treat an ambiguous method such as `exec`, `fork` or `rename` as a Node operation when its receiver or binding provides that evidence. A regular expression's `exec` remains unrelated.

For `--impact` and `--public-api`, use the already selected TypeScript snapshot to identify imported operations even when the declaration is outside the local patch. Respect lexical shadowing and the selected Git revision. Never run source code or include operands. Keep patch-only reviews and commit previews limited to the diff.

## Repeated findings and review order

When a single condition changes in several places, group changes by rule on the new source line. Show all corresponding rule titles at its first location. Keep each warning and its count in the detailed findings. See [calibration checks](ZW_CALIBRATION.md) for pairing and limits.

Keep one local finding per matching rule per hunk for process launches, file writes, network requests, focused tests, credential-like values and destructive Git commands. Preserve the first `line`. If more lines match, include `lineEvidence` with the number of distinct matching lines, the first 49 and last line at most, and the omitted count. Count multiple calls on the same line once. Separate hunks stay separate. Never include operands or removed text. Use the same evidence for commit previews. This grouping cannot reduce strict warning counts.

In a large review, show how many warnings concern size, how many identify lines and how many apply to the change as a whole. Surface application code before test and verification examples within a priority. Stop repeated guidance from displacing unrelated files. Preserve high-priority finding locations. For public contracts, group repeated guidance while retaining each entry, public name and location. Show total findings and distinct names separately.

## Safety Rules

- Reads Git status and diff only.
- Does not stage, commit, checkout, reset, push, or write files.
- Sensitive additions are warnings, not automatic blockers.

## Review Heuristics

The first foundation version flags:

- missing tests when source files changed without test files. With `--impact`, exclude verified changes to standalone ordinary comments and blank lines between JS/TS statements from both sides of this check. A comment in a test cannot cover a code change. Untracked test names count only when their content has been explicitly included. Keep directives, literals, unknown syntax and missing snapshots conservative. This exception does not apply to any other review rule.
- package-level source changes without matching package tests. Require a new or edited code line in a test in the same package. Deleting a test, commenting out assertions, changing only whitespace, a path-only rename and adding data under a test folder cannot supply that evidence. Recognize Python `test_*.py` modules. Retain the warning if a test name has no corresponding patch. Apply the same check to a commit preview, a branch comparison and a local review. A changed test does not establish execution or coverage.
- dependency metadata changes
- package manifest and lockfile consistency risks
- large diff hunks
- newly added shell execution
- newly added file mutation
- newly added network access
- secret-like literals such as provider keys or tokens
- destructive Git commands such as hard reset, clean, checkout overwrite, or
  force push
- focused test markers such as `it.only`. In JS/TS test files, also flag added static calls such as `it.skip(...)`, `test.todo(...)` and `xdescribe(...)`. Include the line numbers and omit test names and values. Runtime conditions, framework aliases and enabled coverage still require a test run.

A complete JS or TS membership check against a quoted Git command is evidence of a comparison. Show it as a low-priority note, including in verification scripts outside test folders. A command assignment, interpolation, mixed expression or subprocess call remains a warning. Prefer the warning when a hunk contains both. Recognize direct argument arrays split over adjacent added lines without joining unrelated patch ranges.

Shell, file mutation, and network scanning applies only to call-like additions
in source, script, workflow, and behavior-bearing configuration files.
Documentation text and schema URLs can describe those risks without producing
false positives.

These heuristics are intentionally local and deterministic. AI review can build
on this later, but should not replace this transparent baseline.

## Acceptance Criteria

- Human output is concise and readable.
- JSON output remains valid and stable.
- No Git state is modified.
- New review signals include tests.
- Command docs and catalog stay aligned.

## Reliability and method disclosure

Local results include `method: "heuristic"`. Confirmed model results use
`method: "ai-assisted"`, with `origin: "ai"` on appended findings. Echo diagnostics
retain local results and use `method: "echo"`. AI plans disclose the exact diff
character count and any truncation at the 100,000-character limit. Review
prompts end at a complete diff line when truncated. Model findings are
suggestions; names of untracked files do not imply their contents were reviewed.
Status, commit previews and reviews use repository-root paths from any
subdirectory. They include untracked paths when applicable even when Git is
configured to hide them in interactive status output. Patch content preserves
trailing whitespace.
NUL-framed path lists/status preserve special filenames. Patches use fixed path
prefixes and disable external drivers, text conversion, and color. Optional
index locking is disabled. Real repository
fixtures verify unchanged index bytes, HEAD, worktree content, and Git status.

## Review evidence integrity (1.2.1)

Structured model reviews must be arrays with nonempty title/detail and supported
classification values when provided. Omitted classifications retain defaults;
invalid JSON-shaped/fenced output fails rather than masquerading as prose.
Ordinary nonempty prose remains a labeled informational summary, and [] is a
valid no-findings result. A file/line/header location must agree within the same
hunk in the patch sent to the provider. Line numbers require a complete new-file
line in that patch, including displayed context lines. File-only locations can
use visible file metadata, including renames, mode changes, and binary changes.
Zero-length new-file ranges can identify a hunk but supply no new-file lines.
Unverifiable locations are omitted with a visible explanation. Prompts request
concrete introduced defects and treat diff content as untrusted evidence.
No guarantee of model review quality or correctness follows from location checks.

## Checks for the selected change

Recommend a whitespace check for the selected tracked diff and describe which
project tests or validation to run based on the changed files. An untracked-only
review must explain how to include those files. Suggestions must also work in
repositories with no JavaScript manifest. A changed Node manifest alone does
not identify its package manager.

## Local behavior checks

For a tracked JS or TS replacement, compare unambiguous expressions within one contiguous edit. Include the new line number, a stable rule ID, the operator change where applicable and an input or timing scenario to test. For example, changing `amount >= 100` to `amount > 100` should prompt testing exactly 100. Preserve review scope and the model preview. Keep raw operands and removed lines out of local findings and structured hunk metadata.

Skip ambiguous pairings across unchanged context. Quoted examples and comments should not trigger call checks. The local checks cannot establish intent, resolve types or follow calls across files.
