"""Compare independent Word and Excel producers with the strict CLI reader."""
import argparse
from codecs import BOM_UTF16_BE
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile

import docx
import openpyxl

from cli_runner import zw

PARTS = {"docx": "word/document.xml", "xlsx": "xl/worksheets/sheet1.xml"}
FORMATS = ("utf-8", "utf-16le", "utf-16be")
IDENTIFIER = "测量🌟�"


def sources(root):
    grid = [["id", "reading"], ["SOURCE_ID", "42"]]
    sheet = openpyxl.Workbook()
    document = docx.Document()
    table = document.add_table(rows=2, cols=2)
    for row, values in enumerate(grid):
        sheet.active.append(values)
        for col, text in enumerate(values):
            table.cell(row, col).text = text
    sheet.save(root / "source.xlsx")
    document.save(root / "source.docx")


def encode(part, variant):
    body = part.split(b"?>", 1)[-1].lstrip()
    assert body.count(b"SOURCE_ID") == 1
    if variant in FORMATS:
        declaration = "UTF-8" if variant == "utf-8" else "UTF-16"
        header = f'\ufeff<?xml version="1.0" encoding="{declaration}"?>'
        result = (header + body.decode().replace("SOURCE_ID", IDENTIFIER)).encode(variant)
        tree = ElementTree.fromstring(result)
        assert IDENTIFIER in "".join(tree.itertext())
        return result
    if variant == "conflict":
        result = b'<?xml version="1.0" encoding="UTF-16"?>' + body
    else:
        replacement = {
            "bad1": b"a\xffb", "bad2": b"a\xfeb", "nul": b"a\0b",
            "control": b"a\x0bb", "nonchar": "a\uffffb".encode(),
        }[variant]
        result = body.replace(b"SOURCE_ID", replacement)
    try:
        ElementTree.fromstring(result)
    except ElementTree.ParseError:
        return result
    raise AssertionError("Independent XML reader accepted damaged input")


def variants(root, ext):
    for variant in (*FORMATS, "bad1", "bad2", "nul", "control", "nonchar", "conflict"):
        path = root / f"{variant}.{ext}"
        with ZipFile(root / f"source.{ext}") as src, ZipFile(path, "w") as out:
            for part in src.infolist():
                raw = src.read(part)
                if part.filename == PARTS[ext]:
                    raw = encode(raw, variant)
                out.writestr(part, raw)
        yield variant, path


def verify(root):
    sources(root)
    for ext in PARTS:
        word = ext == "docx"
        read = ["doc", "tables"] if word else ["data", "sample"]
        expected = "DOCUMENT_READ_FAILED" if word else "DATA_READ_FAILED"
        for variant, path in variants(root, ext):
            before = path.read_bytes()
            if variant in FORMATS:
                result = json.loads(zw(root, *read, path, "--json"))
                value = result["tables"][0]["rows"][0][0] if word else result["rows"][0]["id"]
                assert value == IDENTIFIER
            else:
                result = json.loads(zw(root, *read, path, "--json", code=1, error_output=True))
                assert result["error"]["code"] == expected
            assert before == path.read_bytes()
        flags = ["--table", "1", "--against-table", "1"] if word else []
        for first in ("bad1", "utf-8"):
            error = zw(root, "data", "compare", f"{first}.{ext}", f"bad2.{ext}",
                       *flags, "--key", "id", "--jsonl", "--strict", code=1, error_output=True)
            message = json.loads(error)["error"]
            damaged = ("bad2" if first == "utf-8" else "bad1") + "." + ext
            assert message["code"] == expected and damaged in message["why"], message
            assert PARTS[ext] in message["why"] and IDENTIFIER not in error
    for left in FORMATS:
        for right in FORMATS:
            report = json.loads(zw(root, "data", "compare", left + ".docx", right + ".xlsx",
                                   "--table", "1", "--key", "id", "--strict", "--json"))
            assert report["identical"] and report["counts"]["unchanged"] == 1
    error = zw(root, "data", "clean", "bad1.xlsx", "--output", "partial.csv",
               "--yes", "--json", code=1, error_output=True)
    assert "DATA_READ_FAILED" in error and not (root / "partial.csv").exists()
    print("Matched 9 Word/Excel encoding pairs. Rejected 12 damaged inputs, "
          "4 partial streams and a partial export. Source bytes preserved.")


def large_sheet(root, name, variant):
    with ZipFile(root / "large.xlsx") as original, ZipFile(root / name, "w", ZIP_DEFLATED) as out:
        for entry in original.namelist():
            raw = original.read(entry)
            if entry == PARTS["xlsx"]:
                body = raw.split(b"?>", 1)[-1].decode("utf8")
                raw = BOM_UTF16_BE + body.encode("utf-16be")
                if variant == "valid":
                    assert ElementTree.fromstring(raw).tag.endswith("}worksheet")
                if variant == "truncated":
                    raw = raw[:-1]
                if variant == "growth":
                    # A repeated CJK comment changes the encoded size without
                    # adding cells, records or an oversized Excel cell value.
                    comment = "<!--" + "测" * 22_500_000 + "-->"
                    raw += comment.encode("utf-16be")
                    assert len(raw) < 64 * 1024**2 < len(comment.encode("utf8"))
            out.writestr(entry, raw)


def stress(root):
    book = openpyxl.Workbook(write_only=True)
    sheet = book.create_sheet("测试")
    sheet.append(["id", "reading"])
    for index in range(1, 30_001):
        sheet.append([f"L{index:06}", index])
    book.save(root / "large.xlsx")
    large_sheet(root, "big-endian.xlsx", "valid")
    report = json.loads(zw(root, "data", "compare", "large.xlsx", "big-endian.xlsx",
                           "--key", "id", "--strict", "--json"))
    assert report["identical"] and report["counts"]["unchanged"] == 30_000
    for variant, code in [("truncated", "DATA_READ_FAILED"), ("growth", "DATA_INPUT_TOO_LARGE")]:
        name = f"{variant}.xlsx"
        large_sheet(root, name, variant)
        result = zw(root, "data", "sample", name, "--rows", "1", "--json", code=1, error_output=True)
        assert json.loads(result)["error"]["code"] == code
    print("Matched 30,000 rows. Rejected a truncated final code unit and "
          "UTF-8 expansion above 64 MiB before a one-row sample.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-office-") as folder:
        verify(Path(folder))
        if args.stress:
            stress(Path(folder))
