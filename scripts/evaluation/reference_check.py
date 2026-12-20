"""Optional offline interoperability checks. Uses generated fixtures and locally available Git history."""
import csv
from decimal import Decimal, localcontext
from datetime import date, timedelta
from io import StringIO
import inspect
import json
from math import isclose
from pathlib import Path
import re
from tempfile import TemporaryDirectory

import docx
import numpy as np
import openpyxl
from openpyxl.utils.datetime import MAC_EPOCH, WINDOWS_EPOCH
import pandas as pd
import pdfplumber
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle
from reportlab.lib import colors

from cli_runner import ROOT, TSC, run, zw


def committed_history(folder):
    # The optional reference run includes local repository history only.
    # Keep the environment and Git configuration independent of personal settings.
    if not (ROOT / ".git").exists():
        print("Skipped committed comparisons in a source archive without Git metadata.")
        return
    def git(*args):
        return run(folder, "git", "-C", ROOT, *args)
    history = git("rev-list", "--first-parent", "--max-count=35", "HEAD").splitlines()
    total = 0
    for base in history[1:]:
        result = json.loads(zw(ROOT, "dev", "review", "--base", base, "--json"))
        assert result["range"]["mergeBase"] == base and result["range"]["headCommit"] == history[0]
        stats = git("diff", "--numstat", "-z", "--no-renames", "--no-ext-diff",
                    "--no-textconv", base, history[0], "--").strip("\0")
        rows = [item.split("\t", 2) for item in stats.split("\0") if item]
        summary = result["summary"]
        assert sorted(summary["files"]) == sorted(row[2] for row in rows), base
        for col, key in enumerate(("additions", "deletions")):
            assert summary[key] == sum(int(r[col]) for r in rows if r[col] != "-"), (base, key)
        total += len(rows)
    print(f"Git: {len(history)-1} comparisons, {total} file observations against numstat.")


def python_callers(folder):
    # Signatures come from this trusted harness only. Never load the fixture.
    def plain(a, b=1): pass
    def named(a, *, b=1): pass
    def positional(a, /, b): pass
    def mixed(a, /, *args, c, **kw): pass
    def extras(a, *args, **kw): pass
    def required(*, a, c): pass

    root = folder / "python"
    root.mkdir()
    run(root, "git", "init", "--quiet")
    calls = []
    for count in range(4):
        for mask in range(8):
            args = list(range(count))
            kwargs = {k: 1 for i, k in enumerate("abc") if mask & (1 << i)}
            calls.append((args, kwargs))
    def source(args, kwargs):
        return "score(" + ", ".join([*map(str, args), *(f"{k}=1" for k in kwargs)]) + ")"
    (root / "use.py").write_text("from api import score\n" +
        "\n".join(source(*call) for call in calls) + "\n", encoding="utf8")
    api = root / "api.py"
    api.write_text("def score(*args, **kw): pass\n", encoding="utf8")
    run(root, "git", "add", "--", "api.py", "use.py")
    failures = 0
    for fn in (plain, named, positional, mixed, extras, required):
        sig = inspect.signature(fn)
        api.write_text(f"raise RuntimeError('must not import')\ndef score{sig}: pass\n", encoding="utf8")
        expected = set()
        for line, (args, kwargs) in enumerate(calls, 2):
            try:
                sig.bind(*args, **kwargs)
            except TypeError:
                expected.add(line)
        result = json.loads(zw(root, "dev", "review", "--worktree", "--impact", "--strict", "--json", code=1))
        report = result["impact"]["python"]
        assert report["checkedCalls"] == len(calls) and not report["skippedCalls"], report
        actual = {i["line"] for i in report["issues"]}
        assert actual == expected and len(report["issues"]) == len(actual), (sig, actual ^ expected)
        failures += len(actual)
    print(f"Python: 192 calls matched Signature.bind ({failures} invalid, {192-failures} valid).")


