"""Compare public argument counts with separate downstream TypeScript builds."""
import argparse
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from cli_runner import TSC, run, zw

# Tuples describe the overloads visible to the consumer.
forms = [
    ("",),
    ("x: number",),
    ("x: number, y?: number",),
    ("x: number, y: number, z: number",),
    ("...items: number[]",),
    ("...items: [x: number, y?: number]",),
    ("", "x: number, y: number"),
    ("x: number, ...tail: number[]",),
    ("x: number, y: void",),
]


def surface(variants):
    return "".join(f"export declare function {name}({params}): void;\n"
                   for name, form in variants.items() for params in form)


def accepted(client, lib, variants):
    lib.write_text(surface(variants))
    calls = [(name, count) for name in variants for count in range(6)]
    source = ["import * as pkg from './lib/index';"]
    for name, n in calls:
        source.append(f"pkg.{name}({', '.join(['1 as never']*n)});")
    (client / "consumer.ts").write_text("\n".join(source))
    output = run(client, "node", TSC, "--noEmit", "--skipLibCheck", "--strict",
                 "--module", "esnext", "--moduleResolution", "bundler",
                 "--pretty", "false", "consumer.ts", code=2)
    errors = re.findall(r"consumer.ts\((\d+),\d+\): error TS(?:2554|2555|2575):", output)
    assert errors and len(errors) == output.count("error TS"), output[:500]
    return set(calls) - {calls[int(line)-2] for line in errors}


def assignments(root, names):
    (root / "previous.ts").write_text(surface(names))
    lines = ["import * as pkg from './lib/index';", "import * as old from './previous';"]
    lines.extend(f"const use{k}:typeof old.{k}=pkg.{k};" for k in names)
    (root / "slots.ts").write_text("\n".join(lines))
    output = run(root, "node", TSC, "--noEmit", "--skipLibCheck", "--strict",
                 "--module", "esnext", "--moduleResolution", "bundler",
                 "--pretty", "false", "slots.ts", code=2)
    errors = re.findall(r"slots.ts\((\d+),\d+\): error TS2322:", output)
    assert errors and len(errors) == output.count("error TS"), output[:500]
    labels = list(names)
    return {labels[int(n)-3] for n in errors}


def compare(root, pairs):
    package = root / "lib"
    package.mkdir()
    (package / "package.json").write_text('{"name":"@demo/library","exports":"./index.ts"}')
    (package / "index.ts").write_text('export * from "./declarations";')
    lib = package / "declarations.ts"
    old = {f"case{i}": first for i, (first, _) in enumerate(pairs)}
    new = {f"case{i}": last for i, (_, last) in enumerate(pairs)}
    run(package, "git", "init", "-q")
    previous = accepted(root, lib, old)
    run(package, "git", "add", "--", ".")
    updated = accepted(root, lib, new)
    losses = {}
    for name, count in sorted(previous - updated):
        losses.setdefault(name, count)
    flags = ("dev", "review", "--worktree", "--public-api", "--strict", "--json")
    result = json.loads(zw(package, *flags, code=1))
    api = result["impact"]["publicApi"]
    assert api["checkedExports"] == len(pairs) and not api["gaps"] and not api["omitted"], api
    assert result["reviewChecks"]["callerErrors"] == 0
    actual = {x["exportName"]: x["argumentCount"] for x in api["issues"]
              if x["kind"] == "call-arity"}
    typed = assignments(root, old) - losses.keys()
    assert api["checkedCallables"] == len(pairs) - len(losses)
    assert {x["exportName"] for x in api["issues"] if x["kind"].endswith("-type")} == typed
    assert actual == losses and result["reviewChecks"]["apiBreaks"] == len(losses) + len(typed), (
        actual.items()-losses.items(), losses.items()-actual.items())
    lib.write_text("// intact\n" + surface(old))
    restored = json.loads(zw(package, *flags))
    assert restored["strictPassed"] and not restored["impact"]["publicApi"]["issues"]
    return len(losses), len(typed)


def limits(root):
    for count, size, checked, gaps in [(513, 1, 512, 1), (201, 100, 20000, 1),
                                       (1, 10001, 0, 1), (1, 700, 700, 0)]:
        folder = root / f"batch-{count}-{size}"
        folder.mkdir()
        run(folder, "git", "init", "-q")
        exports = {f"./s{i}": "./index.ts" for i in range(count)}
        (folder / "package.json").write_text(json.dumps({"name": "@lab/check", "exports": exports}))
        source = folder / "index.ts"
        source.write_text("".join(f"export function take{i}(x=0){{return x}}\n" for i in range(size)))
        run(folder, "git", "add", "--", ".")
        source.write_text(source.read_text().replace("x=0", "x:number"))
        data = json.loads(zw(folder, "dev", "review", "--worktree", "--public-api",
                             "--strict", "--json", code=1))
        api = data["impact"]["publicApi"]
        assert (api["checkedExports"], api["gaps"]) == (checked, gaps)
        assert data["reviewChecks"]["apiBreaks"] == checked
        assert api["omitted"] == max(0, checked-50)
        assert sum(item["checkedExports"] for item in api["entries"]) == checked
    # Only a shared nested field changes. All signatures keep the same arity.
    folder = root / "typed-overflow"
    folder.mkdir()
    run(folder, "git", "init", "-q")
    aliases = {key: "./index.ts" for key in [".", "./mirror", "./beyond"]}
    (folder / "package.json").write_text(json.dumps({"name": "@sample/check", "exports": aliases}))
    source = folder / "index.ts"
    functions = "".join(f"export declare function read{i}(x:number):Promise<Outcome>;\n"
                        for i in range(10000))
    source.write_text("interface Outcome { fields: { value: string }[] }\n" + functions)
    run(folder, "git", "add", "--", ".")
    source.write_text(source.read_text().replace("value: string", "value: string | null"))
    result = json.loads(zw(folder, "dev", "review", "--worktree", "--public-api",
                           "--strict", "--json", code=1))
    api = result["impact"]["publicApi"]
    assert api["checkedCallables"] == api["checkedExports"] == 20000
    assert api["gaps"] == 1 and api["examples"] == [{"reason": "limit"}]
    assert result["reviewChecks"]["apiBreaks"] == 20000
    assert len(api["issues"]) == 50 and api["omitted"] == 19950
    assert all(i["memberPath"] == ["fields", "[]", "value"] for i in api["issues"])
    print("Checked 512 entries, 20,000 comparisons, bounded evidence and explicit overflow gaps.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-public-api-") as tmp:
        # Preserve full evidence below the 50-issue cap, even if every pair fails.
        pairs = [(a, b) for a in forms for b in forms]
        calls = typed = 0
        for n in range(0, len(pairs), 41):
            folder = Path(tmp) / str(n)
            folder.mkdir()
            arity, assignments_only = compare(folder, pairs[n:n+41])
            calls += arity
            typed += assignments_only
        print(f"tsc matched {calls} argument count and {typed} additional signature breaks "
              f"over {len(pairs)} transitions and {len(pairs)*6} calls per revision. Repair accepted.")
        if args.stress:
            limits(Path(tmp))
