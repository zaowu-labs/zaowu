"""Verify weighted populations and original positions across independent table writers."""
from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import docx
import openpyxl
import pdfplumber
from reportlab.lib import colors
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle

from cli_runner import zw

HEADERS = ["day", "bench", "score", "samples", "phase"]
ROWS = [
    ["2025-01-01", "old", 99, 100, "old"],
    ["2025-02-01", "Fast", 80, 5, "new"],
    ["2025-02-01", "Slow", 10, 1, "new"],
    ["2025-02-02", "Fast", 90, 1, "new"],
    ["2025-02-02", "Slow", 20, 5, "new"],
    ["2025-02-03", "Slow", 90, 0, "new"],
]
OPTIONS = ("--metric", "score", "--weight", "samples", "--trend", "day",
           "--group-by", "bench", "--where", "phase=new", "--trace", "--json")


def verify(root, path, expected, *selector):
    result = json.loads(zw(root, "data", "analyze", path, *selector, *OPTIONS))
    weighted, trend = result["weighted"], result["trend"]
    assert result["filter"]["matchedRecords"] == 5
    assert weighted["weightSum"] == 12 and weighted["average"] == 50
    assert weighted["excludedRecords"] == [6] and weighted["exclusions"]["zeroWeight"] == 1
    assert [(p["key"], p["average"], p["weightSum"]) for p in trend["points"]] == [
        ("2025-02-01", 410/6, 6), ("2025-02-02", 190/6, 6)]
    assert trend["direction"] == "down" and trend["rowDirection"] == "up"
    assert trend["byGroup"]["effects"] == {"withinGroups": 10, "mix": -140/3}
    assert result["trace"]["items"] == [
        {"record": 6, "location": expected, "column": "samples", "reason": "zeroWeight"}
    ], result["trace"]


def worksheets(root):
    path = root / "readings.xlsx"
    for epoch in (openpyxl.utils.datetime.WINDOWS_EPOCH, openpyxl.utils.datetime.MAC_EPOCH):
        book = openpyxl.Workbook()
        book.epoch = epoch
        sheet = book.create_sheet("Trials")
        for i, row in enumerate([HEADERS, *ROWS], 4):
            for j, cell in enumerate(row, 3):
                value = date.fromisoformat(cell) if i > 4 and j == 3 else cell
                sheet.cell(i, j, value)
        book.save(path)
        verify(root, path, {"kind": "sheet", "row": 10, "column": 6}, "--sheet", "Trials")
        sheet.merge_cells("F6:F7")
        book.save(path)
        error = json.loads(zw(root, "data", "analyze", path, "--sheet", "Trials", *OPTIONS,
                              code=1, error_output=True))
        assert error["error"]["code"] == "DATA_READ_FAILED" and "row 6" in error["error"]["why"]
    print("Verified both Excel calendars at C4, original row 10 and rejection of merged weights.")


def documents(root):
    word, pdf = root / "batches.docx", root / "batches.pdf"
    document = docx.Document()
    grid = document.add_table(rows=len(ROWS)+1, cols=len(HEADERS))
    for i, row in enumerate([HEADERS, *ROWS]):
        for j, value in enumerate(row):
            grid.cell(i, j).text = str(value)
    document.save(word)
    verify(root, word, {"kind": "table", "table": 1, "row": 7, "column": 4}, "--table", "1")
    grid.cell(2, 3).merge(grid.cell(3, 3))
    document.save(word)
    error = json.loads(zw(root, "data", "analyze", word, "--table", "1", *OPTIONS,
                          code=1, error_output=True))
    assert error["error"]["code"] == "OPTION_VALUE_INVALID" and "unmerged" in error["error"]["fix"]

    canvas = Canvas(str(pdf))
    for page in range(2):
        rows = [HEADERS, *ROWS[page*3:page*3+3]]
        table = Table(rows, colWidths=[90]*5, rowHeights=28)
        table.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), .75, colors.black)]))
        table.wrapOn(canvas, 520, 600)
        table.drawOn(canvas, 55, 490)
        canvas.showPage()
    canvas.save()
    with pdfplumber.open(pdf) as reader:
        for i, page in enumerate(reader.pages):
            assert page.extract_table() == [HEADERS, *[list(map(str, row)) for row in ROWS[i*3:i*3+3]]]
    verify(root, pdf, {"kind": "table", "table": 2, "row": 4, "column": 4, "page": 2},
           "--table", "1-2")
    print("Verified Word and two PDF pages, rejected merged Word weights and checked the traced cells.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-weighted-docs-") as folder:
        worksheets(Path(folder))
        documents(Path(folder))
