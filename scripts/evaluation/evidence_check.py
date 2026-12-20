"""Independent in-process fixture generators. Run after building zw."""
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

import openpyxl
import pdfplumber
from reportlab.pdfgen.canvas import Canvas

from cli_runner import run, zw, TSC


def standalone(root):
    root.mkdir()
    run(root, "git", "init", "-q")
    cases = [
        ("const x:number=1", 'const x:number="private"'),
        ("function f(n:number){};f(2)", "function f(n:number){};f(true)"),
        ("const f={x:2}; f.x", "const f={x:2}; f.y"),
        ("const x=1;const y=2", "const x=1;const x=2"),
        ('const n:number="prior"', '// shifted\nconst n:number="prior"'),
        ("let a=2", "let a=3"),
    ]
    files = [f"case{i}.ts" for i in range(len(cases))]

    def compile_revision(index):
        for file, pair in zip(files, cases):
            (root / file).write_text("export {};\n" + pair[index] + "\n", encoding="utf8")
        output = run(root, "node", TSC, "--strict", "--target", "es2022", "--skipLibCheck",
                     "--noEmit", "--pretty", "false", *files, code=2)
        return [(name, int(line), int(col), int(code)) for name, line, col, code in
                re.findall(r"(\w+\.ts)\((\d+),(\d+)\): error TS(\d+)", output)]

    prior = compile_revision(0)
    assert len(prior) == 1 and prior[0][0] == "case4.ts"
    run(root, "git", "add", "--", *files)
    current = compile_revision(1)
    expected = sorted(i for i in current if i[0] != prior[0][0])
    assert len(current) == 6 and len(expected) == 5
    report = json.loads(zw(root, "dev", "review", "--worktree", "--impact", "--strict",
                           "--json", code=1))
    impact = report["impact"]
    assert impact["standaloneChecks"] == 6 and impact["consumers"] == 0
    actual = sorted((d["filePath"], d["line"], d["column"], d["code"]) for d in impact["issues"])
    assert actual == expected and report["reviewChecks"]["callerErrors"] == 5, (actual, expected)
    assert "private" not in json.dumps(report)
    print("tsc matched five diagnostics, one shifted baseline error and a clean control.")


def phrases(root):
    path = root / "spans.pdf"
    pdf = Canvas(str(path))
    for i in range(8):
        for j, text in enumerate(["window", f"Section {i+1} release", "window starts", "next week.", "release"]):
            pdf.drawString(72, 760-j*16, text)
        pdf.showPage()
    pdf.save()
    with pdfplumber.open(path) as source:
        refs = ["\n".join(page.extract_text().splitlines()[1:4]) for page in source.pages]
    for context in [[], ["--context", "2"]]:
        found = json.loads(zw(root, "doc", "search", path, "release window starts next",
                              "--join-lines", "--json", *context))
        records = [json.loads(s) for s in zw(root, "doc", "search", path, "release window starts next",
                                             "--join-lines", "--jsonl", *context).splitlines()]
        assert [r for r in records if r["type"] == "match"] == [dict(type="match", **m) for m in found["matches"]]
        assert [r for r in records if r["type"] == "context"] == [dict(type="context", **m) for m in found.get("context", [])]
        assert [m["text"] for m in found["matches"]] == refs
        assert [m["page"] for m in found["matches"]] == list(range(1, 9))
        assert all(m["endLine"] == m["line"] + 2 for m in found["matches"])
    hits = json.loads(zw(root, "doc", "search", path, "release window", "--join-lines", "--json"))
    assert len(hits["matches"]) == 8
    summary = json.loads(zw(root, "doc", "summary", path, "--focus", "release window starts next",
                            "--points", "10", "--json"))
    assert summary["evidence"] == found["matches"]
    assert [e["text"] for e in summary["evidence"]] == refs
    print("pdfplumber matched eight three-line spans in summary and search, seven page boundaries excluded.")


def missing_readings(root):
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = "Runs"
    for row, value in enumerate(("reading", 1, "=1+1", 2, "#DIV/0!", 3, 4), 4):
        sheet.cell(row, 28, value)
    path = root / "gaps.xlsx"
    book.save(path)
    report = json.loads(zw(root, "data", "analyze", path, "--metric", "reading",
                           "--trace", "--sequence", "--json"))
    assert report["quality"]["recordCount"] == 6
    assert report["quality"]["missingByColumn"] == {"reading": 2}
    assert report["sequence"] == dict(metric="reading", observations=4, adjacentPairs=1,
                                       reason="gaps", lag1=None)
    assert [item["location"] for item in report["trace"]["items"] if item["reason"] == "missing"] == [
        dict(kind="sheet", row=row, column=28) for row in (6, 8)]
    print("Retained missing readings at AB6 and AB8 and the one remaining adjacent pair.")


def formulas(root):
    paths = []
    for rev in range(2):
        file = root / f"revision{rev}.xlsx"
        paths.append(file)
        book = openpyxl.Workbook()
        sheet = book.active
        sheet.title = "Readings"
        left = 27 + rev
        sheet.cell(4, left, "id")
        sheet.cell(4, left+1, "reading")
        for n in range(16):
            row = 6 + (15-n if rev else n)*2
            sheet.cell(row, left, f"{n:03}")
            sheet.cell(row, left+1, f"={n}+{1+rev*(n%2)}")
        book.save(file)
        inspection = json.loads(zw(root, "data", "inspect", file, "--json"))
        assert inspection["cellEvidence"]["uncached"] == 16
        assert inspection["missingByColumn"]["reading"] == 16
    args = ["data", "compare", *paths, "--key", "id", "--strict", "--json"]
    err = json.loads(zw(root, *args, code=1, error_output=True))
    assert "Readings!AB6" in err["error"]["why"]
    result = json.loads(zw(root, *args, "--formulas", code=1))
    assert result["counts"]["changedCells"] == 8 and result["counts"]["unchanged"] == 8
    changed = result["examples"]["changed"]
    assert [r["key"] for r in changed] == [f"{n:03}" for n in range(1, 16, 2)]
    for r in changed:
        n = int(r["key"])
        assert r["before"]["location"]["row"] == 6 + n*2
        assert r["after"]["location"]["row"] == 6 + (15-n)*2
        assert r["cells"] == [dict(column="reading", beforeColumn=28, afterColumn=29,
                                  beforeFormula=True, afterFormula=True, before=f"={n}+1", after=f"={n}+2")]
    # Make a formula-bearing key disappear and another appear. The cells
    # are offset on both axes, so column indices within a row are insufficient.
    sheet.cell(6, left, "replacement")
    book.save(paths[1])
    stream = [json.loads(line) for line in zw(root, *args[:-1], "--formulas", "--jsonl", code=1).splitlines()]
    assert stream[0]["formulas"] and stream[-1]["counts"] == dict(
        added=1, removed=1, changed=7, unchanged=8, changedCells=7)
    assert stream[-3] == dict(type="removed", key="015", location=dict(kind="sheet", row=36),
                             record=16, values=["015", "=15+1"], formulaColumns=[28])
    assert stream[-2] == dict(type="added", key="replacement", location=dict(kind="sheet", row=6),
                             record=1, values=["replacement", "=15+2"], formulaColumns=[29])
    print("openpyxl matched 32 uncached formulas, eight edited expressions, 16 positions and formula rows.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-evidence-") as folder:
        location = Path(folder)
        standalone(location / "edits")
        phrases(location)
        formulas(location)
        missing_readings(location)
