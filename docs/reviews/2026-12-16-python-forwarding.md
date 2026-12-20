# Reviewing Python wrappers after an API change

## Reproduction

Make `unit` mandatory in `def report(path, *rows, unit=None)`. A positional expansion alone cannot supply it. The same helper can be imported directly in the wrapper or in its module.

| Call                             | Expected result                                       |
| -------------------------------- | ----------------------------------------------------- |
| `report(path, *rows)`            | Report the missing keyword and exit 1 in strict mode. |
| `report(path, *rows, unit="ms")` | Count a checked call.                                 |
| `report(path, *rows, **options)` | Ask the maintainer to check the runtime keys.         |

The [workflow](../../scripts/evaluation/forwarding.mjs) runs these calls against Git snapshots. The original build passed 31 of the expanded 34 workflow checks. It skipped every call above and returned success on both breaking changes. The current build passed 34 of 34. The repaired wrapper still reports the ambiguous call.

## Independent checks

- [Forwarding check](../../scripts/evaluation/forwarding_check.py) used 15 inert functions in CPython 3.12.16. All 1,440 generated call sites matched the expected category. The interpreter rejected all sampled expansions at 844 sites and accepted all at 115. The remaining 481 had both outcomes. The cases include positional-only slots, optional values, keyword-only requirements, nested spreads and duplicate bindings. The script calls only its own functions. The separate files reviewed by ZaoWu would raise an exception on import.
- [Standard library probe](../../scripts/evaluation/stdlib_callers.py) used the same 123 CPython files in both runs. Checked calls rose from 1,076 to 1,091. Skips fell from 19 to 8. Both runs found the 40 planted failures and accepted the 40 controls. The other calls lack individual labels. Changes in lexical resolution affect which calls are recognized.
- [Decision checks](../../scripts/evaluation/decision_check.py) retained the 198 fixed and generator cases. Eight of the original 30 skips violate a required positional-only or keyword-only parameter for every expansion. The remaining 22 stay unresolved.
- A separate temporary Git repository had a deleted function and two missing keywords at direct and nested call sites. The same three diagnostics, one accepted call and one ambiguous call appeared for working tree, staged and committed comparisons on Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1.

## Repeat locally

```sh
corepack pnpm build
corepack pnpm eval:workflows
python3 -B scripts/evaluation/forwarding_check.py
python3 -B scripts/evaluation/decision_check.py --stress
python3 -B scripts/evaluation/stdlib_callers.py
```

Use CPython 3.12 with standard library sources to reproduce the library population. The independent forwarding check uses only built-in Python modules, Git and the built CLI. Its finite sample covers lengths through four extra positions and all subsets of the three tested parameter names plus an unknown key.

The [scope and argument specification](../experience/ZW_PYTHON_ARGUMENTS.md) defines the limits. A binding decision assumes successful evaluation of the arguments. It cannot establish that an expanded value is iterable, that dispatch will select a particular method or that a decorated function keeps its declared signature. This evaluation uses local software and generated samples only.
