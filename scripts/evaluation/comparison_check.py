"""Independent generated cross-format version comparisons. No external services."""
import argparse
import csv
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory

import docx
import openpyxl
from reportlab.lib import colors
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle

from cli_runner import zw


def save(folder, version, columns, rows):
    grid = [columns] + [[row[key] for key in columns] for row in rows]
    files = {}
    for ext, delimiter in (("csv", ","), ("tsv", "\t")):
        path = folder / f"{version}.{ext}"
        with path.open("w", encoding="utf8", newline="") as stream:
            csv.writer(stream, delimiter=delimiter).writerows(grid)
        files[ext] = (path, None)
    path = folder / f"{version}.json"
    path.write_text(json.dumps([dict(zip(columns, row)) for row in grid[1:]]), encoding="utf8")
    files["json"] = (path, None)
    path = folder / f"{version}.xlsx"
    book = openpyxl.Workbook()
    book.active.title = "Cover"
    sheet = book.create_sheet("Measurements")
    for i, row in enumerate(grid):
        for j, value in enumerate(row):
            sheet.cell(4 + i + int(i > 3), 3 + j, value)
    book.save(path)
    files["xlsx"] = (path, "Measurements")
    path = folder / f"{version}.docx"
    word = docx.Document()
    table = word.add_table(rows=len(grid), cols=len(columns))
    for i, row in enumerate(grid):
        for j, value in enumerate(row):
            table.cell(i, j).text = value
    word.save(path)
    files["docx"] = (path, "1")
    path = folder / f"{version}.pdf"
    pdf = Canvas(str(path))
    pdf.drawString(42, 740, "Generated readings")
    pdf.showPage()
    for offset in range(1, len(grid), 6):
        part = Table([grid[0], *grid[offset:offset + 6]], colWidths=[96]*len(columns), rowHeights=25)
        part.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.black)]))
        part.wrapOn(pdf, 500, 460)
        part.drawOn(pdf, 55, 400)
        pdf.showPage()
    pdf.save()
    files["pdf"] = (path, "1-3")
    return files


