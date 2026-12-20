"""Compare the built CLI with tsc and Python fractions on isolated local inputs."""
import argparse
from collections import defaultdict
from datetime import date, timedelta
from fractions import Fraction
import json
import inspect
import math
from pathlib import Path
import random
import re
import struct
import subprocess
from tempfile import TemporaryDirectory

from cli_runner import CLI, ROOT, TSC, run


def review(folder):
    run(folder, "git", "init", "-q")
    before = "export interface Task { label:string; run:()=>number }\n"
    after = "export interface Task { label?:string | null; run?:(()=>number) | null }\n"
    lookup = "export declare function get():Task"
    (folder / "api.ts").write_text(before + lookup)
    (folder / "bridge.ts").write_text('export {get} from "./api"')
    files = ["api.ts", "bridge.ts", "calls.ts", "returns.ts", "existing.ts"]
    calls = ['import {get} from "./bridge"', 'const privateName=get()']
    for obj in ["privateName", "get()"]:
        for member in ["label.trim()", "run()", "label?.trim()", "run?.()"]:
            calls.append(f"{obj}.{member};")
    (folder / "calls.ts").write_text("\n".join(calls))
    (folder / "returns.ts").write_text("export function number(n:number):number{return n}")
    (folder / "existing.ts").write_text("declare const x:string|null;\nx.trim()")

    def diagnostics():
        text = run(folder, "node", TSC, "--noEmit", "--target", "es2022", "--strict",
                   "--pretty", "false", "--skipLibCheck", *files, code=2)
        rows = [(file, int(line), int(col), int(code)) for file, line, col, code in
                re.findall(r"(\w+\.ts)\((\d+),(\d+)\): error TS(\d+)", text)]
        assert len(rows) == text.count("error TS"), text
        return sorted(rows)

    initial = diagnostics()
    assert len(initial) == 1 and initial[0][0] == "existing.ts"
    run(folder, "git", "add", "--", *files)
    (folder / "api.ts").write_text(after + lookup)
    (folder / "returns.ts").write_text(
        "export function number(n:number):number{if(n)return n}\n"
        "export function empty():number{}\nexport class C {get size(){}}")
    (folder / "existing.ts").write_text("// moved\ndeclare const x:string|null;\nx.trim()")
    expected = [row for row in diagnostics() if row[0] != "existing.ts"]
    assert len(expected) == 7, expected
    args = ["node", CLI, "dev", "review", "--impact", "--worktree", "--strict", "--json"]
    r = json.loads(run(folder, *args, code=1))
    found = sorted((i["filePath"], i["line"], i["column"], i["code"]) for i in r["impact"]["issues"])
    assert found == expected and r["reviewChecks"]["callerErrors"] == len(expected), (found, expected)
    assert "privateName" not in json.dumps(r)
    (folder / "api.ts").write_text(before + lookup)
    (folder / "returns.ts").write_text("export function number(n:number):number{return n+1}")
    repaired = diagnostics()
    assert len(repaired) == 1 and repaired[0][0] == "existing.ts"
    assert json.loads(run(folder, *args))["strictPassed"]
    print("Matched seven new tsc positions, four guarded accesses, a shifted old diagnostic and a repair.")


