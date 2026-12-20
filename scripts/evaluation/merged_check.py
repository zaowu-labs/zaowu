"""Optional offline checks with Word and Excel writers independent of the CLI."""
import hashlib
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory

import docx
import openpyxl

from cli_runner import zw


def make_pair(word, book):
    document = docx.Document()
    table = document.add_table(rows=1, cols=3)
    for cell, header in zip(table.rows[0].cells, ("series", "run", "score")):
        cell.text = header
    groups = [f"G{i:02}" for i in range(40)]
    runs = ["01", "02", "03"]
    values = {}
    for i, group in enumerate(groups):
        block = []
        for j, run in enumerate(runs):
            row = table.add_row().cells
            score = i * 3 + j + 1
            if j == 0:
                row[0].text = group
            row[1].text = run
            row[2].text = str(score)
            values[group, run] = (score, score + 1)
            block.append(row)
        block[0][0].merge(block[2][0])
    document.save(word)

    workbook = openpyxl.Workbook()
    sheet = workbook.create_sheet("Results")
    rng = random.Random(173)
    line = 7
    for x, name in enumerate(("score", "team", "run"), 27):
        sheet.cell(line, x, name)
    positions = {}
    rng.shuffle(groups)
    for group in groups:
        first = line + 1
        rng.shuffle(runs)
        for j, run in enumerate(runs):
            line += 2 if j == 1 else 1
            sheet.cell(line, 27, values[group, run][0])
            if j == 0:
                sheet.cell(line, 28, group)
            sheet.cell(line, 29, run)
            positions[group, run] = line
        sheet.merge_cells(start_row=first, end_row=line, start_column=28, end_column=28)
    workbook.save(book)
    return workbook, values, positions


def digest(*paths):
    return [hashlib.sha256(path.read_bytes()).digest() for path in paths]


def compare_pair(root):
    word, book = root / "trials.docx", root / "snapshot.xlsx"
    workbook, values, positions = make_pair(word, book)

    def compare(code):
        original = digest(word, book)
        out = zw(root, "data", "compare", word, book, "--table", "1", "--against-sheet", "Results",
                 "--map-column", "series=team", "--key", "series", "--key", "run",
                 "--fill-merged", "series", "--strict", "--jsonl", code=code)
        assert original == digest(word, book)
        events = list(map(json.loads, out.splitlines()))
        for side in ("baseline", "revision"):
            source = events[0][side]
            assert source["records"] == 120
            assert source["mergedCells"]["regions"] == 40
            assert source["mergedCells"]["filledRecords"] == 80
        return events

    _, end = compare(0)
    assert end["identical"] and end["counts"]["unchanged"] == 120
    key = ("G27", "03")
    score, before = values[key]
    after = positions[key]
    workbook["Results"].cell(after, 27, score + 7)
    workbook.save(book)
    _, change, end = compare(1)
    assert change["key"] == list(key)
    assert change["before"]["location"]["row"] == before
    assert change["after"]["location"]["row"] == after
    assert change["cells"] == [{"column": "score", "beforeColumn": 3, "afterColumn": 27,
                                "before": str(score), "after": str(score + 7)}]
    assert end["counts"]["changed"] == end["counts"]["changedCells"] == 1
    assert end["counts"]["unchanged"] == 119
    print(f"Matched 120 shuffled records. Located the single edit at Word row {before}, "
          f"column 3 and worksheet row {after}, column 27.")


def expansion_limit(root):
    sheet, page = root / "limit.xlsx", root / "limit.html"
    for length in (10000, 10001):
        text = "g" * length
        workbook = openpyxl.Workbook()
        data = workbook.active
        data.append(("team", "score"))
        for row in range(1, 202):
            data.append((text if row == 1 else None, row))
        data.merge_cells("A2:A202")
        workbook.save(sheet)
        body = "".join(f"<tr><td>{i}" for i in range(2, 202))
        page.write_text('<table><tr><th>team<th>score<tr><td rowspan="201">' + text +
                        '<td>1' + body + '</table>', encoding="utf8")
        for source, flags, error in [(sheet, [], "DATA_INPUT_TOO_LARGE"),
                                     (page, ["--table", "1"], "DOCUMENT_INPUT_TOO_LARGE")]:
            original = digest(source)
            excess = length > 10000
            raw = zw(root, "data", "analyze", source, *flags, "--metric", "score",
                     "--group-by", "team", "--fill-merged", "team", "--json",
                     code=int(excess), error_output=excess)
            assert original == digest(source)
            result = json.loads(raw)
            if excess:
                assert result["error"]["code"] == error
            else:
                assert result["mergedCells"]["filledRecords"] == 200
                assert result["grouping"]["groups"][0]["count"] == 201
                assert result["grouping"]["groups"][0]["average"] == 101
    print("HTML and XLSX accepted 2,000,000 copied characters and refused 2,000,200.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-shared-") as folder:
        compare_pair(Path(folder))
        expansion_limit(Path(folder))
