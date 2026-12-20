"""Local field migration checks against tsc, python-docx and keyed Python records."""
import json
from pathlib import Path
import random
import re
from tempfile import TemporaryDirectory

import docx

from comparison_check import composite_files, location
from cli_runner import TSC, run, zw


def review(root):
    run(root, "git", "init", "-q")
    api, caller = root / "fields.ts", root / "consumer.ts"
    api.write_text("export const row = {sample_id:1,elapsed_ms:10,keep:1};\n")
    expressions = ["row['sample_id']", 'row["elapsed_ms"]', 'row?.["sample_id"]',
                   "row[key]", 'row[`sample_id`]', "row['keep']", 'row["stale"]',
                   "row.sample_id", "row.sample_i", "row.run_i", "row.unknown"]
    caller.write_text("import {row} from './fields';\nconst key='sample_id' as const;\n" +
                      "\n".join(f"const v{i}={expr};" for i, expr in enumerate(expressions)) + "\n")
    run(root, "git", "add", "--", api.name, caller.name)

    def tsc():
        log = run(root, "node", TSC, "--strict", "--skipLibCheck", "--pretty", "false",
                  "--noEmit", "--target", "es2022", caller.name, code=2)
        return {tuple(map(int, row)) for row in
                re.findall(r"consumer.ts\((\d+),(\d+)\): error TS(\d+)", log)}

    baseline = tsc()
    prior_sites = {(line, column) for line, column, _ in baseline}
    assert len(prior_sites) == 4
    api.write_text("export const row = {run_id:1,duration_ms:10,keep:1};\n")
    # Only the declaration changed. Old invalid reads stay at the same
    # positions even when the compiler changes its spelling suggestion.
    current = tsc()
    expected = {(line, column, code) for line, column, code in current
                if (line, column) not in prior_sites}
    assert len(expected) == 6 and len(current) == 10
    assert any((line, column) in prior_sites and (line, column, code) not in baseline
               for line, column, code in current)
    args = ("dev", "review", "--impact", "--strict", "--json")
    report = json.loads(zw(root, *args, "--worktree", code=1))
    issues = report["impact"]["issues"]
    assert all(i["filePath"] == caller.name and i["sources"] == [api.name] for i in issues)
    assert {(i["line"], i["column"], i["code"]) for i in issues} == expected
    caller.write_text(caller.read_text().replace("sample_id", "run_id").replace("elapsed_ms", "duration_ms"))
    assert {(line, column) for line, column, _ in tsc()} == prior_sites
    assert json.loads(zw(root, *args, "--worktree"))["strictPassed"]
    print(f"Matched {len(expected)} new tsc positions, four old errors and a repaired consumer.")


def guide(root):
    source = root / "guide.docx"
    document = docx.Document()
    document.add_paragraph()
    for n in range(12):
        document.add_heading(f"Fields_v{n} [A]", level=1 if n == 0 else 2)
        text = document.add_paragraph("Rename sample_")
        text.add_run("id").bold = True
        text.add_run(f" <= {n}").add_break()
        text.add_run(f"Use run_id {n} 🧪")
        document.add_paragraph("Literal #text [v_1] and *emphasis*.")
        document.add_paragraph()
    document.save(source)
    source_paras = docx.Document(source).paragraphs
    lines = "\n".join(p.text for p in source_paras).strip().splitlines()
    raw = zw(root, "doc", "convert", source, "--format", "text", "--raw")
    assert raw.splitlines() == lines
    outline = json.loads(zw(root, "doc", "outline", source, "--json"))["outline"]
    assert [(h["line"], h["title"]) for h in outline] == [
        (i, s) for i, s in enumerate(lines, 1) if s.startswith("Fields_")]
    n = 0
    for query in ["sample_id", "[v_1]", "run_id", "<=", "🧪", r"\_", "#", "*emphasis*"]:
        expected = [(i, s) for i, s in enumerate(lines, 1) if query in s]
        found = json.loads(zw(root, "doc", "search", source, query, "--json", "--context", "2"))
        assert [(e["line"], e["text"]) for e in found["matches"]] == expected
        around = [(i, s) for i, s in enumerate(lines, 1) if any(abs(i-k) <= 2 for k, _ in expected)]
        assert [(e["line"], e["text"]) for e in found["context"]] == around
        n += len(expected)
    print(f"Matched {len(outline)} Word headings, {n} hits and 8 context windows against python-docx.")


