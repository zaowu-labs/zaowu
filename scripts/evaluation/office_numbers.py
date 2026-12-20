"""Check saved decimal values independently of either Office parser in the CLI."""
from codecs import BOM_UTF16_BE
from decimal import Decimal
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile
import csv
import json
import random
import re

import docx
from docx.oxml import OxmlElement
import openpyxl

from cli_runner import zw

PART = "xl/worksheets/sheet1.xml"
PLACEHOLDER = b"<v>987654</v>"


def records():
    # Distinct source decimals collide in pairs after conversion to binary64.
    rng = random.Random(397)
    for power in (-260, -80, -5, 0, 5, 68, 222, 270):
        for _ in range(6):
            n = rng.randrange(10**19, 10**20)
            if rng.choice([True, False]):
                n = -n
            a, b = (f"{item}e{power}" for item in (n, n + 1))
            assert Decimal(a) != Decimal(b) and float(a) == float(b)
            yield a, b
    yield "9007199254740992", "9007199254740993"
    yield "0.1", "0.10000000000000001"
    yield "0", "-1e-500"
    yield "1e400", "2e400"


def workbook(root, name, values, big_endian=False):
    with ZipFile(root / "base.xlsx") as original, ZipFile(root / name, "w", ZIP_DEFLATED) as out:
        for entry in original.namelist():
            raw = original.read(entry)
            if entry == PART:
                assert raw.count(PLACEHOLDER) == len(values)
                it = iter(values)
                raw = re.sub(PLACEHOLDER, lambda _: f"<v>{next(it)}</v>".encode(), raw)
                if big_endian:
                    raw = BOM_UTF16_BE + raw.decode().encode("utf-16be")
                tree = ElementTree.fromstring(raw)
                stored = [c.findtext("{*}v") for c in tree.findall('.//{*}c[@t="n"]')]
                assert stored == [*values, "42"]
            out.writestr(entry, raw)


def check(root):
    baseline, changed = map(list, zip(*records()))
    book = openpyxl.Workbook()
    word = docx.Document()
    table = word.add_table(rows=0, cols=2)
    for i, number in enumerate(["reading", *changed, "42"]):
        key = f"R\u2011{i}" if i else "id"
        book.active.append([key, 987654 if 1 <= i <= len(changed) else (42 if i else number)])
        label, value = table.add_row().cells
        if i:
            run = label.paragraphs[0].add_run("R")
            run._r.append(OxmlElement("w:noBreakHyphen"))
            run.add_text(str(i))
        else:
            label.text = key
        value.text = number
    book.save(root / "base.xlsx")
    word.save(root / "reference.docx")
    workbook(root, "old.xlsx", baseline)
    workbook(root, "new.xlsx", changed, big_endian=True)
    original = (root / "new.xlsx").read_bytes()
    result = zw(root, "data", "compare", "old.xlsx", "new.xlsx", "--key", "id",
                "--strict", "--jsonl", code=1)
    _, *rows, end = map(json.loads, result.splitlines())
    assert end["counts"]["changed"] == len(rows) == len(changed)
    assert end["counts"]["unchanged"] == 1 and not end["strictPassed"]
    for n, (before, after, row) in enumerate(zip(baseline, changed, rows), 2):
        assert row["before"]["location"]["row"] == row["after"]["location"]["row"] == n
        cell, = row["cells"]
        assert (Decimal(cell["before"]), Decimal(cell["after"])) == (Decimal(before), Decimal(after))
    saved = zw(root, "data", "clean", "new.xlsx", "--raw")
    assert list(csv.reader(StringIO(saved)))[1:] == [
        [f"R\u2011{i}", v] for i, v in enumerate([*changed, "42"], 1)]
    result = json.loads(zw(root, "data", "compare", "reference.docx", "new.xlsx",
                           "--table", "1", "--key", "id", "--strict", "--json"))
    assert result["identical"] and result["counts"]["unchanged"] == len(changed) + 1
    for name, flags in [("reference.docx", ["--table", "1"]), ("new.xlsx", [])]:
        report = json.loads(zw(root, "data", "analyze", name, *flags, "--metric", "reading",
                               "--trace", "--json"))
        numeric, = report["numericColumns"]
        assert numeric["count"] == 1 and numeric["average"] == 42
        assert report["precisionExcludedByColumn"] == {"reading": len(changed)}
        items = report["trace"]["items"]
        assert items and all(item["reason"] == "precision" for item in items)
    workbook(root, "bad.xlsx", [*changed[:-1], "6.0bad"])
    bad = json.loads(zw(root, "data", "compare", "new.xlsx", "bad.xlsx", "--key", "id",
                        "--jsonl", code=1, error_output=True))
    assert bad["error"]["code"] == "DATA_READ_FAILED" and f"!B{len(changed)+1}" in bad["error"]["why"]
    assert "bad.xlsx" in bad["error"]["why"] and "6.0bad" not in bad["error"]["why"]
    assert (root / "new.xlsx").read_bytes() == original
    print(f"Verified {len(rows)} changed decimal pairs, a stable control, Word identifiers, "
          "CSV spelling, statistics, row locations and refusal before streaming.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-stored-") as folder:
        check(Path(folder))