def location(kind, row):
    if kind == "json":
        return dict(kind="json", index=row)
    if kind == "xlsx":
        return dict(kind="sheet", row=5+row+int(row >= 3))
    if kind == "md":
        return dict(kind="table", table=1, row=row+2, line=row+3)
    if kind in ("docx", "html"):
        return dict(kind="table", table=1, row=row+2)
    if kind == "pdf":
        return dict(kind="table", table=row//6+1, page=row//6+2, row=row%6+2)
    return dict(kind="lines", start=row+2, end=row+2)


def composite_files(folder, name, rows):
    columns = list(rows[0])
    files = save(folder, name, columns, rows)
    # All generated labels and values are plain alphanumeric text.
    grid = [columns] + [[row[k] for k in columns] for row in rows]
    html = folder / f"{name}.html"
    html.write_text("<table>" + "".join(
        "<tr>" + "".join(f"<td>{text}</td>" for text in row) + "</tr>" for row in grid) + "</table>")
    files["html"] = (html, "1")
    md = folder / f"{name}.md"
    grid.insert(1, ["---"]*len(columns))
    md.write_text("\n".join("|" + "|".join(row) + "|" for row in grid))
    files["md"] = (md, "1")
    return files


def composite(folder):
    rows = [dict(device="ABC"[i % 3], run=f"{i//3:02}", value=str(i)) for i in range(18)]
    revision = [dict(value=r["value"], run=r["run"], device=r["device"]) for r in rows]
    for i in [0, 5, 6, 11, 12, 17]:
        revision[i]["value"] = str(2*i+3)
    revision[3]["device"] = "D"
    revision[14]["run"] = "4"
    random.Random(397).shuffle(revision)
    left = composite_files(folder, "runs", rows)
    right = composite_files(folder, "revised", revision)
    def index(records):
        return {(r["device"], r["run"]): (i, r["value"]) for i, r in enumerate(records)}
    before, after = index(rows), index(revision)
    added = after.keys() - before.keys()
    removed = before.keys() - after.keys()
    shared = after.keys() & before.keys()
    changed = {k for k in shared if before[k][1] != after[k][1]}
    counts = dict(added=len(added), removed=len(removed), changed=len(changed),
                  changedCells=len(changed), unchanged=len(shared)-len(changed))
    positions = 0
    for a, (source, base) in left.items():
        for b, (target, other) in right.items():
            flags = ["--key=device", "--key", "run", "--strict"]
            if base:
                flags.extend(["--sheet" if a == "xlsx" else "--table", base])
            if other:
                flags.extend(["--against-sheet" if b == "xlsx" else "--against-table", other])
            args = ("data", "compare", source, target, *flags)
            report = json.loads(zw(folder, *args, "--json", code=1))
            events = [json.loads(s) for s in zw(folder, *args, "--jsonl", code=1).splitlines()]
            assert events[0]["key"] == report["key"] == ["device", "run"]
            assert events[-1]["counts"] == counts == report["counts"], (a, b, counts, report)
            assert report["strictPassed"] is events[-1]["strictPassed"] is False
            for kind, expected in [("added", added), ("removed", removed), ("changed", changed)]:
                actual = [e for e in events if e["type"] == kind]
                examples = report["examples"][kind]
                assert len(actual) == len(expected) == len(examples)
                assert {tuple(e["key"]) for e in actual} == expected
                for item, preview in zip(actual, examples):
                    assert item["key"] == preview["key"]
                    k = tuple(item["key"])
                    for data, fmt, field in [(before, a, "before"), (after, b, "after")]:
                        if k not in data:
                            continue
                        i, value = data[k]
                        row = item[field] if kind == "changed" else item
                        assert row["location"] == location(fmt, i) and row["record"] == i+1, (fmt, row)
                        positions += 1
                        if kind == "changed":
                            assert item["cells"] == preview["cells"]
                            assert item["cells"][0][field] == value
                        else:
                            assert row["values"] == list((rows if field == "before" else revision)[i].values())
    print(f"Composite identities matched Python tuples across {len(left)*len(right)} format pairs "
          f"and {positions} source positions in JSON and JSON Lines.")


def compare(folder):
    rows = [dict(id=f"{i:03}", team="ABC"[i % 3], score=str(i*3), retired="X") for i in range(18)]
    updated = [dict(score=r["score"], id=r["id"], team=r["team"], extra="Y") for r in rows]
    for i in (0, 5, 6, 10, 12, 17):
        updated[i]["score"] = str(int(updated[i]["score"])+1)
    updated[10]["team"] = "E"
    updated[3]["id"] = "3"
    updated[14]["id"] = "101"
    random.Random(7391).shuffle(updated)
    left_headers = list(rows[0])
    right_headers = list(updated[0])
    left = save(folder, "baseline", left_headers, rows)
    right = save(folder, "revision", right_headers, updated)
    positions = 0
    pairs = 0
    for a, (source, base) in left.items():
        for b, (revision, other) in right.items():
            flags = ["--key", "id", "--strict"]
            if base:
                flags.extend(["--sheet" if a == "xlsx" else "--table", base])
            if other:
                flags.extend(["--against-sheet" if b == "xlsx" else "--against-table", other])
            args = ("data", "compare", source, revision, *flags)
            report = json.loads(zw(folder, *args, "--json", code=1))
            stream = [json.loads(s) for s in zw(folder, *args, "--jsonl", code=1).splitlines()]
            assert stream[0]["layout"] == dict(
                baseline=dict(headers=left_headers, firstColumn=3 if a == "xlsx" else 1),
                revision=dict(headers=right_headers, firstColumn=3 if b == "xlsx" else 1))
            assert stream[-1] == dict(type="summary", strictPassed=False, status="ok",
                                      identical=False, counts=report["counts"])
            assert len(stream) == 12
            assert [r["key"] for r in stream[1:-1]] == [
                "000", "003", "005", "006", "010", "012", "014", "017",
                *[r["id"] for r in updated if r["id"] in ("3", "101")]]
            assert report["strictPassed"] is False and report["identical"] is False
            assert report["counts"] == dict(added=2, removed=2, changed=6, unchanged=10, changedCells=7)
            assert report["columns"] == dict(added=["extra"], removed=["retired"])
            examples = report["examples"]
            for category, side, fmt, expected in (("added", updated, b, {"3", "101"}),
                                                   ("removed", rows, a, {"003", "014"})):
                assert {x["key"] for x in examples[category]} == expected
                full = [r for r in stream if r["type"] == category]
                assert full == [dict(type=category, **r, values=list(side[r["record"]-1].values()))
                                for r in examples[category]]
                for item in examples[category]:
                    i = next(i for i, r in enumerate(side) if r["id"] == item["key"])
                    assert item["location"] == location(fmt, i) and item["record"] == i+1
                    positions += 1
            assert {x["key"] for x in examples["changed"]} == {"000", "005", "006", "010", "012", "017"}
            assert [r for r in stream if r["type"] == "changed"] == [
                dict(type="changed", **{k: v for k, v in r.items() if k != "omittedCells"})
                for r in examples["changed"]]
            for item in examples["changed"]:
                i = int(item["key"])
                j = next(k for k, row in enumerate(updated) if row["id"] == item["key"])
                assert item["before"] == dict(record=i+1, location=location(a, i))
                assert item["after"] == dict(record=j+1, location=location(b, j))
                positions += 2
                expected = []
                for key in ("team", "score"):
                    if rows[i][key] != updated[j][key]:
                        expected.append(dict(column=key, before=rows[i][key], after=updated[j][key],
                            beforeColumn=left_headers.index(key)+(3 if a == "xlsx" else 1),
                            afterColumn=right_headers.index(key)+(3 if b == "xlsx" else 1)))
                assert item["cells"] == expected, (a, b, item, expected)
            pairs += 1
    print(f"Revision comparison: {pairs} ordered format pairs, {positions} source positions, "
          f"{7*pairs} changed cells verified across shared columns.")


def stress(folder):
    """Check both directions against independently indexed, untruncated values."""
    rng = random.Random(1173)
    csv_path, json_path = folder / "multi.csv", folder / "shuffled.json"
    headers = ["id", "__proto__", "constructor", "a,b", 'a"b', "1", "😀"]
    pool = ["", "a,b", "1e-10", "\r\nX\nY", "x\ny", '"qty"', "3.50", "中文💡", "Ω",
            "🤖", "__proto__", "0", "0.00000000000000000000001", "  with blanks  ",
            "null", "true", "003"]
    flags = ("--strict", "--key", "id", "--json")

    def index(rows):
        return {r["id"]: {k: r[k].strip() for k in headers} for r in rows}

    for trial in range(32):
        rows = [dict(id=f"{i:05}", **{k: rng.choice(pool) for k in headers[1:]})
                for i in range(rng.randint(15, 115))]
        revision = [{k: row[k] for k in reversed(headers)} for row in rows]
        if trial % 4:
            for row in revision[:len(rows) // 2]:
                row[rng.choice(headers[1:])] = rng.choice(pool)
            del revision[:3]
            revision.extend(dict(row, id=f"+{n}") for n, row in enumerate(rows[:2]))
        rng.shuffle(revision)
        with csv_path.open("w", newline="", encoding="utf8") as stream:
            writer = csv.DictWriter(stream, fieldnames=headers)
            writer.writeheader()
            writer.writerows(rows)
        json_path.write_text(json.dumps(revision, ensure_ascii=trial % 2 == 0), encoding="utf8")
        x, y = index(rows), index(revision)
        shared = x.keys() & y.keys()
        changes = [sum(x[key][k] != y[key][k] for k in headers) for key in shared]
        changed = sum(bool(n) for n in changes)
        for left, right, before, after in ((csv_path, json_path, x, y), (json_path, csv_path, y, x)):
            report = json.loads(zw(folder, "data", "compare", left, right, *flags, code=int(x != y)))
            assert report["identical"] == (x == y)
            assert report["counts"] == dict(added=len(after) - len(shared),
                removed=len(before) - len(shared), changed=changed,
                unchanged=len(shared) - changed, changedCells=sum(changes)), trial
            for row in report["examples"]["changed"]:
                key = row["key"]
                for cell in row["cells"]:
                    column = cell["column"]
                    assert cell["before"] == before[key][column] != after[key][column] == cell["after"]
    print("64 seeded CSV and JSON comparisons in both directions passed.")

    limit = 250_000
    other = folder / "reverse.csv"
    with csv_path.open("w", encoding="utf8") as a, other.open("w", encoding="utf8") as b:
        a.write("id,v\n")
        b.write("v,id\n")
        for i in range(limit):
            a.write(f"{i:06},a\n")
            b.write(f"b,{limit-1-i:06}\n")
    args = ("data", "compare", csv_path, other, *flags)
    report = json.loads(zw(folder, *args, code=1))
    assert report["counts"] == dict(added=0, removed=0, changed=limit, unchanged=0, changedCells=limit)
    examples = report["examples"]["changed"]
    assert len(examples) == 10 and examples[0]["after"]["location"]["start"] == limit + 1
    with csv_path.open("a", encoding="utf8") as a:
        a.write("250000,z\n")
    error = json.loads(zw(folder, *args, code=1, error_output=True))
    assert error["error"]["code"] == "DATA_INPUT_TOO_LARGE"
    print("Two 250,000-row tables in reverse order passed. Row 250,001 rejected.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true", help="also check shuffled text and row limits")
    options = parser.parse_args()
    with TemporaryDirectory(prefix="zw-versions-") as root:
        compare(Path(root))
        composite(Path(root))
        if options.stress:
            stress(Path(root))
