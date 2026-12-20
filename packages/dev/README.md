# @zaowu-labs/dev

Developer workflow package for ZaoWu.

This package reads Git state for status, commit-message preview, and local diff
review. It also owns the preview-first `dev sync` operation that fetches origin
and hard-resets the current branch only after explicit confirmation.

Install the [ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli) and run `zw dev status` in a Git working tree.
Status and review report paths relative to the repository root even when run
from a subdirectory. Use `zw dev review --staged` for the staged patch.

Safety:

- Status, commit preview, and review do not modify Git state.
- Sync is destructive, previews by default, and requires explicit confirmation.
- Sync also requires `--discard-local` when tracked changes, commits unique to
  the local branch, or obstructing untracked/ignored paths would be discarded.
  Unrelated untracked files are preserved. Risk is checked against the actual
  origin branch, regardless of upstream configuration, and rechecked after fetch.
- Sync fingerprints bind tracked working-copy and staged content as well as
  the worktree, origin, branch, HEAD, cached remote target, and obstructing paths.
  On a case-insensitive volume a differently capitalized filename can obstruct
  a reset. Local edits during fetch stop the reset and require a fresh preview.
- Sync operation plans disclose `git fetch origin +refs/heads/<branch>:refs/remotes/origin/<branch>`, the exact hard-reset target,
  and network access to the origin remote.
- Commit preview and review output are read-only and report risks as warnings.
- Commit preview returns both a copyable `message` and a structured `suggestion`
  with inferred type, scope, subject, title, and body lines.
- Commit and review findings include severity, priority, and category so CLI
  users and automation can triage risks consistently.
- Review hunks include new-file line ranges, and line-specific findings expose
  an optional line number.
- Machine-readable commit and review output includes a schema version.

## Trustworthy previews

Local review and commit results identify `method: "heuristic"`. Model assistance
uses `method: "ai-assisted"`, and appended model findings identify `origin: "ai"`.
Echo uses `method: "echo"` and retains local results: it is a diagnostic, not a
code reviewer or commit author. Model commit titles must be Conventional Commit
messages of at most 100 characters; malformed suggestions fail visibly.

Git paths use NUL framing for lists/status and decode quoted diff paths, so
Unicode, whitespace, and Unix newline filenames keep their identity. Diff reads
disable external diff drivers, text conversion, and color. Optional Git locks
are disabled; read-only commands leave the index and worktree unchanged.

Cross-package commits use a project scope instead of choosing the first package.
Local rules are risk signals, not a complete review. Untracked files remain
name-only until staged. AI previews disclose included/total diff characters.
The limit is 100,000 characters, and review truncation stops at a complete diff
line. Stage smaller changes for full context. Review and commit suggestions leave
Git state unchanged.

AI review locations must agree on file, new-file line, and hunk in the patch
sent to the provider. Deletion-only hunks carry no new-file line coordinates.
Invalid locations are omitted with a visible explanation. Coordinate validation
checks the cited evidence, while the model's interpretation remains a suggestion.
Structured reviews require supported classifications when supplied; invalid JSON
shapes/fences and empty output fail. Omitted classifications keep defaults; plain
prose remains an informational summary and [] is a valid no-findings result.

## Behavior changes

`zw dev review --worktree` compares JS/TS and Python expressions on both sides of a replacement.
For example, changing `>=` to `>` yields a `boundary` finding with the new line and a test for equality.
Numeric limits can appear on either side. For instance, changing `dt < 1.25e-3` to `dt < 0.0015` gives a `threshold` warning with a new-side line number. Rewriting `1.25e-3` as `0.00125` alone produces no warning. Review uses the stated decimal values, including signs and digit separators. Parenthesized literals are supported. In JavaScript and TypeScript, changing `n < 0x10n` to `n < 17n` warns, while `n < 16n` is equivalent. The threshold check skips changes between ordinary numbers and BigInts, arithmetic expressions and function arguments. Check machine rounding and any implicit unit conversions separately.

For `n >= 20 && n < 50` changing to `n > 25 && n <= 49`, `zw dev review --worktree --strict` returns exit 1. The first location shows both the boundary and threshold changes. Details count two operators and two limits without printing the values. JSON retains one warning per rule on that line. Swapping the same two simple bounds on one name alone is quiet. Calls and property reads can depend on order. Expressions with ambiguous pairings, changed variable names or unexplained token edits require manual inspection.

Local review asks Git for three lines of context to locate nearby comments, strings and docstrings. It reports each changed range separately. The surrounding lines count towards the patch budget. Delimiters outside the selected context can be missed.

The comparison is lexical and limited to unambiguous single-line pairs. Check surrounding
control flow, especially for multiline templates, block comments and code outside the patch.

## Check new calls in a patch

