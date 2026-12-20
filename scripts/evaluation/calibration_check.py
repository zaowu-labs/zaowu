"""Check the built CLI with Git, Decimal, Python JSON and independent PDF readers."""
import argparse
from collections import defaultdict
from decimal import Decimal
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory

import pdfplumber
from reportlab.pdfgen import canvas

from cli_runner import CLI, run


def git_ranges(folder):
    rng = random.Random(901)
    run(folder, "git", "init", "-q")
    run(folder, "git", "config", "diff.suppressBlankEmpty", "true")
    expected = set()
    changed = {}
    comparisons = 0
    for ext in ("ts", "js", "py"):
        for i in range(24):
            name = f"range-{i:02d}.{ext}"
            prior, current = [], []
            if i % 2:
                current.append("title = 1")
            else:
                prior.append("title = 1")
            for n in range(12):
                key = f"read_{n}"
                op = rng.choice([">", "<", "<=", ">="])
                number = rng.randint(-999999, 999999)
                lower = f"{number}e-{n}"
                upper = format(Decimal(number + n % 2).scaleb(-n), "f")
                def form(x):
                    pair = (key, x) if (i+n) % 2 else (x, key)
                    return f"ok_{n} = {pair[0]} {op} {pair[1]}"
                context = [f"plain_{n} = 0", ""] + [f"k_{n}_{j} = 0" for j in range(rng.randrange(7))]
                prior.extend(context)
                current.extend(context)
                prior.append(form(lower))
                if n % 4 == 1:
                    current.append(f"extra_{n} = 1")
                current.append(form(upper))
                if Decimal(lower) != Decimal(upper):
                    expected.add((name, len(current)))
                comparisons += 1
                if n % 4 == 2:
                    prior.append(f"old_{n} = 1")
            if i % 3 == 0:
                prior.append("end = 0")
            else:
                current.append("finish = 1")
            sep = "\r\n" if i % 3 else "\n"
            (folder / name).write_bytes(sep.join(prior).encode())
            changed[name] = sep.join(current)
    run(folder, "git", "add", "--", ".")
    for name, body in changed.items():
        (folder / name).write_bytes(body.encode())
    raw = run(folder, "git", "diff", "--unified=0", "--no-color", "--no-ext-diff", "--no-textconv")
    spans = []
    for line in raw.splitlines():
        if line.startswith("+++ b/"):
            name = line[6:]
        if line.startswith("@@ "):
            spans.append((name, line[:line.index("@@", 2) + 2]))
    reviewed = json.loads(run(folder, "node", CLI, "dev", "review", "--worktree", "--json"))
    found = [(row["filePath"], row["header"]) for row in reviewed["diffHunks"]]
    assert found == spans, (len(found), len(spans), [(a,b) for a,b in zip(found,spans) if a != b][:3])
    hits = [(row["filePath"], row["line"]) for row in reviewed["findings"] if row.get("ruleId") == "threshold"]
    assert sorted(hits) == sorted(expected), (len(hits), sorted(set(hits) ^ expected)[:5])
    print(f"Git matched {len(spans)} ranges. Decimal matched {len(hits)} changed limits and "
          f"{comparisons-len(hits)} equivalent limits in {len(changed)} files.")


def integer_limits(folder):
    """Use Python integers and Node syntax checks independently of the diff reader."""
    rng = random.Random(57)
    path = folder / "big.js"
    earlier, later, expected = [], [], []
    for i in range(192):
        initial = rng.randrange(10**35, 10**36)
        updated = initial + (i % 3 != 0)
        sign = "-" if i % 2 else ""
        first = sign + str(initial) + "n"
        last = sign + format(updated, rng.choice(("#_x", "#_b", "#_o", "_d"))) + "n"

        def expression(token):
            wrapped = f"(({token}))"
            if i % 3 == 2:
                return f"const case{i} = x => pick{wrapped} < x;"
            if i % 4 < 2:
                return f"const case{i} = x => {wrapped} < x;"
            return f"const case{i} = x => x >= {wrapped};"

        earlier.append(expression(first))
        later.append(expression(last))
        if i % 3 != 2 and int(first[:-1], 0) != int(last[:-1], 0):
            expected.append(i + 1)
    path.write_text("\n".join(earlier) + "\n")
    run(folder, "node", "--check", path)
    run(folder, "git", "add", "--", ".")
    path.write_text("\n".join(later) + "\n")
    run(folder, "node", "--check", path)
    result = json.loads(run(folder, "node", CLI, "dev", "review", "--worktree", "--strict",
                            "--json", code=1))
    lines = [r["line"] for r in result["findings"] if r.get("ruleId") == "threshold"]
    assert sorted(lines) == expected, (len(lines), sorted(set(lines) ^ set(expected))[:10])
    print(f"Python integers matched {len(lines)} BigInt changes with {len(later)-len(lines)} controls.")