def python_shapes(folder):
    """Compare generated source with signature binding without importing any fixture."""
    def plain(a, b=1): pass
    def mixed(a, /, *args, c, **kw): pass
    def named(a, *, b=1): pass
    def need(*, a, c): pass
    def extras(a, *args, **kw): pass
    def positional(a, /, b): pass

    root = folder / "spread"
    root.mkdir()
    run(root, "git", "init", "-q")
    use = root / "use.py"
    api = root / "api.py"
    cases = []
    for count in range(4):
        for mask in range(8):
            args = list(range(count))
            kwargs = {k: 1 for i, k in enumerate("abc") if mask & (1 << i)}
            # Sometimes nest a spread or override keys within the same dictionary.
            seq = str(tuple(args)) if mask % 2 else f"[0, *{args[1:]}]" if count else "[]"
            mapping = "{'b':2, **" + str(kwargs) + "}" if "b" in kwargs else repr(kwargs)
            cases.append((f"call(*{seq}, **{mapping})", args, kwargs))
    cases.append(("call(v for k, v in pairs)", [object()], {}))
    dynamic = ["call(*values)", "call(**options)", "call(*[v for v in pairs])",
               "call(**{dynamic: 1})", "def local(call): call(*[])"]
    lines = ["from api import score as call", *(item[0] for item in cases), *dynamic]
    use.write_text("\n".join(lines) + "\n")
    api.write_text("def score(*args, **kw): pass\n")
    run(root, "git", "add", "api.py", "use.py")
    bad = total = forwarded = skipped = 0
    for fn in (plain, mixed, named, need, extras, positional):
        sig = inspect.signature(fn)
        api.write_text(f"raise RuntimeError('fixture')\ndef score{sig}: pass\n")
        expected = set()
        for n, (_, args, kwargs) in enumerate(cases, 2):
            try:
                sig.bind(*args, **kwargs)
            except TypeError:
                expected.add(n)
        data = json.loads(run(root, "node", CLI, "dev", "review", "--worktree",
                              "--strict", "--impact", "--json", code=1))
        report = data["impact"]["python"]
        # A positional expansion cannot supply required keyword-only values.
        # A mapping cannot supply required positional-only values.
        guaranteed = set()
        start = len(cases) + 2
        if fn in (mixed, need):
            guaranteed.update([start, start + 2])
        if fn in (mixed, positional):
            guaranteed.update([start + 1, start + 3])
        remaining = len(dynamic) - len(guaranteed)
        assert report["checkedCalls"] == len(cases) + len(guaranteed)
        assert report.get("dynamicCallsChecked", 0) == len(guaranteed)
        assert report["skippedCalls"] == remaining
        reasons = ["dynamicArguments"] * (remaining - 1) + ["shadowed"]
        assert [x["reason"] for x in report["skippedExamples"]] == reasons
        assert [i["line"] for i in report["issues"]] == sorted(expected | guaranteed), (sig, report)
        assert data["reviewChecks"]["callerErrors"] == len(expected | guaranteed)
        bad += len(expected)
        total += len(cases)
        forwarded += len(guaranteed)
        skipped += remaining
    print(f"Python binding agreed on {total} expanded or generator calls ({bad} invalid), "
          f"{forwarded} provable forwarding errors and {skipped} skips.")


def direction(x):
    return "up" if x > 0 else "down" if x < 0 else "flat"


def representable(x):
    try:
        return float(x) if not x or float(x) else None
    except OverflowError:
        return None


def check_value(actual, exact):
    expected = representable(exact)
    if expected is None:
        assert actual is None, (actual, exact)
    else:
        assert actual is not None and float(actual) == expected, (actual, expected, exact)


def trends(folder):
    rng = random.Random(839110)
    first, last = "2024-02-27", "2024-03-01"
    cases = [
        (["9007199254740990"], ["9007199254740990", "9007199254740991"]),
        (["0"], ["0", "0", "5e-324"]),
        (["6004799503160662"]*3 + ["1e-40"], ["4503599627370496"]),
        (["-6004799503160662"]*3 + ["-1e-40"], ["-4503599627370496"]),
        (["6004799503160662"]*3 + ["0"], ["6004799503160662"]*3 + ["-1e-40"]),
        (["0", "5e-324"], ["0", "-5e-324"]),
        (["1e308"], ["-1e308"]),
        (["1e-300"], ["1e308"]),
        (["1.0000000000000002", "1"], ["1"]),
        (["-1.1", "2.2"], ["1.1", "0"]),
    ]
    for i in range(48):
        grouped = []
        for j in range(200 if i == 47 else rng.randint(2, 12)):
            base = rng.choice([0, 1, 10**13, 9007199254740970, -9007199254740970])
            def series():
                return [str(base + rng.randint(-18, 18)) for _ in range(rng.randint(1, 18))]
            grouped.append((series(), series()))
        cases.append(grouped)
    group_count = 0
    for item in cases:
        pairs = [item] if isinstance(item, tuple) else item
        table = []
        counts = defaultdict(int)
        sums = defaultdict(Fraction)
        for k, pair in enumerate(pairs):
            for day, series in zip((first, last), pair):
                for value in series:
                    table.append(f"{k},{day},{value}")
                    counts[day] += 1
                    sums[day] += Fraction(value)
        rng.shuffle(table)
        source = folder / "readings.csv"
        source.write_text("group,day,v\n" + "\n".join(table))
        trend = json.loads(run(folder, "node", CLI, "data", "analyze", source, "--metric", "v",
                               "--trend", "day", "--group-by", "group", "--json"))["trend"]
        a, b = (sums[d]/counts[d] for d in (first, last))
        assert [float(p["average"]) for p in trend["points"]] == [float(a), float(b)]
        change = trend["change"]
        assert trend["direction"] == direction(b-a)
        assert change["highestDay"] == (last if b > a else first)
        assert change["lowestDay"] == (last if b < a else first)
        assert change["missingDays"] == 2 and change["elapsedDays"] == 3
        check_value(change["difference"], b-a)
        if a > 0:
            check_value(change["relativePercent"], 100*(b-a)/a)
        else:
            assert change["relativePercent"] is None
            assert change["percentUnavailable"] == ("negativeBaseline" if a < 0 else "zeroBaseline")
        report = trend["byGroup"]
        assert len(report["groups"]) == len(pairs)
        fixed = Fraction(0)
        for g in report["groups"]:
            pair = pairs[int(g["key"])]
            x, y = (sum(map(Fraction, values))/len(values) for values in pair)
            assert float(g["first"]["average"]) == float(x)
            assert float(g["last"]["average"]) == float(y)
            assert g["direction"] == direction(y-x)
            check_value(g["difference"], y-x)
            fixed += len(pair[0])*y/counts[first]
            group_count += 1
        check_value(report["fixedMixLastAverage"], fixed)
        check_value(report["effects"]["withinGroups"], fixed-a)
        check_value(report["effects"]["mix"], b-fixed)
    print(f"Matched Fraction for {len(cases)} trends and {group_count} groups including 200 in one table.")


