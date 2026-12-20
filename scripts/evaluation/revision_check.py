"""Compare extracted revisions against local Git, python-docx and pdfplumber."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import docx
import pdfplumber
from reportlab.pdfgen.canvas import Canvas

from cli_runner import CLI, ROOT, run, zw

PIN = "27fd7807448ff93735083d611ac8086361881253"


def reconstruct(report, before, after):
    left, right, blocks, removed, added = 0, 0, 0, 0, 0
    output = []
    end_old = end_new = 0
    for row in report["changes"]:
        if row["type"] == "hunk":
            assert (left, right) == (end_old, end_new)
            gap = row["before"]["start"] - 1 - left
            assert gap >= 0 and gap == row["after"]["start"] - 1 - right
            output.extend(before[left:left + gap])
            left += gap
            right += gap
            end_old, end_new = left + row["before"]["count"], right + row["after"]["count"]
            blocks += 1
            continue
        if "before" in row:
            assert row["before"] == {"line": left + 1, "text": before[left]}
            left += 1
        if "after" in row:
            assert row["after"] == {"line": right + 1, "text": after[right]}
            right += 1
            output.append(row["after"]["text"])
        removed += row["type"] == "removed"
        added += row["type"] == "added"
    assert (left, right) == (end_old, end_new)
    assert output + before[left:] == after
    assert blocks == report["hunks"]
    assert removed == report["removed"] and added == report["added"]
    assert report["unchanged"] == len(before) - removed == len(after) - added


def history(root):
    def git(*args):
        return run(root, "git", "-C", ROOT, *args)

    assert git("rev-parse", "--is-shallow-repository").strip() == "false", "Full clone required"
    revisions = git("rev-list", "--first-parent", PIN).splitlines()
    count = lines = edits = 0
    first, second = root / "a.md", root / "b.md"
    for new, old in zip(revisions, revisions[1:]):
        paths = git("diff", "--no-ext-diff", "--no-textconv", "--diff-filter=M",
                    "--no-renames", "--name-only", "-z", old, new, "--", "*.md").split("\0")
        for path in filter(bool, paths):
            def extract(ref, target):
                text = git("show", ref + ":" + path).removeprefix("\ufeff")
                text = text.replace("\r\n", "\n").replace("\r", "\n")
                rows = text.removesuffix("\n").split("\n") if text else []
                target.write_bytes("".join(s + "\n" for s in rows).encode())
                return rows

            baseline, revision = extract(old, first), extract(new, second)
            if baseline == revision:
                continue
            expected = run(root, "git", "diff", "--no-index", "--no-ext-diff", "--no-textconv",
                           "--minimal", "--numstat", first, second, code=1).split("\t")
            args = ["doc", "compare", first, second, "--strict", "--json"]
            if count % 6:
                args.extend(["--context", str(count % 6)])
            report = json.loads(zw(root, *args, code=1))
            assert (report["added"], report["removed"]) == tuple(map(int, expected[:2])), (new, path)
            assert report["strictPassed"] is False
            reconstruct(report, baseline, revision)
            count += 1
            lines += len(baseline) + len(revision)
            edits += report["added"] + report["removed"]
    assert count > 0
    print(f"Rebuilt {count} historical Markdown revisions ({lines} input lines). "
          f"Git --minimal matched every count ({edits} edits).")


def native(root):
    heading = "Runbook"
    footer = "-- 1 of 5 --"
    baseline = root / "guide.docx"
    doc = docx.Document()
    doc.add_heading(heading, level=1)
    doc.add_paragraph("Choose ").add_run("active").bold = True
    doc.add_paragraph("Hold until 12.")
    doc.add_paragraph(footer)
    doc.save(baseline)
    original = [p.text for p in docx.Document(baseline).paragraphs]
    path = root / "guide.pdf"
    pdf = Canvas(str(path))
    for text in (heading, "", "Choose ready", "Hold until 13.", footer):
        if text:
            pdf.drawString(50, 700, text)
        pdf.showPage()
    pdf.save()
    with pdfplumber.open(path) as reader:
        physical = {i: page.extract_text() for i, page in enumerate(reader.pages, 1)}
    args = ("doc", "compare", baseline, path, "--context", "1", "--strict")
    report = json.loads(zw(root, *args, "--json", code=1))
    assert not report["strictPassed"] and report["removed"] == report["added"] == 2
    rows = report["changes"]
    assert [r["before"]["text"] for r in rows[1:] if "before" in r] == original
    changed = [r["after"] for r in rows[1:] if "after" in r]
    assert [(c["page"], c["text"]) for c in changed] == [(n, s) for n, s in physical.items() if s]
    for item in changed:
        found = json.loads(zw(root, "doc", "search", "--json", "--", path, item["text"]))
        assert item in found["matches"]
    stream = [json.loads(s) for s in zw(root, *args, "--jsonl", code=1).splitlines()]
    assert stream[1:-1] == rows and stream[-1]["strictPassed"] is False
    print("Verified Word paragraphs, five PDF pages including a blank, literal footer and search locations.")


def stress(root):
    before, after = root / "v1.txt", root / "v2.txt"
    n = 250_000
    before.write_bytes("".join(f"a{i}\n" for i in range(n)).encode())
    after.write_bytes("".join(f"b{i}\n" for i in range(n)).encode())
    raw = run(root, "node", "--max-old-space-size=128", CLI, "doc", "compare",
              before, after, "--jsonl", "--strict", code=1)
    lines = iter(raw.splitlines())
    assert json.loads(next(lines))["type"] == "start"
    assert json.loads(next(lines))["type"] == "hunk"
    for kind, side, prefix in [("removed", "before", "a"), ("added", "after", "b")]:
        for i in range(n):
            row = json.loads(next(lines))
            assert row == {"type": kind, side: {"line": i+1, "text": prefix+str(i)}}
    assert json.loads(next(lines))["strictPassed"] is False and next(lines, None) is None
    print("Checked 500,000 edit records with a 128 MiB V8 old-space limit.")
    # Two repeated runs trade places. Every common subsequence must
    # contain just one symbol and can contain at most one run.
    count = 19_364
    left, right = "first\n" * count, "second\n" * count
    before.write_text(left + right)
    after.write_text(right + left)
    report = json.loads(run(root, "node", "--max-old-space-size=128", CLI, "doc", "compare",
                            before, after, "--strict", "--json", code=1))
    assert report["added"] == report["removed"] == report["unchanged"] == count
    reconstruct(report, (left + right).splitlines(), (right + left).splitlines())
    print("Verified the minimum edit count and reconstruction for 38,728 reordered lines.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--history", action="store_true")
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-revision-") as work:
        directory = Path(work)
        native(directory)
        if args.stress:
            stress(directory)
        if args.history:
            history(directory)
