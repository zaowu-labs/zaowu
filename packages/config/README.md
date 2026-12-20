# @zaowu-labs/config

Configuration lifecycle package for ZaoWu.

This package resolves `zw.yml`, validates supported config keys, previews safe
config writes, and owns config migration behavior.

From Node.js, `findConfigFile()` searches the current directory and its parents.
For a project configuration report, run `zw config validate` with the
[ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli).

A project can declare a single field and inherit the remaining preferences from
global configuration. Single-key edits preserve omitted fields. The canonical
migration preview shows the effective values that will become explicit. A
null provider keeps the existing global-provider fallback. Set it to `echo`
to select the local provider explicitly.

`zw config validate --strict --json` lists misspelled keys and invalid declared
values with their source file. A warning report stays on stdout with exit 1.
Reads of a malformed managed setting identify the field to correct.

Safety:

- Config writes preview by default.
- Secret-like keys such as tokens, passwords, and API keys are rejected.
- YAML scalar edits preserve surrounding keys and comments, including flow
  mappings and multiline values. JSON config roots must be objects.
- Full rewrites refuse unknown keys, including keys named `constructor` or
  `__proto__`, rather than silently dropping user data.
- Future migrations should preserve a preview path before writing files.
- Config reads are limited to one MiB. Confirmations bind the original source
  (including comments) and generated output; changed input requires a new preview.
- Writes use a complete temporary sibling and final source check before replacing
  an existing regular file. Permissions are preserved; linked config targets are
  refused. New configs are created exclusively with private default permissions.
- Replacement protects against partial-file writes and detected concurrent edits;
  it is not a conditional filesystem transaction with unrelated external writers.
- Configuration discovery stops at a local config file or link. A read error
  there must be fixed before an edit can proceed. Reads validate UTF-8 and
  proposed writes must fit the same one MiB limit as subsequent reads.

Use `loadResolvedConfig(cwd)` for file-based configuration. When using
`mergeConfigs(global, project)`, pass the original `parseConfig` result so
omitted fields can inherit global settings. A fully materialized JSON copy
contains explicit defaults and no longer carries field-presence information.
Confirmed edits verify both the path and the original file state.
