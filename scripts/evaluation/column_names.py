"""Check column identity by physical position through several independent producers."""
import csv
import io
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory

from docx import Document
from openpyxl import Workbook

from cli_runner import zw


def verify(root):
    rng = random.Random(920)
    headers = [item for n in range(14) for item in
               (f"x{n}", f"x{n}", f"x{n}_2", f"x{n}_3", f"x{n}_5", f" x{n} ")]
    headers.extend(["", " ", "样例", "样例", "样例_2", "toString", "__proto__", "constructor"])
    rng.shuffle(headers)
    for index, header in enumerate(headers.copy(), 1):
        if not header.strip():
            headers.extend([f"column_{index}", f"column_{index}_2"])
    # Numbers are unique across the entire source. Check the assigned name
    # against its original position without recreating the suffix algorithm.
    values = [str(i) for i in range(1, len(headers)+1)]
    for ext, delim in [("csv", ","), ("tsv", "\t")]:
        with (root / f"source.{ext}").open("w", encoding="utf-16", newline="") as dest:
            csv.writer(dest, delimiter=delim).writerows([headers, values])
    wb = Workbook()
    for row, fields in enumerate((headers, values), 4):
        for col, text in enumerate(fields, 27):
            wb.active.cell(row, col, text)
    wb.save(root / "source.xlsx")
    results = []
    for ext in ("csv", "tsv", "xlsx"):
        file = "source." + ext
        offset = 26 if ext == "xlsx" else 0
        sample = json.loads(zw(root, "data", "sample", file, "--json"))
        names = sample["columns"]
        row, = sample["rows"]
        assert len(set(names)) == len(headers)
        assert [row[name] for name in names] == values
        for header in set(headers):
            if header and header == header.strip():
                assert row[header] == values[headers.index(header)], header
        repairs = sample["headerAdjustments"]
        changed = [i for i, (raw, name) in enumerate(zip(headers, names), 1)
                   if raw.strip() != name]
        assert [r["column"] - offset for r in repairs] == changed
        for edit in repairs:
            pos = edit["column"] - offset - 1
            assert edit["name"] == names[pos]
            if edit["reason"] == "blank":
                assert not headers[pos].strip()
            else:
                kept = edit["keptColumn"] - offset - 1
                assert headers[kept] == headers[pos].strip() == edit["original"]
        cleaned = zw(root, "data", "clean", file, "--raw")
        table = list(csv.reader(io.StringIO(cleaned), delimiter="\t" if ext == "tsv" else ","))
        assert table == [names, values]
        results.append(table)
    assert results[0] == results[1] == results[2]
    print(f"Verified {len(headers)} physical columns and {len(changed)} assignments per input "
          "in UTF-16 CSV and TSV and offset XLSX, including export parity.")


def word_table(root):
    doc = Document()
    table = doc.add_table(rows=3, cols=4)
    grid = [["id", "ms", "ms", "ms_2"], ["a", "1", "900", "12"], ["b", "2", "800", "14"]]
    for row, values in zip(table.rows, grid):
        for cell, text in zip(row.cells, values):
            cell.text = text
    doc.save(root / "source.docx")
    args = ["source.docx", "--table", "1"]
    preview = zw(root, "doc", "tables", *args)
    assert "Column 3 repeats column 2" in preview
    error = json.loads(zw(root, "data", "analyze", *args, "--metric", "ms_2",
                          "--json", code=1, error_output=True))["error"]
    assert error["code"] == "OPTION_VALUE_INVALID" and "column 3 repeats column 2" in error["why"]
    exported = zw(root, "doc", "tables", *args, "--raw")
    assert list(csv.reader(io.StringIO(exported))) == grid
    stats = json.loads(zw(root, "data", "analyze", "--stdin", "--metric", "ms_2",
                          "--json", stdin=exported.encode()))
    assert stats["numericColumns"][0]["average"] == 13
    assert stats["headerAdjustments"][0]["name"] == "ms_3"
    print("Verified Word preview, direct refusal, raw CSV and literal metric after piping.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-conflicts-") as folder:
        verify(Path(folder))
        word_table(Path(folder))
