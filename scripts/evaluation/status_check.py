"""Optional local cross-checks for changed statuses. All files are generated."""
import argparse
import csv
from decimal import Decimal
import json
from pathlib import Path
import re
from statistics import median
from tempfile import TemporaryDirectory
import unicodedata

import openpyxl

from header_check import COUNT, pdf_file, word_file
from cli_runner import TSC, run, zw


def review(root):
    run(root, "git", "init", "-q")
    source, client = root / "state.ts", root / "client.ts"
    source.write_text('export type State="active"|"idle";\n')
    lines = ['import {State} from "./state";']
    for label in ["stale", "active", "idle"]:
        for op in ["==", "!=", "===", "!=="]:
            for expr in [f's{op}"{label}"', f'"{label}"{op}s']:
                lines.append(f'export function f{len(lines)}(s:State){{return {expr}}}')
        lines.append(f'export function f{len(lines)}(s:State){{switch(s){{case "{label}":return 1}}}}')
    client.write_text("\n".join(lines) + "\n")
    run(root, "git", "add", "--", source.name, client.name)

    def diagnostics():
        output = run(root, "node", TSC, "--noEmit", "--strict", "--skipLibCheck", "--pretty",
                     "false", "--target", "es2022", client.name, code=2)
        return {tuple(map(int, record)) for record in
                re.findall(r"client.ts\((\d+),(\d+)\): error TS(\d+)", output)}

    prior = diagnostics()
    source.write_text('export type State="ready"|"idle";\n')
    expected = diagnostics() - prior
    assert len(prior) == len(expected) == 9
    args = ("dev", "review", "--worktree", "--impact", "--strict", "--json")
    report = json.loads(zw(root, *args, code=1))
    issues = report["impact"]["issues"]
    assert not report["strictPassed"] and len(issues) == len(expected)
    assert {(i["line"], i["column"], i["code"]) for i in issues} == expected
    assert all(i["filePath"] == client.name and i["kind"] == "comparison" for i in issues)
    client.write_text(client.read_text().replace('"active"', '"ready"'))
    assert diagnostics() == prior and json.loads(zw(root, *args))["strictPassed"]
    print("Review matched tsc at nine new locations, retained nine old errors and accepted repairs.")


def guide(root):
    def word(c):
        category = unicodedata.category(c)
        return category[0] in "LMN" or category == "Pc" or c in "\u200c\u200d"

    chars = "a6_‐-⚡☕:.,≃“”/汉カß𐐀١‿\u20dd\u200c\u200d"
    samples = [a + "ＡｃＴＩＶＥ" + b for a in chars for b in chars]
    samples += ["inactive then active!", "active2 active3", "active", "yes active?"]
    expected = []
    for n, text in enumerate(samples, 1):
        line = unicodedata.normalize("NFKC", text).lower()
        if any(not word(line[m.start()-1] if m.start() else " ") and
               not word(line[m.end()] if m.end() < len(line) else " ")
               for m in re.finditer("active", line)):
            expected.append(n)
    path = root / "guide.txt"
    path.write_text("\r\n".join(samples), encoding="utf-8")
    args = ("doc", "search", path, "active", "--whole-word")
    matches = json.loads(zw(root, *args, "--json"))["matches"]
    stream = [json.loads(s) for s in zw(root, *args, "--jsonl").splitlines()]
    assert matches == [{"line": n, "text": samples[n-1]} for n in expected]
    assert [m["line"] for m in stream if m["type"] == "match"] == expected
    assert stream[0]["wholeWord"] and stream[-1]["matches"] == len(expected)
    print(f"Guide matched Unicode categories on {len(samples)} lines ({len(expected)} hits).")