def stress(folder):
    """Combine all three analysis limits and check every day and endpoint group."""
    source = folder / "limits.csv"
    days = [(date(1999, 1, 1) + timedelta(i)).isoformat() for i in range(3661)]
    args = ["node", CLI, "data", "analyze", source, "--metric", "v", "--trend", "day",
            "--group-by", "g", "--json"]
    sums, counts = [0]*3660, [0]*3660
    first, last = [[] for _ in range(200)], [[] for _ in range(200)]
    with source.open("w") as handle:
        handle.write("day,g,v\n")
        for j in range(250000):
            # All groups appear on both endpoints with different weights.
            day = 0 if j < 401 else 3659 if j < 1000 else 1 + j % 3658
            key = j % 200
            value = 9007199254740800 + (j*137 % 128)
            sums[day] += value
            counts[day] += 1
            if day == 0:
                first[key].append(value)
            if day == 3659:
                last[key].append(value)
            handle.write(f"{days[day]},{key},{value}\n")
    report = json.loads(run(folder, *args))["trend"]
    assert report["excluded"] == 0 and len(report["points"]) == 3660
    means = [Fraction(x, n) for x, n in zip(sums, counts)]
    for i, row in enumerate(report["points"]):
        assert row == {"key": days[i], "count": counts[i], "average": float(means[i])}, row
    change = report["change"]
    assert change["difference"] == float(means[-1] - means[0])
    assert change["highestDay"] == days[means.index(max(means))]
    assert change["lowestDay"] == days[means.index(min(means))]
    assert change["missingDays"] == 0
    fixed = sum(len(x)*Fraction(sum(y), len(y)) for x, y in zip(first, last))/counts[0]
    groups = report["byGroup"]
    assert groups["effects"] == {"mix": float(means[-1]-fixed), "withinGroups": float(fixed-means[0])}
    assert len(groups["groups"]) == 200
    for row in groups["groups"]:
        k = int(row["key"])
        a, b = first[k], last[k]
        assert row["difference"] == float(Fraction(sum(b), len(b)) - Fraction(sum(a), len(a)))
    print("Checked all 3660 days and 200 groups in 250000 records including the fixed-mix estimate.")

    for n, step, limit in [(3661, 200, 3660), (3660, 201, 200)]:
        source.write_text("day,g,v\n" + "".join(
            f"{day},{i % step},1\n" for i, day in enumerate(days[:n])))
        error = json.loads(run(folder, *args, code=1, error_output=True, timeout=30))["error"]
        assert error["code"] == "OPTION_VALUE_INVALID" and str(limit) in error["why"], error
    print("Observed structured errors at 3661 days and at 201 groups.")