def logs(root, name, rows):
    files = composite_files(root, name, rows)
    lines = root / f"{name}.ndjson"
    lines.write_bytes("\r\n\r\n".join(json.dumps(row) for row in rows).encode())
    files["jsonl"] = (lines, None)
    return files


def physical(kind, row):
    if kind == "jsonl":
        return dict(kind="lines", start=2*row+1, end=2*row+1)
    return location(kind, row)


def reconcile(root):
    before = [dict(sensor="XYZ"[i % 3], run=f"{i//3:02}", score=str(i)) for i in range(18)]
    after = [dict(value=str(i + int(i % 3 == 0)), seq=r["run"], unit=r["sensor"])
             for i, r in enumerate(before)]
    random.Random(4171).shuffle(after)
    reference = {(r["unit"], r["seq"]): (i, r["value"]) for i, r in enumerate(after)}
    changes = []
    for i, r in enumerate(before):
        key = (r["sensor"], r["run"])
        j, value = reference[key]
        if value != r["score"]:
            changes.append((list(key), i, j, r["score"], value))
    old, new = logs(root, "baseline", before), logs(root, "revision", after)
    pairs = [("sensor", "unit"), ("score", "value"), ("run", "seq")]
    checks = 0
    for a, (left, base) in old.items():
        for b, (right, other) in new.items():
            args = ["data", "compare", left, right, "--key", "sensor", "--key", "run", "--strict"]
            for src, dest in pairs:
                args.extend(["--map-column", f"{src}={dest}"])
            if base:
                args.extend(["--sheet" if a == "xlsx" else "--table", base])
            if other:
                args.extend(["--against-sheet" if b == "xlsx" else "--against-table", other])
            report = json.loads(zw(root, *args, "--json", code=1))
            events = [json.loads(line) for line in zw(root, *args, "--jsonl", code=1).splitlines()]
            assert report["columns"] == events[0]["columns"] == {
                "added": [], "removed": [], "mapped": [dict(before=x, after=y) for x, y in pairs]}
            assert report["counts"] == events[-1]["counts"] == dict(
                added=0, removed=0, changed=6, changedCells=6, unchanged=12)
            assert report["strictPassed"] is events[-1]["strictPassed"] is False
            for event, preview, expected in zip(events[1:-1], report["examples"]["changed"], changes, strict=True):
                key, i, j, prior, revised = expected
                assert event["key"] == preview["key"] == key
                assert event["before"] == preview["before"] == dict(record=i+1, location=physical(a, i))
                assert event["after"] == preview["after"] == dict(record=j+1, location=physical(b, j))
                assert event["cells"] == preview["cells"] == [dict(column="score", before=prior,
                    after=revised, beforeColumn=5 if a == "xlsx" else 3, afterColumn=3 if b == "xlsx" else 1)]
                checks += 1
    print(f"Matched {len(old)*len(new)} format pairs and {checks} changed cells in JSON and JSON Lines.")


def width_limit(root):
    columns = [f"f{i}" for i in range(1024)]
    target = [f"r{i}" for i in range(1024)]
    before = [str(i) for i in range(1024)]
    after = ["0"] + [f"v{i}" for i in range(1, 1024)]
    left, right = root / "wide.csv", root / "reverse.csv"
    left.write_text(",".join(columns) + "\n" + ",".join(before))
    right.write_text(",".join(reversed(target)) + "\n" + ",".join(reversed(after)))
    args = ["data", "compare", left, right, "--key", "f0", "--strict"]
    args.extend(f"--map-column={src}={dst}" for src, dst in zip(columns, target))
    preview = json.loads(zw(root, *args, "--json", code=1))
    assert preview["counts"]["changedCells"] == 1023
    assert preview["examples"]["changed"][0]["omittedCells"] == 1018
    start, change, end = map(json.loads, zw(root, *args, "--jsonl", code=1).splitlines())
    assert len(start["columns"]["mapped"]) == 1024 and end["strictPassed"] is False
    assert change["cells"] == [dict(column=columns[i], beforeColumn=i+1, afterColumn=1024-i,
                                    before=before[i], after=after[i]) for i in range(1, 1024)]
    error = zw(root, *args, "--map-column=extra=more", "--jsonl", code=1, error_output=True)
    assert json.loads(error)["error"]["code"] == "OPTION_VALUE_INVALID"
    print("Mapped 1024 headers, checked all 1023 changed cells and rejected pair 1025 before output.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-fields-") as temp:
        folder = Path(temp)
        review(folder)
        guide(folder)
        reconcile(folder)
        width_limit(folder)
