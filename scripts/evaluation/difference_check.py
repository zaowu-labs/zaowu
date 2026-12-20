"""Check localized changes using source positions, independent token maps and generated guards."""
import csv
from itertools import product
import json
from os.path import commonprefix
from pathlib import Path
from random import Random
import re
from tempfile import TemporaryDirectory

from cli_runner import run, zw


def guard_changes(root):
    operators = ("<", "<=", ">", ">=")
    cases = list(product(operators, repeat=4))
    expected = []
    for ext in ("ts", "js", "py"):
        old, new = [], []
        file = "checks." + ext
        for n, (a, b, c, d) in enumerate(cases):
            both, either = ("and", "or") if ext == "py" else ("&&", "||")
            low = "1.125" if n % 2 else "1e0"
            high = "2.125" if n % 3 else "2_0e-1"
            combine = either if n % 5 == 0 else both
            old.append(f"valid_{n} = x_{n} {a} 1 {both} x_{n} {b} 2")
            new.append(f"valid_{n} = x_{n} {c} {low} {combine} x_{n} {d} {high}")
            signals = set()
            for left, right in ((a, c), (b, d)):
                if left != right:
                    signals.add("boundary" if left[0] == right[0] else "direction")
            if n % 2 or n % 3:
                signals.add("threshold")
            if n % 5 == 0:
                signals.add("logic")
            expected.extend((file, n + 1, label) for label in signals)
        old.extend(["ok = y > 4", "other = x >= 3", f"ordered = y >= 2 {both} y < 10",
                    f"if (check() >= 2 {both} check() < 10)", "if (n <"])
        new.extend(["ok = z <= 5", "other = (x + 1) < 5", f"ordered = y < 10 {both} y >= 2",
                    f"if (check() < 10 {both} check() >= 2)", "if (n <="])
        expected.extend((file, len(new)-1, label) for label in ("direction", "threshold"))
        expected.append((file, len(new), "boundary"))
        (root / file).write_text("\n".join(old) + "\n")
        run(root, "git", "add", "--", file)
        (root / file).write_text("\n".join(new) + "\n")
    report = json.loads(zw(root, "dev", "review", "--worktree", "--strict", "--json", code=1))
    actual = [(i["filePath"], i["line"], i["ruleId"]) for i in report["findings"] if "ruleId" in i]
    assert sorted(actual) == sorted(expected), (len(actual), len(expected), list(set(actual) ^ set(expected))[:5])
    assert "1.125" not in str(report["findings"])
    print(f"Checked {len(actual)} line and rule pairs for {3*len(cases)} guards plus rewrites, order controls and incomplete expressions.")


def reference(a, b, fold):
    def tokens(text):
        if not fold:
            return text, list(range(len(text) + 1))
        matches = list(re.finditer(r"[ \t]+|[^ \t]", text))
        if matches and matches[0][0][0] in " \t":
            matches.pop(0)
        if matches and matches[-1][0][0] in " \t":
            matches.pop()
        key = re.sub("[ \t]+", " ", text.strip(" \t"))
        return key, [m.start() for m in matches] + [matches[-1].end() if matches else len(text)]

    x, left = tokens(a)
    y, right = tokens(b)
    assert x != y
    prefix = len(commonprefix((x, y)))
    suffix = len(commonprefix((x[prefix:][::-1], y[prefix:][::-1])))

    def span(text, indices):
        start, end = indices[prefix], indices[-suffix-1]
        return {"start": start + 1, "count": end-start, "text": text[start:end][:64]}

    return {"before": span(a, left), "after": span(b, right)}