Run `zw dev review --staged --strict --json` and inspect `category`, `filePath` and `line` on the first finding per category in each changed range. For instance, `import { writeFile as save } from 'node:fs/promises'` followed by `await save(path, body)` reports the call line. Check which files it can replace. The execution category includes direct subprocess APIs. Inspect the executable and arguments to determine whether a shell is involved.

The JS/TS check recognizes direct, optional and simple literal member calls. It reads named Node file and subprocess imports and simple CommonJS destructuring in visible patch context. It skips straightforward method signatures and function definitions. A separate call in the same line still counts. The reader looks ahead at most eight lines and 128 tokens. Lines over 16,384 characters fall back to text matching. Indirect calls, complex shadowing, dynamic member names and imports outside the window need manual inspection. A warning indicates a possible action and does not establish that an execution path was taken.

## Check callers across files

```bash
zw dev review --staged --impact
zw dev review --worktree --impact --json
```

For staged work the baseline is HEAD and the result uses the index. For worktree changes the baseline is the index. The optional check uses TypeScript 5.9.3 (about 23 MiB unpacked), loaded on demand to resolve relative imports, re-exports, named local package exports and types against the compiler's own ES2022 declarations. It reads tracked package.json files as data and checks exact local entry points. Declarations in dist/ or build/ can map back to the same path under src/. Duplicate package names, wildcard exports and nonstandard build layouts can leave gaps. No reviewed module, package script or project plugin runs. Run the project's own type checker for inherited settings, generated sources, ambient declarations and external libraries.

Look for a caller location such as “caller.ts:2:3 TS2345 (arguments)”. Inspect the argument at that line, then check the listed upstream edits. Multiple changed dependencies can reach a file. These are candidates for investigation. New supported diagnostics are compared by call site, code, detail and occurrence count within each consumer. Field diagnostics use the expression as the detail. Spelling suggestions can appear or disappear when a different field changes, so the two forms of a missing property or excess field count as the same underlying issue during baseline matching. The result can include unrelated edits to the consumer itself.

For example, renaming `sample_id` can break both `row.sample_id` and `row['sample_id']`. Check TS7053 against the field list and key type. The same property category includes invalid tuple slots, indexed types and writes to read-only fields. Dynamic property names and types unavailable in the selected snapshot still need project tests.

The scan covers up to 2048 tracked regular JS, TS, Python, package.json and tsconfig.json files combined and 8 MiB per snapshot. It excludes untracked sources, symlinks and common dependency and output directories. Missing local imports in either snapshot restrict direct and transitive consumers to import checks. Each snapshot has an independent dependency graph. A previously resolved import that disappears is reported. Check the coverage counts before interpreting an empty result. Resolve index conflicts or omit the flag if a snapshot cannot be built. Run AI review separately.

### Python call compatibility

When a tracked `.py` file changes, the command loads the Lezer Python grammar locally and compares direct calls to named top-level functions. It checks positional-only and keyword-only arguments, defaults, duplicate assignments and extra arguments. For instance, changing `def f(x, scale=1)` to `def f(x, *, scale=1)` causes `f(2, 3)` to fail. Try `f(2, scale=3)`. Project code never runs.

Use `impact.python` for the separate file, call and issue counts. The check follows explicit local imports, aliases and named re-exports from the repository root and a conventional `src/` directory. For a direct script such as `python tools/check.py` with a top-level `if __name__ == "__main__"` guard, it also checks a simple import of a sibling file outside regular packages. When the project has competing modules with the same name, inspect the `unresolved` example and verify the launch path. It compares argument shapes without reporting values. It keeps up to 50 issues. The skipped count covers recognized targets where static binding was unavailable, including ambiguous dynamic argument expansions. It does not count every external, decorated or dynamic call. Use project tests for methods, runtime paths, wildcard imports and other dynamic behavior. Files with syntax recovery or exceeded parsing limits are marked incomplete. Limits include 524,288 UTF-16 units per file, depth 256 and 500,000 syntax nodes per snapshot.

### CI checks and coverage

```sh
zw dev review --staged --impact --strict --json
```

Local warnings, new supported caller errors and incomplete caller checks result in exit 1. The report remains on stdout. Look at `strictPassed` and `reviewChecks`. Run AI review separately. A failed command, such as a review with no changes, returns an error on stderr. A checkout of the latest commit alone has no staged changes.

The resolver uses direct `baseUrl` and `paths` entries in the nearest tracked tsconfig.json and explicit `rootDir` and `outDir` pairs. It ignores inherited settings, plugins and project references. A previous error at a different offset cannot cancel a new error in an unchanged consumer. In an edited consumer, the comparison uses the trimmed line and relative column. Moving an identical line may be ambiguous. A rewritten line can surface an existing error again.

The readable report groups repeated suggestions in large reviews. All high-priority locations remain visible. It shows up to 20 untracked paths and 20 hunks. JSON retains the full lists. The patch limit is 8 MiB and 250,000 lines including headers. Review smaller staged changes if the patch exceeds either limit.