def impact_scale(root):
    """Exercise both Git input paths at the file limit, with tsc as the oracle."""
    folder = root / "fanout"
    folder.mkdir()
    run(folder, "git", "init", "-q")
    api = folder / "api.ts"
    api.write_text("export function f(n:number){}\n")
    run(folder, "git", "add", "--", "api.ts")
    api.write_text("export function f(n:string){}\n")
    for i in range(2047):
        (folder / f"c{i:04}.ts").write_text('import {f} from "./api"; f(1)\n')
    config = root / "fanout.json"
    config.write_text(json.dumps({"include": ["fanout/*.ts"]}))
    errors = run(folder, "node", TSC, "--noEmit", "--pretty", "false", "--strict",
                 "--skipLibCheck", "--project", config, code=2)
    expected = set(re.findall(r"(c\d+\.ts)\(1,(\d+)\): error TS2345", errors))
    assert len(expected) == errors.count("error TS") == 2047, errors[:200]

    def check(*flags, over_limit=False):
        return json.loads(run(folder, "node", CLI, "dev", "review", "--worktree", "--impact",
                              "--strict", "--json", *flags, code=1, error_output=over_limit))

    new = check("--include-untracked")
    assert len(new["impact"]["untracked"]["included"]) == 2047
    run(folder, "git", "add", "--", "c*.ts")
    tracked = check()
    for record in (new, tracked):
        graph = record["impact"]
        assert graph["files"] == 2048 and graph["consumers"] == 2047
        assert record["reviewChecks"]["callerErrors"] == len(expected)
        assert graph["omitted"] == 1997 and len(graph["issues"]) == 50
        shown = {(item["filePath"], str(item["column"])) for item in graph["issues"]
                 if item["sources"] == ["api.ts"] and item["code"] == 2345 and item["line"] == 1}
        assert len(shown) == 50 and shown <= expected
    assert tracked["impact"]["issues"] == new["impact"]["issues"]
    (folder / "extra.py").write_text("pass\n")
    assert "2048" in check("--include-untracked", over_limit=True)["error"]["why"]
    run(folder, "git", "add", "--", "extra.py")
    assert "2048" in check(over_limit=True)["error"]["why"]
    print("Matched tsc at 2,048 files and 2,047 callers, rejected 2,049 tracked or mixed files.")


def rounding():
    """Cross-check the binary representation including ties and signed zero."""
    rng = random.Random(1877991)
    rows = []
    for _ in range(8192):
        n = rng.getrandbits(rng.randint(1, 2048)) * rng.choice([-1, 1])
        d = rng.getrandbits(rng.randint(1, 2048)) or 1
        rows.append([str(n), str(d), rng.randint(-648, 648)])
    for _ in range(1024):
        bits = rng.randrange(0, 0x7fefffffffffffff)
        a, b = [Fraction(struct.unpack(">d", num.to_bytes(8, "big"))[0])
                for num in (bits, bits+1)]
        for mid in [(a+b)/2, -(a+b)/2]:
            for offset in [-1, 0, 1]:
                value = mid + Fraction(offset, 1 << 2200)
                rows.append([str(value.numerator), str(value.denominator), 0])
    code = """
import { divide } from './packages/data/dist/decimal-moments.js';
import { readFileSync } from 'node:fs';
const rows = JSON.parse(readFileSync(0, 'utf8'));
const b = Buffer.alloc(rows.length * 8);
rows.forEach(([n,d,p], i) => b.writeDoubleBE(divide(BigInt(n),BigInt(d),p), 8*i));
process.stdout.write(b)
"""
    raw = subprocess.check_output(["node", "--input-type=module", "-e", code],
                                  input=json.dumps(rows).encode(), cwd=ROOT, timeout=60)
    assert len(raw) == 8*len(rows)
    for i, (num, den, power) in enumerate(rows):
        exact = Fraction(int(num), int(den)) * Fraction(10)**power
        try:
            ref = float(exact)
        except OverflowError:
            ref = math.inf if exact > 0 else -math.inf
        assert struct.pack(">d", ref) == raw[i*8:i*8+8], (i, ref, num, den, power)
    print(f"Matched {len(rows)} Fraction bit patterns including signed zero, overflow and ties.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true", help="also check data and Git snapshot limits")
    options = parser.parse_args()
    with TemporaryDirectory(prefix="zw-decisions-") as temp:
        review(Path(temp))
        python_shapes(Path(temp))
        trends(Path(temp))
        if options.stress:
            stress(Path(temp))
            impact_scale(Path(temp))
    rounding()