def merged_labels(root):
    for generate, extension in [(word_file, "docx"), (pdf_file, "pdf")]:
        path = root / f"groups.{extension}"
        generate(path)
        pdf = extension == "pdf"
        for i in range(COUNT):
            args = ("data", "analyze", path, "--table", f"1-{COUNT}" if pdf else "1",
                    "--header-rows", "2", "--metric", "phase / end", "--trace",
                    "--json", "--where", f"series=G{i}")
            error = json.loads(zw(root, *args, code=1, error_output=True))
            assert error["error"]["code"] == "OPTION_VALUE_INVALID"
            result = json.loads(zw(root, *args, "--fill-merged", "series"))
            assert result["mergedCells"] == {
                "regions": COUNT, "filledRecords": COUNT, "filledColumn": "series",
                "first": {"table": 1, "row": 3, "column": 1, "rowSpan": 2, "columnSpan": 1}
            }
            scope = result["filter"]
            assert scope["matchedRecords"] == 2 and scope["inputRecords"] == COUNT * 2
            assert result["numericColumns"][0]["average"] == 10 + i
            rejected, = result["trace"]["items"]
            assert rejected["record"] == i * 2 + 2
            cell = rejected["location"]
            assert cell["column"] == 4 and cell["row"] == (4 if pdf else i * 2 + 4)
            if pdf:
                assert cell["page"] == i + 2 and cell["table"] == i + 1
        print(f"Verified {COUNT} merged {extension} labels and original source coordinates.")

    flat = root / "reference.csv"
    flat.write_text("label,run,n\nb,03,9\na,02,15\na,01,11\n", encoding="utf8")
    for shift in (0, 1, 5, 13, 27):
        book = openpyxl.Workbook()
        sheet = book.active
        rows = [("group", "run", "n"), ("a", "01", 11), ("", "02", 15), ("b", "03", 9)]
        for i, row in enumerate(rows):
            for j, value in enumerate(row):
                sheet.cell(shift + i + 1, shift + j + 1, value)
        sheet.merge_cells(start_row=shift + 2, end_row=shift + 3,
                          start_column=shift + 1, end_column=shift + 1)
        path = root / "groups.xlsx"
        book.save(path)
        args = ("data", "analyze", path, "--metric", "n", "--trace", "--json", "--where")
        error = json.loads(zw(root, *args, "group=a", code=1, error_output=True))["error"]
        assert error["code"] == "DATA_READ_FAILED" and f"row {shift + 2}" in error["why"]
        report = json.loads(zw(root, *args, "run=02"))
        assert report["filter"]["examples"][0]["location"]["row"] == shift + 3
        assert report["numericColumns"][0]["average"] == 15
        grouped = json.loads(zw(root, *args, "group=a", "--fill-merged", "group"))
        assert grouped["mergedCells"] == {
            "regions": 1, "filledRecords": 1, "filledColumn": "group",
            "first": {"row": shift + 2, "column": shift + 1, "rowSpan": 2, "columnSpan": 1}
        }
        assert grouped["numericColumns"][0]["average"] == (11 + 15) / 2
        assert [r["location"]["row"] for r in grouped["filter"]["examples"]] == [shift+2, shift+3]
        compared = zw(root, "data", "compare", flat, path, "--key", "label", "--key", "run",
                      "--map-column", "label=group", "--fill-merged", "label", "--strict", "--jsonl")
        start, end = map(json.loads, compared.splitlines())
        assert start["revision"]["mergedCells"] == grouped["mergedCells"]
        assert end["identical"] and end["counts"]["unchanged"] == 3
    print("Verified worksheet filters, source positions and mapped keys at five offsets.")


def measurements(root, size):
    columns = ["phase", "run", "ms"]
    states = ["active", "inactive", "ready", "pre_active", "ACTIVE"]
    def rows():
        for n in range(size):
            yield (states[n % 5], str(n % 7).zfill(3),
                   "pending" if n % 113 == 0 else str((n * 19) % 1001))

    text = root / "samples.csv"
    with text.open("w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(columns)
        writer.writerows(rows())
    paths = [text]
    if size <= 5000:
        ndjson = root / "samples.jsonl"
        ndjson.write_text("\n".join(json.dumps(dict(zip(columns, row))) for row in rows()))
        book = openpyxl.Workbook()
        book.active.append(columns)
        for row in rows():
            book.active.append(row)
        xlsx = root / "samples.xlsx"
        book.save(xlsx)
        paths.extend([ndjson, xlsx])

    with text.open(newline="") as fh:
        selected = [(i, r["ms"]) for i, r in enumerate(csv.DictReader(fh), 1)
                    if r["phase"] in {"active", "ready"} and r["run"] in {"002", "005"}]
    values = [Decimal(v) for _, v in selected if v.isnumeric()]
    rejected = [i for i, v in selected if not v.isnumeric()]
    assert rejected and values
    for path in paths:
        report = json.loads(zw(root, "data", "analyze", path, "--where", "phase=active",
                               "--where", "phase=ready", "--where=run=002", "--where", "run=005",
                               "--metric", "ms", "--trace", "--json"))
        scope = report["filter"]
        assert scope["inputRecords"] == size and scope["matchedRecords"] == len(selected)
        assert [e["record"] for e in scope["examples"]] == [n for n, _ in selected[:10]]
        offset = 0 if path.suffix == ".jsonl" else 1
        field = "row" if path.suffix == ".xlsx" else "start"
        for entry in scope["examples"] + report["trace"]["items"]:
            assert entry["location"][field] == entry["record"] + offset
        stats = report["numericColumns"][0]
        assert stats["count"] == len(values) and stats["nonNumericCount"] == len(rejected)
        assert abs(Decimal(str(stats["average"])) - sum(values) / len(values)) < Decimal("1e-10")
        assert report["distributions"][0]["invalidRecords"] == rejected[:10]
        assert report["distributions"][0]["median"] == median(values)
    print(f"Measurements matched decimal statistics and source rows for {len(selected)}/{size}"
          f" records in {', '.join(p.suffix for p in paths)}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-status-check-") as work:
        workspace = Path(work)
        review(workspace)
        guide(workspace)
        merged_labels(workspace)
        measurements(workspace, 4096)
        if args.stress:
            measurements(workspace, 250_000)