### Inspect repeated operations

Run `zw dev review --staged --impact --json` when a file imports `rename` as `move` outside the patch. Check the first `line` and any `lineEvidence.lines` for further calls. Each rule counts once per hunk. If more than 50 lines match, inspect the intermediate lines in the patch too. Direct imports, simple constant destructuring and literal method names are supported. Wrappers, dynamic names and reassignment need manual review.

Use `await reviewWithImpact(runner, cwd, 'staged')` for the complete result, or pass `{ base: 'main' }` for committed changes. `reviewImpact` returns only caller and optional public API information. `reviewDevChanges` stays synchronous and reads only Git metadata and patch context.

## Committed changes

Use `zw dev review --base origin/main --impact --strict --json` from a clean checkout. This reads the local ref and HEAD, compares their unique merge base to HEAD and excludes index and worktree edits. The report records the resolved commits in `range`. A missing ref, ambiguous branch name or insufficient history requires a qualified ref or more local history. There is no automatic fetch. For an AI preview, use `zw dev review --base main --ai` separately. A changed commit invalidates the earlier approval fingerprint.

## Editing just the caller

Run `zw dev review --worktree --impact --strict` after editing a local import or a call in an existing tracked file. The impact checker also examines direct edits that the reverse dependency walk would miss. If a call newly passes the wrong type, the report can point to the edited file and the argument's line and column, with TS2345. A parser failure appears as a syntax issue and may limit checks on related files. Repair it and rerun the review. The checker excludes external package types and does not execute the project. Use the project type checker for full coverage.

### Review before staging a new module

Run `zw dev review --worktree --impact --include-untracked`. The default lists new paths only. The explicit option includes nonignored JS, TS and Python sources plus package.json and tsconfig.json on the current side only. Regular tracked and new inputs share the 2048-file and 8 MiB budget. Added untracked lines are limited to 250,000. The CLI never stages the files. AI, staged and committed scopes are incompatible.

Check `impact.untracked.included` and `listedOnly` for coverage. The untracked-file reminder remains a strict warning. If a source is linked, has multiple hard links, changes during its read, is binary or is invalid UTF-8, resolve it or omit the option. Finish active edits before checking. A working tree can change across multiple file reads.

## Standalone edits

`zw dev review --worktree --impact --strict` also checks edited JS/TS files without local imports for supported assignment, call, property and declaration diagnostics. A changed standalone file is counted once in `impact.standaloneChecks`, separately from `impact.consumers`. A direct issue names its own source. Existing diagnostics moved with the same trimmed line and column are subtracted. Changed diagnostic sites can be reported again. The local project omits third-party type packages and inherited configuration. Run the project's normal build as well.

## Check downstream package compatibility

```sh
zw dev review --staged --public-api --strict
zw dev review --worktree --public-api --include-untracked --json
zw dev review --base main --public-api
```

Use this when external consumers may rely on names or call signatures. The option includes `--impact`. An entry such as `@demo/timing` can lose the zero-argument call to `read` when a default is removed. Inspect the previous declaration and the new one, then restore a compatible overload or document the migration. The package API accepts `{ publicApi: true }` as the final options argument to `reviewImpact` or `reviewWorktreeWithUntracked`.

When argument counts survive, the analyzer checks the equivalent of `const use: typeof previous.read = current.read` with strict TypeScript rules. Look for `parameter-type`, `return-type` or `signature-type`. If the field path is `rows[].id`, check the `id` declaration for each row. The output omits argument values, type text and compiler messages. `checkedCallables` counts fully checked names. `unknown-types` can coexist with a confirmed break on an independently checked parameter or result.

An exported type can affect both writers and readers. `type-input` means old objects may be rejected. `type-output` means new objects may no longer fit the original type. An optional property that disappears can produce `lost-member` even if assignment succeeds. For generics, inspect `type-arity` for lost defaults and `type-constraint` for narrower arguments. `value-type` checks an exported value such as a defaults object. Count fully checked names with `checkedTypes` and `checkedValues`. A single name can have multiple findings.

For `--impact`, local callers use the standard declarations selected by each revision. A Node type guard can narrow an unknown value. A caller that reads a `Buffer` method from a replacement `Uint8Array` can produce a property diagnostic. Public comparisons use only the libraries available on both sides to isolate contract changes.

Look for `Type environments` in the human report or `impact.publicApi.entries[].typeEnvironment` in JSON. Each entry gets ES2022 plus shared Node 20 and DOM declarations. The nearest direct `tsconfig.json` selects Node with `types: ["node"]` and browser APIs with `lib: ["es2022", "dom"]`. An explicit empty `types` list suppresses automatic discovery of `@types/node` in package metadata. Standard library references in local declarations also apply to the importing entry. The Node model always uses the CLI’s own Node 20 declarations. Test version-specific behavior in your downstream build.

