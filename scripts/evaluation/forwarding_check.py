"""Check local review against CPython call binding. Never run the reviewed files."""
from collections import Counter
from importlib.machinery import PathFinder
from inspect import signature
from itertools import product
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from cli_runner import run, zw


def signatures():
    # Only these inert functions run. The CLI receives separate temporary text.
    def none(): pass
    def plain(a, b=1): pass
    def triple(a, b, c): pass
    def mixed(a, /, b, *, c): pass
    def required(a, /, *args, c, **kw): pass
    def default(a=1, /, *args, **kw): pass
    def both(a, b=1, *args, **kw): pass
    def variadic(*args): pass
    def options(**kw): pass
    def forwarding(*args, **kw): pass
    def named(*, b, c=1): pass
    def extra(*args, b, c=1): pass
    def named_extra(*, a, **kw): pass
    def separated(a, b=1, /, c=1, **kw): pass
    def rest(a, b, /, c=1, *args): pass
    return (none, plain, triple, mixed, required, default, both, variadic,
            options, forwarding, named, extra, named_extra, separated, rest)


def mappings(keys):
    return [{k: 1 for k, include in zip(keys, selection) if include}
            for selection in product((False, True), repeat=len(keys))]


def cases():
    # Four positions exceed the widest fixed signature. Include an unknown
    # key and all subsets of named slots, even those bound positionally.
    values = [tuple(range(n)) for n in range(5)]
    maps = mappings("abcz")
    for fn, n, fixed, mode in product(signatures(), range(4), mappings("abc"), ("*", "**", "both")):
        args = tuple(range(n))
        sequence = "*[" + "1," * n + "*rows]" if mode != "**" else "*" + repr(args)
        keywords = "**" + repr(fixed) + (", **options" if mode != "*" else "")
        outcomes = set()
        for more, options in product(values if mode != "**" else [()], maps if mode != "*" else [{}]):
            try:
                fn(*args, *more, **fixed, **options)
            except TypeError:
                outcomes.add(False)
            else:
                outcomes.add(True)
        expected = "skip" if len(outcomes) == 2 else "pass" if True in outcomes else "error"
        yield signature(fn), f"{sequence}, {keywords}", expected


def check(folder):
    run(folder, "git", "init", "-q")
    api, caller = folder / "api.py", folder / "wrapper.py"
    api.write_text("".join(f"def f{i}(*args, **kw): pass\n" for i in range(10)))
    caller.write_text("import api\n")
    run(folder, "git", "add", "--", "api.py", "wrapper.py")
    totals = Counter()
    items = list(cases())
    # Keep every skipped call within the CLI's ten-example evidence limit.
    for at in range(0, len(items), 10):
        batch = items[at:at+10]
        api.write_text("raise RuntimeError('do not import')\n" + "".join(
            f"def f{i}{sig}: pass\n" for i, (sig, _, _) in enumerate(batch)))
        caller.write_text("import api\n" + "".join(
            f"api.f{i}({args})\n" for i, (_, args, _) in enumerate(batch)))
        expected = [item[-1] for item in batch]
        report = json.loads(zw(folder, "dev", "review", "--worktree", "--strict",
                                "--impact", "--json", code=int("error" in expected), timeout=30))
        data = report["impact"]["python"]
        assert not data["omitted"] and not data["incompleteConsumers"]
        observed = ["pass"] * len(batch)
        for row in data.get("skippedExamples", []):
            assert row["reason"] == "dynamicArguments"
            observed[row["line"]-2] = "skip"
        for row in data["issues"]:
            assert row["dynamicArguments"] and row["source"] == "api.py"
            observed[row["line"]-2] = "error"
        assert observed == expected, [(c, v) for c, v in zip(batch, observed) if c[-1] != v]
        assert data["checkedCalls"] == data.get("dynamicCallsChecked", 0) == len(batch)-expected.count("skip")
        assert report["reviewChecks"]["callerErrors"] == expected.count("error")
        assert data["skippedCalls"] == expected.count("skip")
        totals.update(observed)
    print(f"CPython agreed on {len(items)} calls across {len(signatures())} signatures: {dict(totals)}")


def sibling_scripts(root):
    """Use Python's file finder without importing any fixture."""
    run(root, "git", "init", "-q")
    helpers, expected = [], set()
    for i, caller in enumerate([
        "from measures import report\nreport(1)",
        "import measures as m\nm.report(1)",
        "from measures import report as check\ncheck(1, unit='ms')",
        "def emit():\n    from measures import report; report(1)\nemit()",
    ]):
        folder = root / "tools" / str(i)
        folder.mkdir(parents=True)
        helper = folder / "measures.py"
        helper.write_text("def report(value, *, unit=None): pass\n")
        helpers.append(helper)
        candidate = PathFinder.find_spec("measures", [str(folder)])
        assert candidate and Path(candidate.origin) == helper
        entry = folder / "check.py"
        entry.write_text(caller + '\nif __name__ == "__main__": pass\n')
        if i != 2:
            expected.add((entry.relative_to(root).as_posix(),
                          helper.relative_to(root).as_posix(), 2, "missing-argument"))
    run(root, "git", "add", "--", "tools")
    for helper in helpers:
        helper.write_text("def report(value, *, unit): pass\n")
    args = ("dev", "review", "--impact", "--strict", "--json")
    for mode in ("--worktree", "--staged"):
        if mode == "--staged":
            run(root, "git", "add", "--", "tools")
        report = json.loads(zw(root, *args, mode, code=1))
        result = report["impact"]["python"]
        observed = {(i["filePath"], i["source"], i["line"], i["kind"]) for i in result["issues"]}
        assert observed == expected and report["reviewChecks"]["callerErrors"] == len(expected)
        assert not result["skippedCalls"] and not result["incompleteConsumers"]
    print("Python's file finder matched four sibling imports in worktree and staged reviews.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-forwarding-") as temp:
        check(Path(temp))
    with TemporaryDirectory(prefix="zw-script-imports-") as temp:
        sibling_scripts(Path(temp))
