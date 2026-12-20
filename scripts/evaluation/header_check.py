"""Independent spreadsheet, Word and paginated PDF table projections. Use the same readers as reference_check."""
import csv
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import docx
import openpyxl
import pdfplumber
from reportlab.lib import colors
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle

from cli_runner import zw

HEADERS = ["series", "run", "phase / start", "phase / end"]
LABELS = [["series", "run", "phase", ""], ["", "", "start", "end"]]
MERGES = [(0, 0, 0, 1), (1, 0, 1, 1), (2, 0, 3, 0)]
COUNT = 8


def records(i):
    return [[f"G{i}", "01", str(i+1), str(10+i)], ["", "02", str(i+2), "pending"]]


def word_file(path):
    doc = docx.Document()
    table = doc.add_table(rows=2+COUNT*2, cols=4)
    vertical = [(0, i*2+2, 0, i*2+3) for i in range(COUNT)]
    for x, y, u, v in MERGES + vertical:
        table.cell(y, x).merge(table.cell(v, u))
    grid = LABELS + [row for i in range(COUNT) for row in records(i)]
    for i, row in enumerate(grid):
        for j, text in enumerate(row):
            if text:
                table.cell(i, j).text = text
    doc.save(path)


def pdf_file(path):
    canvas = Canvas(str(path))
    canvas.drawString(50, 620, "Generated trials")
    canvas.showPage()
    for i in range(COUNT):
        table = Table(LABELS + records(i), colWidths=[96]*4, rowHeights=32)
        commands = [("GRID", (0, 0), (-1, -1), 0.75, colors.black)]
        commands.extend(("SPAN", (x, y), (u, v)) for x, y, u, v in MERGES + [(0, 2, 0, 3)])
        table.setStyle(TableStyle(commands))
        table.wrapOn(canvas, 500, 600)
        table.drawOn(canvas, 60, 490)
        canvas.showPage()
    canvas.save()
    with pdfplumber.open(path) as reader:
        for i, page in enumerate(reader.pages[1:]):
            grid = [[cell or "" for cell in row] for row in page.extract_table()]
            assert grid == LABELS + records(i), (i, grid)


def verify_stale_range(root, path, row, keys):
    # Keep every cell. Simulate an exporter that forgot to update its dimensions.
    stale = root / "stale.xlsx"
    rectangle = f'AA4:AD{row}'
    with ZipFile(path) as original, ZipFile(stale, "w") as saved:
        for item in original.infolist():
            content = original.read(item)
            if item.filename == "xl/worksheets/sheet1.xml":
                dimension = f'<dimension ref="{rectangle}"'.encode()
                assert content.count(dimension) == 1
                content = content.replace(dimension, f'<dimension ref="AA4:AD{row-1}"'.encode())
            saved.writestr(item, content)
    args = ["data", "compare", path, stale, "--header-rows", "2",
            "--against-header-rows", "2", *keys, "--jsonl"]
    error = zw(root, *args, code=1, error_output=True)
    assert "DATA_READ_FAILED" in error and "revision" in error and f"Grouped!AB{row}" in error, error
    destination = root / "partial.csv"
    rejected = json.loads(zw(root, "data", "clean", stale, "--header-rows", "2",
                             "--output", destination, "--yes", "--json", code=1, error_output=True))
    assert rejected["error"]["code"] == "DATA_READ_FAILED" and not destination.exists()
    print("Rejected a stale worksheet range before streaming or writing a partial export.")


