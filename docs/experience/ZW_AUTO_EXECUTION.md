# Product Experience Spec: `zw auto` Execution Foundation

## Summary

`zw auto` can validate, plan, preview, and run message steps plus one narrow
structured file-write action. Shell and network execution remain blocked until
the broader execution model below is implemented and verified.

## Reading results and upgrading saved plans

A successful run or preview returns only `executed`, `skipped` and `blocked` step receipts. A failed execution can also report `failed` and `not-run` in the error so a caller can identify completed writes before retrying. Reject saved plans using an earlier approval format before checking destinations or starting any step. Ask the caller to plan again from the original workflow.

## Current State

- `message` steps can run only after confirmation.
- `writeFile` steps can create a new file only after
  `permissions.fileWrites: prompt` and confirmation.
- `run` shell steps are parsed, planned, and blocked.
- Workflow `permissions` describe requested policy.
- Runtime `policy` describes what ZaoWu will allow in this version.
- Runtime `sandbox` reports the resolved workflow directory, shell and network
  access as blocked, and structured file writes as either blocked or confined
  to the workflow directory.
- Runtime plan steps include per-step `operationPlan` entries before any
  execution support is expanded.
- Confirmed file writes refuse absolute paths, parent-directory escapes,
  existing targets, and linked directories that resolve outside the real
  workflow directory.
- Workflow files and individual write contents are bounded, and write-content
  SHA-256 digests participate in confirmation fingerprints.
- Both workflow formats accept `vars` and `variables` and preserve line breaks
  in substituted text. To create an empty file, specify `content: ""`.
- Confirmed runs check all write destinations before creating the first file.
  A collision or missing output directory leaves earlier destinations untouched.
  When spellings may be equivalent, the run checks them in a temporary directory
  on the destination volume and removes it before writing workflow outputs.
  A later I/O failure can still leave files that were already created.

## Execution Principles

1. Plans before actions: every sensitive step must appear in `zw auto plan`.
2. No hidden authority: workflow permissions do not grant execution by
   themselves.
3. Stable working root: future execution should default to the resolved
   workflow directory and reject path escapes.
4. Explicit writes: file writes need planned paths, create-only behavior, and a
   real-path containment check at execution time.
5. Explicit network: future network steps need planned targets and confirmation.
6. Secret boundaries: workflows must reference secrets by name, not store secret
   values in files.
7. Recoverable failure: failed steps should report what ran, what did not run,
   and what can be retried.
8. Bounded output: executed steps must capture output with explicit byte and
   line limits so logs cannot flood the terminal or JSON output.

## Required Before Shell Execution

Do not enable shell commands until all of these exist:

- command spec update for shell execution
- workflow schema update for shell step policy
- execution sandbox implementation with path containment
- tests proving resolved working directories and declared write paths cannot
  escape the workflow directory unless a future explicit policy allows it
- per-step operation plan entries
- dry-run output that includes resolved commands without executing them
- confirmation behavior for shell steps
- tests for blocked, prompted, confirmed, failed, and unsupported shell steps
- Windows and Unix command invocation tests
- output capture limits for stdout and stderr
- docs and command catalog updates
- CI coverage for the execution path

## First Acceptable Shell Scope

The first shell execution version, if implemented later, should be narrow:

- command string only, no implicit shell interpolation helpers
- working directory fixed to the workflow directory
- inherited environment minimized and documented
- no file writes unless the plan declares them
- no network unless the plan declares targets
- timeout required
- output captured and bounded
- structured result for each executed step with status, started/skipped reason,
  exit code when applicable, bounded stdout, bounded stderr, and retry guidance

## Acceptance Criteria

- Default behavior remains preview-first.
- `zw auto plan --json` remains schema-versioned.
- `zw auto plan --json` includes per-step operation plans.
- `zw auto run` never executes a step that was absent from the plan.
- Confirmed `zw auto run --yes` may execute message and structured `writeFile`
  steps, but shell steps stay blocked until every requirement above is met.
- `writeFile` plans expose their resolved target and require
  `permissions.fileWrites: prompt`.
- Confirmed `writeFile` execution creates only a new file inside the real
  workflow directory and refuses overwrite or linked-directory escapes.
- Preview and execution use the same parsed plan, so a confirmed write cannot
  silently re-read different content.
- Human output explains blocked, ready, executed, and skipped steps.
- Expected failures use structured ZaoWu errors and no raw stack traces.

The run preview displays ordered, resolved steps and a copyable confirmation
command when any step can run. The fingerprint includes the ordered step plans,
including resolved message text and the association between output paths and
content digests. After upgrading, preview again to obtain the new fingerprint.

File-backed plans inspect ready write destinations before displaying them. A missing
parent, occupied target, or duplicate physical path produces a step error before
confirmation. Steps expose the resolved target, and execution checks the destination
again before creating a file. The filesystem probe for ambiguous case or Unicode
names only runs during confirmed execution.

Workflow files accept UTF-8 and BOM-marked UTF-16. Malformed input returns
`WORKFLOW_PARSE_FAILED` before any decoded step is shown or run.

## Failure recovery

Execution stops on a failed write. A successful file is complete at its final
name and no existing output is replaced. A filesystem that cannot publish by
hard link must reject the operation. An execution failure includes step results
in the human error or `error.receipts` in JSON. Preserve completed outputs, fix
the cause, and preview a workflow containing only the remaining steps in the
same directory. Never assume that an existing file represents successful work.
Changing the ordered steps requires a new confirmation fingerprint.