def callers(folder):
    def git(*args):
        run(folder, "git", *args)

    git("init", "--quiet")
    api = folder / "api.ts"
    api.write_text("export function f(n:number){}\nexport function g(n:string){}", encoding="utf8")
    (folder / "use.ts").write_text(
        'import {f,g} from "./api";\nf(1);\ng(2);\n', encoding="utf8"
    )
    git("add", "--", "api.ts", "use.ts")

    def compile_errors():
        log = run(folder, "node", TSC, "--noEmit", "--pretty", "false", "--strict",
                  "--skipLibCheck", "use.ts", code=2)
        matches = re.findall(r"use\.ts\((\d+),\d+\): error TS(\d+):", log)
        assert len(matches) == 1, log
        return {(int(line), int(code)) for line, code in matches}

    before = compile_errors()
    api.write_text("export function f(n:string){}\nexport function g(n:number){}", encoding="utf8")
    expected = compile_errors() - before
    review = json.loads(zw(folder, "dev", "review", "--worktree", "--impact", "--strict", "--json", code=1))
    actual = {(i["line"], i["code"]) for i in review["impact"]["issues"]}
    assert actual == expected == {(2, 2345)}, (actual, expected)
    api.write_text("export function f(n:number){}\nexport function g(n:string){}", encoding="utf8")
    (folder / "use.ts").write_text('import {f,g} from "./api";\nf("wrong");\ng("ok");\n', encoding="utf8")
    direct = json.loads(zw(folder, "dev", "review", "--worktree", "--impact", "--strict", "--json", code=1))
    actual = {(i["line"], i["code"]) for i in direct["impact"]["issues"]}
    assert direct["impact"]["directChecks"] == 1
    assert actual == compile_errors() - before == {(2, 2345)}
    print("Review: matched tsc for API-only and caller-only edits, suppressed the repaired site.")


def documents(folder):
    rows = [["series", "day", "value", "note"],
            ["组一", "2024-02-28", "1", 'quote "one", 2'],
            ["组一", "2024-02-29", "3", "a & b | c"],
            ["组二", "2024-03-01", "9", "<ok>"],
            ["组二", "2024-03-02", "11", "more\ntext"]]
    document = docx.Document()
    table = document.add_table(rows=len(rows), cols=len(rows[0]))
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            if c or r not in (2, 4):
                table.cell(r, c).text = value
    for r in (1, 3):
        table.cell(r, 0).merge(table.cell(r+1, 0))
    document.save(folder / "grid.docx")
    frame = pd.DataFrame(rows[1:], columns=rows[0])
    source = frame.to_html(index=False)
    (folder / "grid.html").write_text(source, encoding="utf8")
    html = pd.read_html(StringIO(source), flavor="lxml", converters={"value": str})[0]
    for name, expected in [("grid.docx", rows), ("grid.html", [list(html.columns), *html.values.tolist()])]:
        result = zw(folder, "doc", "tables", name, "--raw", "--fill-merged", "series")
        grid = list(csv.reader(StringIO(result, newline="")))
        assert grid == expected, (name, grid, expected)
        report = json.loads(zw(folder, "data", "analyze", "--stdin", "--group-by", "series",
                               "--metric", "value", "--json", stdin=result.encode()))
        direct = json.loads(zw(folder, "data", "analyze", name, "--table", "1", "--group-by", "series",
                               "--fill-merged", "series", "--metric", "value", "--json"))
        for field in ("grouping", "numericColumns", "quality", "distributions"):
            assert direct[field] == report[field], (name, field)
        means = {g["key"]: g["average"] for g in report["grouping"]["groups"]}
        assert means == frame.astype({"value": float}).groupby("series").value.mean().to_dict()
    print("Documents: 40 cells, two vertical merges, four group means across DOCX and HTML.")