def passages(root):
    rng = Random(378)
    baseline, revision = [], []
    for n in range(256):
        head = f"{n}🔍" + rng.choice(["界", "🌍", "e\u0301", "a"]) * rng.randrange(170, 200)
        tail = rng.choice(["端", "📎", "💡", "Æ", ""]) * rng.randrange(130)
        old, new = rng.choice([("a", "b"), ("🚀", ""), ("", "💺"), ("lmn", "lmq"),
                               ("0 1", "2 \t 3"), ("🪁"*70, "🖌"*80), ("45", "49")])
        baseline.extend([" \t" + head + "  \t" + old + tail + "\t", f"anchor {n}"])
        revision.extend([head + " " + new + tail + "   ", f"anchor {n}"])
    (root / "old.txt").write_text("\n".join(baseline))
    (root / "new.txt").write_text("\n".join(revision))
    for fold in [False, True]:
        options = ["--ignore-space-change"] if fold else []
        args = ["doc", "compare", "old.txt", "new.txt", "--context", "2", "--strict", *options]
        report = json.loads(zw(root, *args, "--json", code=1))
        records = [json.loads(s) for s in zw(root, *args, "--jsonl", code=1).splitlines()]
        assert report["changes"] == records[1:-1]
        added = [r for r in report["changes"] if r["type"] == "added"]
        assert len(added) == len(baseline)//2
        for i, item in enumerate(added):
            want = reference(baseline[i*2], revision[i*2], fold)
            assert item["difference"] == want, (fold, i, item["difference"], want)
    print("Replayed 512 Unicode replacements against source indexes with exact and folded spaces.")


def tables(root):
    fields = ["id"] + [f"note_{i}" for i in range(5)]
    for old in [True, False]:
        with (root / ("old.csv" if old else "new.csv")).open("w", newline="") as dest:
            writer = csv.writer(dest)
            writer.writerow(fields)
            for i in (range(10) if old else reversed(range(10))):
                writer.writerow([str(i)] + [("x"*200 + "🌟"*i + ("old" if old else "new") + "\n" + name)
                                             for name in fields[1:]])
    args = ["data", "compare", "old.csv", "new.csv", "--key", "id"]
    report = json.loads(zw(root, *args, "--json"))
    rows = [json.loads(s) for s in zw(root, *args, "--jsonl").splitlines()][1:-1]
    assert len(rows) == 10 and report["counts"]["changedCells"] == 50
    for row, preview in zip(rows, report["examples"]["changed"], strict=True):
        for full, brief in zip(row["cells"], preview["cells"], strict=True):
            assert brief["before"] == brief["after"] == "x"*160
            assert brief["difference"] == reference(full["before"], full["after"], False)
    print("Verified 50 bounded cell previews against reordered, multiline, full-value records.")


def visible_spacing(root):
    # The two forms look alike in many terminals. Check the original
    # code points separately from the terminal's reversible quoting.
    marks = [chr(n) for n in range(0x10000) if chr(n).isspace() and n > 127]
    marks += ["\u00ad", "\u034f", "\u180e", "\u200b", "\u2060", "\ufeff"]
    changed = "left" + "a".join(marks) + "right"
    original = "left" + "a".join(" " for _ in marks) + "right"
    for side, value in [("a", original), ("b", changed)]:
        (root / (side + ".txt")).write_text(value + "\n")
        (root / (side + ".csv")).write_text("id,label\n1," + value + "\n")
    for command in [("doc", "compare", "a.txt", "b.txt", "--ignore-space-change"),
                    ("data", "compare", "a.csv", "b.csv", "--key", "id")]:
        output = zw(root, *command, "--strict", code=1)
        assert json.dumps(changed, ensure_ascii=True) in output, output
        ordinary = json.loads(zw(root, *command, "--strict", "--json", code=1))
        stream = [json.loads(line) for line in
                  zw(root, *command, "--strict", "--jsonl", code=1).strip().split("\n")]
        if command[0] == "doc":
            values = [ordinary["changes"][-1]["after"]["text"], stream[-2]["after"]["text"]]
        else:
            values = [ordinary["examples"]["changed"][0]["cells"][0]["after"],
                      stream[1]["cells"][0]["after"]]
        assert values == [changed, changed]
    print(f"Recovered {len(marks)} spacing and invisible characters across document and table reports.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-differences-") as folder:
        root = Path(folder)
        run(root, "git", "init", "-q")
        guard_changes(root)
        passages(root)
        tables(root)
        visible_spacing(root)
