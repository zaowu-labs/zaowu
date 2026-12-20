# @zaowu-labs/core

Core shared package for ZaoWu.

This package contains stable cross-domain primitives: user-facing errors, error
codes, domain definitions, capability ledgers, operation plans, and small text
helpers.

In an ES module, import `createOperationPlan` from `@zaowu-labs/core` to
construct a plan with a stable fingerprint. For terminal commands such as
`zw doctor`, install the [ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli).

Operation-plan helpers also include generated-content fingerprints. Commands
that preview file writes can use `content-sha256` and `content-length` subjects
so `--plan-fingerprint` confirmation is bound to the content as well as the
target path.

`prepareExclusiveOutputPath` resolves the parent of a new file and checks
that the destination is writable and unoccupied. Callers can include the
returned physical path in a preview and pass it to an exclusive write.

`decodeTextBytes` strictly decodes UTF-8 or BOM-marked UTF-16 in either byte
order and rejects embedded NULs. The caller supplies the domain error and can
use `preserveBom` to keep the leading encoding mark.

Boundary:

- Domain packages may depend on core.
- Core must not depend on feature packages or the CLI.
- Shared helpers should stay generic and product-level.

`createInputEncoder(maxBytes, invalid, tooLarge)` adapts string and byte chunks for a single bounded stream. Provide two factories for domain errors. Pass each chunk to `read` and call `finish()` at end of input to reject an unmatched surrogate. The reader owns decoding and cancellation. Byte chunks are returned by reference so consume them before requesting the next chunk.

When confirmation is requested, `assertOperationPlanFingerprint` checks the current plan format and recomputes the fingerprint from the operations. A matching pair of saved values from an old release still needs a fresh preview. On `OPERATION_PLAN_MISMATCH`, rebuild the plan from the original inputs and review it again.

The verifier accepts a `SavedOperationPlan` from either supported declaration format, so an older client can pass a stored preview and its original error constructor. Confirmation requires a valid current `OperationPlan`. The verifier rejects legacy and malformed plans even if the separate approval is omitted. When supplied, the approval must contain exactly 64 hexadecimal characters after trimming. An empty string is invalid.

## Read a bounded Office part

`readOfficePart(stream, options)` consumes one decompressed byte stream.
Supply a mutable `budget` with `remaining` bytes and a `tooLarge()` error factory,
and `invalid` error options for decoding failures. Share the budget across
parts to apply an archive limit. Mode `text` returns the decoded text,
`transcode` returns a replacement body only for byte-order-marked UTF-16
and `binary` counts bytes without decoding. The latter two return `undefined`
when no replacement is needed. The caller handles ZIP structure and XML parsing.