def citations(folder):
    pdf = folder / "calibration.pdf"
    doc = canvas.Canvas(str(pdf))
    for i in range(1, 13):
        if i % 4:
            lines = ["Block", "Release tolerance", "finish"]
            if i == 7:
                lines.insert(1, "-- 3 of 12 --")
            for j, line in enumerate(lines):
                doc.drawString(72, 680 - j*20, line)
        doc.showPage()
    doc.save()
    with pdfplumber.open(pdf) as independent:
        pages = {n: p.extract_text().splitlines() for n, p in enumerate(independent.pages,1)}
    for term in ["tolerance", "3 of", "finish", "12", "Block", "absent"]:
        expected = [(n, text) for n, lines in pages.items() for text in lines if term in text]
        for radius in [0, 1, 5]:
            args = ["node", CLI, "doc", "search", pdf, term]
            if radius:
                args += ["--context", str(radius)]
            report = json.loads(run(folder, *args, "--json"))
            assert [(m["page"],m["text"]) for m in report["matches"]] == expected
            if not radius:
                continue
            around = [(n,text) for n,lines in pages.items() for i,text in enumerate(lines)
                      if any(term in s for s in lines[max(0,i-radius):i+radius+1])]
            assert [(m["page"],m["text"]) for m in report["context"]] == around, (term,radius)
    print("PDF matched 18 query/window pairs over 12 pages including 3 blanks and a real footer.")


def record_cells(folder):
    rng = random.Random(28)
    keys = ["__proto__", "prototype", "constructor", "漢字©", "a\\b", "x\n💭", "1", "01", "42"]
    values = ["yes", "a\nb", 'p" q', "{ } x\\", None, False, 3, 1000000000000031346854514033,
              {}, [{"a": True, "c": 4000000000000000014}]]
    rows = [{k: rng.choice(values) for k in rng.sample(keys, rng.randint(2, 8))} for _ in range(50)]
    columns = list(dict.fromkeys(k for row in rows for k in row))

    def cell(value):
        if isinstance(value, str):
            return value
        return "" if value is None else json.dumps(value, ensure_ascii=False, separators=(",", ":"))

    expected = [{k: cell(row.get(k)) for k in columns} for row in rows]
    for ext in ("json", "jsonl", "ndjson"):
        dest = folder / f"sparse.{ext}"
        text = (json.dumps(rows, ensure_ascii=False, indent=2) if ext == "json" else
                "\r\n\n".join(json.dumps(row, ensure_ascii=False) for row in rows))
        dest.write_bytes(text.encode())
        sample = json.loads(run(folder, "node", CLI, "data", "sample", dest, "--rows", "50", "--json"))
        assert sample["columns"] == columns and sample["rows"] == expected, ext
    print(f"Matched {len(rows) * len(columns)} sparse cells for each of .json, .jsonl and .ndjson.")


def observations(folder, count):
    p = folder / "run.jsonl"
    groups = defaultdict(list)
    invalid = []
    with p.open("wb") as dest:
        line = 0
        for i in range(count):
            if i % 13 == 1:
                dest.write(b"\r\n")
                line += 1
            metric = Decimal(i % 999).scaleb(-4)
            key = f"R{i%29}"
            row = {"rig":key, "id":str(i), "m":float(metric)}
            line += 1
            if i % 227 == 3:
                invalid.append((i+1,line))
                row["m"] = "pending"
            else:
                groups[key].append(metric)
            dest.write(json.dumps(row,separators=(",",":")).encode()+b"\r\n")
    data = json.loads(run(folder,"node",CLI,"data","analyze",p,"--metric","m","--group-by","rig","--trace","--json"))
    expected = {key:(len(values),float(sum(values)/len(values))) for key,values in groups.items()}
    assert data["quality"]["recordCount"] == count
    assert {g["key"]:(g["count"],g["average"]) for g in data["grouping"]["groups"]} == expected
    assert data["grouping"]["excluded"] == len(invalid)
    assert [(t["record"],t["location"]["start"]) for t in data["trace"]["items"]
            if t["reason"] == "invalidNumber"] == invalid[:10]
    print(f"Checked {count} records, {len(groups)} means and {len(invalid)} exclusions across {line} lines.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true", help="exercise the full input row limit")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-calibration-") as directory:
        folder = Path(directory)
        git_ranges(folder)
        integer_limits(folder)
        citations(folder)
        record_cells(folder)
        observations(folder, 250000 if args.stress else 3000)
