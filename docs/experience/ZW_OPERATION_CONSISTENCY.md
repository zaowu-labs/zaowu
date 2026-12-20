# Consistent previews, complete files and recovery

A user can inspect a plan, confirm it, and tell what happened after an interruption.

- Bind configuration edits to the selected absolute file, physical directory, original state
  and intended bytes. A nearer file, even a byte-identical one, invalidates confirmation.
- Derive Git evidence and model input from the same patch. Reject inconsistent metadata
  and empty requests before sending. Bind the normalized model and endpoint for one invocation.
- Use versioned semantic fingerprints. Execution order and policy affect approval.
  Rewording help does not. Preview again after the algorithm upgrade.
- Create complete outputs without clobbering other writers. If publication is unsupported,
  report an error. Preserve the separate permission-preserving replacement path for config.
- On workflow failure, show completed, failed, blocked and unattempted steps with actionable
  recovery. A user can preview the remaining work separately. Never infer success from the
  existence of a file, retry automatically, delete earlier results or execute shell steps.
- Basic help, version and diagnostics must survive unavailable document readers.
  Tabular samples preserve source columns and validate the entire input within existing limits.

Acceptance covers controlled second lookups, interrupted writes, destination collisions,
provider changes, mixed Git reads, ordered and translated plans, malformed trailing rows,
independent CLI startup and the repository verification suite.

## Inspecting a saved approval

Allow a client compiled with the previous plan format to call the verifier. Require a current plan when checking an approval. A stale plan, invalid shape or explicitly empty approval must raise `OPERATION_PLAN_MISMATCH` with instructions to preview again. Only omission means there is no separate expected value. Preserve the existing preview-only path. Keep the current format mandatory for newly generated plans and for execution.