def ruled_tables(folder):
    path = folder / "tables.pdf"
    pdf = Canvas(str(path))
    raw = [["series", "day", "value"], ["A", "2024-01-01", "3"],
           ["", "2024-01-03", "7"], ["B", "2024-01-22", "pending"]]
    expected, pages = [], []
    for page, scale in enumerate((1, 0.88, 1.16, 0.72), start=1):
        pdf.saveState()
        pdf.translate(31, 25)
        pdf.scale(scale, scale)
        for index in range(2):
            rows = [r.copy() for r in raw]
            style = [("GRID", (0, 0), (-1, -1), 0.5, colors.black)]
            if index == 0:
                style.append(("SPAN", (0, 1), (0, 2)))
            else:
                rows[-1] = ["Totals pending", "", "10"]
                style.append(("SPAN", (0, 3), (1, 3)))
            table = Table(rows, colWidths=[92, 140, 88], rowHeights=28)
            table.setStyle(TableStyle(style))
            table.wrapOn(pdf, 350, 200)
            table.drawOn(pdf, 25, 480 - index * 210)
            expected.append(rows)
            pages.append(page)
        pdf.restoreState()
        pdf.showPage()
    pdf.drawString(90, 720, "No table here")
    pdf.save()
    with pdfplumber.open(path) as doc:
        other = [[[value or "" for value in row] for row in grid]
                 for page in doc.pages for grid in page.extract_tables()]
    report = json.loads(zw(folder, "doc", "tables", path, "--json"))
    tables = report["tables"]
    actual = [[t["headers"], *t["rows"]] for t in tables]
    assert expected == other == actual, (expected, other, actual)
    assert [t["page"] for t in tables] == pages
    for i, t in enumerate(tables):
        assert len(t["spans"]) == 1
        assert t["spans"][0]["columnSpan" if i % 2 else "rowSpan"] == 2
    result = json.loads(zw(folder, "data", "analyze", path, "--table", "7", "--metric", "value",
                           "--group-by", "series", "--fill-merged", "series", "--trace", "--json"))
    assert result["grouping"]["groups"][0]["average"] == 5
    assert result["trace"]["items"][0]["location"] == {
        "kind": "table", "page": 4, "table": 7, "row": 4, "column": 3}
    # A filled header rectangle is decoration. Only the six narrow
    # rectangles form rules, in contrast to the stroked grids above.
    thin = folder / "filled.pdf"
    pdf = Canvas(str(thin))
    pdf.setFillColor(colors.lightgrey)
    pdf.rect(82, 660, 207, 50, fill=1, stroke=0)
    pdf.setFillColor(colors.black)
    for x in (82, 185, 288):
        pdf.rect(x, 610, 1, 100, fill=1, stroke=0)
    for y in (610, 660, 710):
        pdf.rect(82, y, 207, 1, fill=1, stroke=0)
    for i, value in enumerate(("id", "value", "item", "5")):
        pdf.drawString(94 + i % 2 * 103, 680 - 50 * (i // 2), value)
    pdf.save()
    report = json.loads(zw(folder, "doc", "tables", thin, "--json"))
    assert report["tableCount"] == 1
    assert report["tables"][0]["rows"] == [["item", "5"]]
    assert report["tables"][0]["headers"] == ["id", "value"]
    print("PDF: 96 cells across eight tables aligned with source and pdfplumber, eight spans and a page trace. Four more cells using filled rules.")


def aligned_reports(folder):
    path = folder / "aligned.pdf"
    pdf = Canvas(str(path))
    grid = [["bench", "day", "score", "label"]]
    for day, bench, value, count in [(1, "Fast", 80, 5), (1, "Slow", 10, 1),
                                        (2, "Fast", 90, 1), (2, "Slow", 20, 5)]:
        for _ in range(count):
            grid.append([bench, f"2025-02-0{day}", str(value), "ok"])
    grid.extend([["Fast", "", "44", "no date"], ["Slow", "2025-02-02", "", "no value"],
                 ["Fast", "2025-02-02", "pending", "retry"]])
    expected = []
    pages = []
    for align in ("drawString", "drawRightString", "drawCentredString"):
        for scale in (0.72, 1.0, 1.17):
            pdf.saveState()
            pdf.scale(scale, scale)
            pdf.drawString(45, 676, "Calibration")
            for i, row in enumerate(grid):
                for x, cell in zip((85, 211, 317, 426), row):
                    if cell:
                        getattr(pdf, align)(x, 610 - 21*i, cell)
            pdf.restoreState()
            pages.append(pdf.getPageNumber())
            expected.append(grid)
            pdf.showPage()
    for y in range(700, 400, -20):
        pdf.drawString(80, y, "A prose paragraph")
        pdf.drawString(260, y, "Second text column")
    pdf.showPage()
    pdf.save()
    default = json.loads(zw(folder, "doc", "tables", path, "--json"))
    assert default["tableCount"] == 0
    report = json.loads(zw(folder, "doc", "tables", path, "--borderless", "--json"))
    tables = report["tables"]
    assert [t["page"] for t in tables] == pages
    assert all(t.get("inferred") and not t["spans"] for t in tables)
    for i, table in enumerate(tables):
        assert [table["headers"], *table["rows"]] == expected[i], (i, table)
    result = json.loads(zw(folder, "data", "analyze", path, "--borderless", "--table", "5",
                           "--metric", "score", "--trend", "day", "--group-by", "bench",
                           "--trace", "--sequence", "--json"))
    frame = pd.DataFrame(grid[1:], columns=grid[0])
    frame.score = pd.to_numeric(frame.score, errors="coerce")
    usable = frame.dropna(subset=["score"]).query("day != ''")
    daily = usable.groupby("day").score.mean()
    groups = usable.groupby(["day", "bench"]).score.agg(["mean", "count"])
    first, last = (groups.loc[key] for key in daily.index)
    estimate = np.average(last["mean"], weights=first["count"])
    change = result["trend"]["byGroup"]
    assert change["reversal"] and (last["mean"] > first["mean"]).all() and daily.iloc[0] > daily.iloc[-1]
    assert isclose(change["fixedMixLastAverage"], estimate, abs_tol=1e-12)
    assert result["sequence"]["reason"] == "gaps"
    assert all(t["location"]["page"] == 5 for t in result["trace"]["items"])
    assert any(t["location"]["row"] == 16 and t["location"]["column"] == 3
               for t in result["trace"]["items"] if t["reason"] == "invalidNumber")
    paged = json.loads(zw(folder, "data", "analyze", path, "--borderless", "--table", "2-8",
                          "--metric", "score", "--group-by", "bench", "--trend", "day",
                          "--trace", "--json"))
    assert paged["quality"]["recordCount"] == 105
    assert paged["documentTable"]["segments"] == [
        dict(number=i, page=i, firstRecord=(i-2)*15+1, rowCount=15, inferred=True) for i in range(2, 9)]
    assert isclose(paged["trend"]["byGroup"]["fixedMixLastAverage"], estimate, abs_tol=1e-12)
    raw = zw(folder, "doc", "tables", path, "--table", "2-8", "--borderless", "--raw")
    assert list(csv.reader(StringIO(raw))) == [grid[0], *(grid[1:]*7)]
    traces = paged["trace"]["items"]
    assert traces and any(i["location"]["page"] >= 4 for i in traces)
    for item in traces:
        page, offset = divmod(item["record"]-1, 15)
        location = item["location"]
        assert location["page"] == location["table"] == page+2
        assert location["row"] == offset+2
        if item.get("column"):
            assert grid[0][location["column"]-1] == item["column"]
    print(f"Page join: 105 records, 424 CSV cells, {len(traces)} coordinates and fixed-mix estimate.")
    print("Aligned PDF: nine grids, 576 cells, three alignments, three scales, one prose control and pandas endpoint check.")


def sequences(folder):
    rng = np.random.default_rng(20261217)
    with localcontext() as ctx:
        ctx.prec = 100
        for i in range(24):
            # Integer coefficients with an exact common scale. In half
            # the cases, the offset is many orders above the variation.
            shift = [0, -250, 200, -6][i % 4]
            offset = 10**12 if i % 3 else 0
            series = [Decimal(int(n) + offset).scaleb(shift)
                      for n in rng.integers(-999, 999, size=11 + i * 7)]
            size = len(series)
            mean = sum(series) / size
            centered = [value - mean for value in series]
            spread = sum(v*v for v in centered)
            sd = (spread / (size - 1)).sqrt()
            lag = sum(x*y for x, y in zip(centered, centered[1:])) / spread
            source = "reading\n" + "\n".join(map(str, series))
            report = json.loads(zw(folder, "data", "analyze", "--stdin", "--metric", "reading",
                                   "--sequence", "--json", stdin=source.encode()))
            assert report["sequence"]["adjacentPairs"] == size-1
            assert isclose(report["numericColumns"][0]["average"], float(mean), rel_tol=1e-15)
            assert isclose(report["distributions"][0]["sampleStandardDeviation"], float(sd), rel_tol=1e-15)
            assert isclose(report["sequence"]["lag1"], float(lag), rel_tol=1e-15, abs_tol=1e-16)
    print("Sequences: 24 independent Decimal references across large offsets, signs and extreme scales.")


def correlations(folder):
    rng = np.random.default_rng(16403)
    with localcontext() as ctx:
        ctx.prec = 100
        cases = [(list(map(Decimal, ["0.4"]*3+["0.5"]+["0.6"]*4+["0.9"])), list(range(9))),
                 ([Decimal("1000000000000.00"+str(i)) for i in range(1, 5)], [4, 3, 2, 1])]
        for scale in (-250, -20, 0, 70, 225):
            for size in (17, 18, 19, 20):
                x = [Decimal(int(n)+10**12)*Decimal(10)**scale for n in rng.integers(-20, 21, size)]
                x[2] += Decimal(100)*Decimal(10)**scale
                cases.append((x, list(map(int, rng.integers(-7, 8, size)))))
        for x, y in cases:
            n = len(x)
            text = "x,y\n" + "".join(f"{a},{b}\n" for a, b in zip(x, y)) + "bad,9\n"
            report = json.loads(zw(folder, "data", "analyze", "--stdin", "--metric", "x",
                                   "--correlate", "y", "--trace", "--json", stdin=text.encode()))
            corr = report["correlation"]
            assert corr["pairs"] == n and corr["excluded"] == 1
            u, v = [a-sum(x)/n for a in x], [Decimal(b)-Decimal(sum(y))/n for b in y]
            ref = sum(a*b for a,b in zip(u, v))/(sum(a*a for a in u)*sum(b*b for b in v)).sqrt()
            assert isclose(float(ref), corr["coefficient"], rel_tol=1e-15, abs_tol=1e-16)
            # Object-dtype Decimal ranks can collapse very small differences.
            # Check the ordering against exact comparisons before using pandas.
            ranks = pd.DataFrame({"x": list(map(float, x)), "y": y}).rank(method="average")
            for key, data in (("x", x), ("y", y)):
                exact = [sum(b < a for b in data) + (sum(b == a for b in data)+1)/2 for a in data]
                assert exact == ranks[key].tolist()
            rho = ranks.x.corr(ranks.y)
            assert isclose(rho, corr["rankCoefficient"], abs_tol=1e-14)
            def quantile(p):
                i, rest = divmod((n-1)*p, 4)
                data = sorted(x)
                return (data[i]*(4-rest) + data[i+1]*rest)/4
            q1, median, q3 = map(quantile, (1, 2, 3))
            margin = (q3-q1)*Decimal("1.5")
            expected = [i for i,a in enumerate(x, 1) if a < q1-margin or a > q3+margin]
            observed = report["distributions"][0]
            assert observed["outlierRecords"] == expected[:10]
            assert observed["outlierCount"] == len(expected)
            assert [observed[k] for k in ("q1", "median", "q3")] == list(map(float, (q1, median, q3)))
        print(f"Paired analysis: {len(cases)} Decimal correlations, rank correlations, quartiles and fences.")


def spreadsheets(folder):
    rng = np.random.default_rng(20261216)
    for epoch in (WINDOWS_EPOCH, MAC_EPOCH):
        book = openpyxl.Workbook()
        book.epoch = epoch
        sheet = book.active
        rows = []
        for col, name in enumerate(("day", "group", "x", "y"), 3):
            sheet.cell(4, col, name)
        for n in range(144):
            day = date(2024, 2, 22) + timedelta(days=n % 16)
            x = int(rng.integers(-1000, 1000))
            y = 3*x + int(rng.integers(-700, 700))
            values = (day, str(n % 9), x, y)
            for col, value in enumerate(values, 3):
                sheet.cell(6 + n, col, value)
            rows.append(values)
        sheet.cell(151, 5, "bad")
        book.save(folder / "days.xlsx")
        report = json.loads(zw(folder, "data", "analyze", "days.xlsx", "--group-by", "group",
                               "--metric", "x", "--trend", "day", "--correlate", "y",
                               "--trace", "--json"))
        ref = pd.DataFrame(rows, columns=["day", "group", "x", "y"])
        for column, points in [("day", report["trend"]["points"]), ("group", report["grouping"]["groups"])]:
            expected = {str(k): v for k, v in ref.groupby(column).x.mean().items()}
            assert len(points) == len(expected)
            for item in points:
                assert isclose(item["average"], expected[item["key"]], abs_tol=1e-10)
        assert isclose(report["correlation"]["coefficient"], np.corrcoef(ref.x, ref.y)[0, 1], abs_tol=1e-12)
        assert any(t["location"] == {"kind": "sheet", "row": 151, "column": 5}
                   and t["reason"] == "invalidNumber" for t in report["trace"]["items"])
    print("Excel: 288 rows, 50 means, two correlations, both date systems and two physical row checks.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-reference-") as temp:
        for check in (documents, ruled_tables, aligned_reports, spreadsheets, sequences, correlations, python_callers, callers, committed_history):
            check(Path(temp))