def verify_workbook(root, word, pdf, expected):
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = "Grouped"
    for i, cells in enumerate(LABELS, 4):
        for j, value in enumerate(cells, 27):
            if value:
                sheet.cell(i, j, value)
    for x, y, u, v in MERGES:
        sheet.merge_cells(start_row=y+4, start_column=x+27, end_row=v+4, end_column=u+27)
    for i in range(COUNT):
        top = 6+i*3
        for record, row in zip(records(i), (top, top+2)):
            for column, cell in enumerate(record, 27):
                if cell:
                    sheet.cell(row, column, cell)
        sheet.merge_cells(start_row=top, end_row=top+2, start_column=27, end_column=27)
    path = root / "grouped.xlsx"
    book.save(path)
    selected = ["--header-rows", "2", "--sheet", "Grouped"]
    info = json.loads(zw(root, "data", "inspect", path, *selected, "--json"))
    assert info["headerGrid"] == LABELS and info["columns"] == HEADERS
    assert info["rowCount"] == 2 * COUNT
    keys = ["--fill-merged", "series", "--key", "series", "--key", "run", "--strict"]
    args = ["data", "compare", path, pdf, *selected, "--against-table", f"1-{COUNT}",
            "--against-header-rows", "2", *keys]
    assert json.loads(zw(root, *args, "--json"))["identical"]
    reverse = ["data", "compare", word, path, "--table", "1", "--header-rows", "2",
               "--against-header-rows", "2", *keys]
    assert json.loads(zw(root, *reverse, "--json"))["identical"]
    raw = zw(root, "data", "clean", path, *selected, "--raw")
    original = [HEADERS] + [r for i in range(COUNT) for r in records(i)]
    assert list(csv.reader(StringIO(raw))) == original
    assert [[row[0] or original[i-1][0], *row[1:]] for i, row in enumerate(original)] == expected
    out = root / "clean.csv"
    preview = ["data", "clean", path, "--output", out, "--json"]
    plan = json.loads(zw(root, *preview, *selected))
    assert not out.exists() and plan["removedEmptyRows"] == COUNT
    assert "header-rows:2" in plan["operationPlan"]["subjects"]
    confirm = ["--yes", "--plan-fingerprint", plan["operationPlan"]["fingerprint"]]
    wrong = zw(root, *preview, *confirm, code=1, error_output=True)
    assert json.loads(wrong)["error"]["code"] == "OPERATION_PLAN_MISMATCH" and not out.exists()
    assert json.loads(zw(root, *preview, *selected, *confirm))["wroteFile"]
    assert out.read_bytes() == raw.encode()
    row = 8+3*(COUNT-1)
    verify_stale_range(root, path, row, keys)
    trace = ["data", "analyze", path, *selected, "--metric", HEADERS[-1], "--trace"]
    exceptions = json.loads(zw(root, *trace, "--json"))["trace"]["items"]
    assert [item["location"] for item in exceptions] == [
        dict(kind="sheet", row=8+i*3, column=30) for i in range(COUNT)]
    assert f"AD{row}" in zw(root, *trace)
    sheet.cell(row, 30).value = "checked"
    book.save(path)
    changes = [json.loads(line) for line in zw(root, *args, "--jsonl", code=1).splitlines()]
    assert len(changes) == 3 and changes[1]["key"] == [f"G{COUNT-1}", "02"]
    assert changes[1]["before"]["location"] == dict(kind="sheet", row=row)
    assert changes[1]["after"]["location"] == dict(kind="table", page=COUNT+1, table=COUNT, row=4)
    assert changes[1]["cells"][0]["beforeColumn"] == 30
    assert changes[1]["cells"][0]["afterColumn"] == 4
    print(f"Matched independently generated Excel, Word and PDF headings, {COUNT*2} records, "
          f"confirmed export and AD{row} to PDF page {COUNT+1}, row 4.")


def verify(root):
    pdf, word = root / "trials.pdf", root / "trials.docx"
    word_file(word)
    pdf_file(pdf)
    expected = [HEADERS] + [[f"G{i}", *row[1:]] for i in range(COUNT) for row in records(i)]
    for path, selection in [(word, "1"), (pdf, f"1-{COUNT}")]:
        options = ["--table", selection, "--header-rows", "2"]
        raw = zw(root, "doc", "tables", path, *options, "--json")
        for t in json.loads(raw)["tables"]:
            assert t["headerGrid"] == LABELS and t["headers"] == HEADERS
        fill = ["--fill-merged", "series"]
        exported = zw(root, "doc", "tables", path, *options, "--raw", *fill)
        assert list(csv.reader(StringIO(exported))) == expected
        report = json.loads(zw(root, "data", "analyze", path, *options, "--metric", HEADERS[-1],
                               "--group-by", "series", *fill, "--trace", "--json"))
        assert report["documentTable"]["headerRows"] == 2
        assert [g["average"] for g in report["grouping"]["groups"]] == list(range(10, 10+COUNT))
        for i, item in enumerate(report["trace"]["items"]):
            pos = item["location"]
            assert pos["row"] == (4 if path == pdf else i*2+4)
            assert pos["column"] == 4 and item["record"] == i*2+2
            if path == pdf:
                assert pos["page"] == i+2 and pos["table"] == i+1
        assert len(report["trace"]["items"]) == COUNT
    args = ["data", "compare", word, pdf, "--table", "1", "--header-rows", "2",
            "--against-table", f"1-{COUNT}", "--against-header-rows", "2",
            "--fill-merged", "series", "--key", "series", "--key", "run", "--strict"]
    assert json.loads(zw(root, *args, "--json"))["identical"]
    verify_workbook(root, word, pdf, expected)
    update = docx.Document(word)
    update.tables[0].cell(2*COUNT+1, 3).text = "checked"
    update.save(word)
    events = [json.loads(line) for line in zw(root, *args, "--jsonl", code=1).splitlines()]
    assert len(events) == 3
    assert events[1]["key"] == [f"G{COUNT-1}", "02"]
    assert events[1]["before"]["location"]["row"] == 2*COUNT+2
    assert events[1]["after"]["location"] == dict(kind="table", page=COUNT+1, table=COUNT, row=4)
    assert events[1]["cells"][0]["column"] == HEADERS[-1]
    print(f"Verified {COUNT} PDF tables and one Word table, both exports, {2*COUNT} traces, "
          "and the changed cell on the last page.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-headings-") as folder:
        verify(Path(folder))
