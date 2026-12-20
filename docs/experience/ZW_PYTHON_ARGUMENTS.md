# Review Python argument shapes

## User task

After changing `def take(*args, **kwargs)` to `def take(value)` a maintainer wants to locate broken callers and see which sites need manual tests.

```sh
zw dev review --worktree --impact --strict
zw dev review --staged --impact --json
```

## Expected behavior

- Inspect direct local functions through the existing binding and scope checks. Infer a positional count for literal list or tuple spreads and keyword names for literal dictionaries with simple unescaped string keys. Preserve the minimum positional count and guaranteed keys across unknown expansions. Never load project modules or evaluate a value, string escape or generator.
- In one dictionary, later entries replace earlier keys. Separate expansions into the same call retain duplicate keyword bindings. Count an unparenthesized generator expression as one argument even when its loop unpacks several names.
- Subtract pre-existing errors, including when a caller is moved or expressed with equivalent arguments. Preserve locations, multiplicity, issue caps and strict counts. Keep indeterminate expansions and shadowed names out of the issue count.
- Explain up to ten skipped sites under `impact.python.skippedExamples`, using path, line, column and reason only. Keep `skippedCalls` as the total. Avoid source literals, keyword names and snippets in both outputs. Unresolved dynamic code still needs project tests.

## Calls with runtime arguments

A maintainer adds a required keyword-only unit to `def report(path, *rows, unit)`. In `report(path, *rows)` no length of rows can supply that keyword. Report a missing argument. The repair `report(path, *rows, unit="ms")` binds at any length. In `report(path, *rows, **options)` the result depends on options. List this location as skipped.

- Reason only about binding after successful expansion. Unknown positional spreads can supply zero or more values. Unknown mappings can supply any string keys. Keep guaranteed arguments from nested literals. Skip a call when some expansions can bind and others can fail, including possible duplicate keys.
- Count a proven outcome once in `checkedCalls` and in its optional subset `dynamicCallsChecked`. Mark a related diagnostic with `dynamicArguments: true`. A removed export fails regardless of argument count. Keep skipped sites separate. Include these calls in strict decisions and subtract old errors by shape.
- Do not infer runtime values, assume that an expression evaluates, or execute reviewed code. The report contains locations and causes only.

## Local imports

Follow unconditional named and module imports made directly inside a function, including aliases, relative imports and references from nested functions. Match calls against the nearest lexical binding. Function defaults evaluate in the enclosing scope. A class attribute alone does not create a method-local binding. Exclude ambiguous reassignments, earlier references, conditional imports and locally shadowed names from binding decisions. Distinguish the same alias bound to different sources when subtracting an old failure.

## Standalone scripts

A script such as `python tools/check.py` can import a helper from the same directory. For a nested script with a top-level `if __name__ == "__main__"` guard outside a regular package, check a simple absolute import of a sibling file. Preserve ordinary root, `src/` and explicit relative lookups. If the repository offers competing modules for that name, report an unresolved call for manual inspection. Never run the script, follow a path outside the snapshot or infer a dynamic search path.

## Verification

Compare agreement for every call over generated lengths and mapping subsets, including mixed outcomes. Compare local generated cases with Python's signature binding for direct and expanded arguments. Check aliases, nested collections, repeated names, comments, generators, shadowing, dynamic controls, unavailable targets and repairs. Test both JSON and human output including an installed CLI.