The baseline consists of named, nonprivate local packages. Exact manifest paths, including local re-exports, are compared using the same source mapping as caller checks. Only the first resolved source target is inspected. Check conditional runtime variants separately. If the old manifest has no public baseline, an entry is unresolved or a signature cannot be analyzed, strict review fails with a coverage gap. Inspect `impact.publicApi.examples` for the affected path. Run the package build and downstream tests for type compatibility, properties, method behavior, dynamic CommonJS and runtime effects. No project code is loaded.

Run `zw dev review --worktree --public-api --strict --json` to check public property reads, including nested optional properties in arrays and simple promise results. A single incompatibility can list several paths. Read `memberPath` first, then `additionalMemberPaths`. With `memberPathsTruncated: true` the review found more than five examples. The finding counts once. Check any remaining uses by compiling the old consumer against the new package.

Look under `Field declarations in shown findings` for the shared location behind a group of warnings. The five most frequent declarations appear first. Equal line and column numbers can still refer to different text in the two revisions. Open `Previously at` against the old snapshot. In JSON, match `memberDeclarations` by `path`. Follow `beforeType` or `afterType` to inspect a referenced type alias. When several branches use the same path at different locations, inspect the variants at the export.

A result changing from `{ id: number, note?: string }` to `{ id: string }` can break both an assignment and a property read. Review reports these separately. Check code reading `note` even after you update how `id` is handled.

## Check the tests behind a change

Run `zw dev review --staged --strict` after staging a change under `packages/<name>/src` and the corresponding test. If the only test edit removed an assertion, expect `Tests not detected` and `Package tests not detected`. A test in another package can clear the first warning. The second still names the package needing attention.

For JavaScript, TypeScript and Python, the check compares tokens within each edit. It ignores comments, line wrapping, and edits that only remove tokens. Other supported test sources use file names and line prefixes. A fixture or snapshot by itself supplies no check. An added `test.skip(...)`, `it.todo(...)` or `xdescribe(...)` in a JS/TS test can produce a separate `Disabled test marker added` warning with line numbers. Inspect the cited lines and run the affected tests. An edit alone cannot establish what ran or what an assertion covers.

## Read a large review

The human report starts with counts and up to five locations. Caller diagnostics, incomplete checks and line-specific warnings take precedence over lists of files. Within a priority the display favors application paths over test paths. Large reports group repeated guidance, keep all high-priority locations and show how many other locations were omitted. Use `zw dev review --worktree --impact --json` to inspect every finding. `--strict` always evaluates the complete counts.

## Check absent values and required returns

Run `zw dev review --worktree --impact --strict` after making a property optional. A caller such as `task.run()` may now receive a missing callback. Check whether absence should be handled explicitly or the contract should remain required. Newly unsupported access or invocation appears with its TypeScript diagnostic and position under `nullability`. The `return` category covers missing required returns in explicitly typed functions and getters. Existing diagnostics are subtracted. These checks use the local strict TypeScript model, even when a project uses looser compiler settings.

## Review expanded Python calls

Run `zw dev review --worktree --impact --strict` after changing the signature of a local function. For a function that now takes one value, `take(*(1, 2))` is a positional error. A generator such as `take(v for k, v in rows)` supplies one argument. Fixed lists, tuples and dictionaries with simple unescaped string keys support nested literal expansion. Values are never evaluated.

For `def report(path, *rows, unit)`, no expansion of `report(path, *rows)` can supply the required keyword. Pass `unit="ms"` explicitly when appropriate. `impact.python.dynamicCallsChecked` counts the subset of checked calls whose outcome is independent of the expansion. Related issues include `dynamicArguments: true`. Direct imports in a function and its enclosing functions are followed when the binding is unambiguous.

For `take(*values)` or a shadowed function name, check the reported locations manually. `impact.python.skippedExamples` holds up to ten sites with reasons. Skips alone do not fail strict mode. Call binding does not predict values, resolve arbitrary decorators or inspect method dispatch.

### Fields on tagged results

In `zw dev review --worktree --public-api --strict`, removing an optional property from a public result can trigger `lost-member` even when both types remain assignable. A reader may first narrow an array element by `row.kind` and then use `row.original`. Review can locate `rows[].original` after branches are reordered. Restore the field or update the affected consumers and migration instructions.

For untagged object unions, the checker also inspects shared optional fields. A reader using `row.note` can break when only one branch loses `note`. A field unique to one untagged branch requires a consumer test.

Branch matching looks for a shared required public field with unique literal string, number or boolean values. Tag values are omitted from the evidence. The check considers up to 32 object variants per side within the existing field budget. Ambiguous tags, inferred fields and more complex narrowing still require consumer tests.
