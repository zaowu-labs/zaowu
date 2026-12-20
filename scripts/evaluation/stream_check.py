"""Offline JSON Lines verification. Needs a built CLI, Python 3 and ripgrep."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from time import sleep

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "packages/cli/dist/index.js"


def search():
    count = hits = lines = 0
    for name, query in (("README.md", "install"), ("docs/JSON_CONTRACTS.md", "status"),
                        ("docs/GETTING_STARTED.zh-CN.md", "表格"), ("docs/ARCHITECTURE.md", "local")):
        source = ROOT / name
        for radius in (1, 2, 5):
            cmd = ["rg", "--no-config", "--json", "-iF", "--context", str(radius), query, source]
            reference = [json.loads(s) for s in subprocess.check_output(cmd).splitlines()]
            expected = [(e["data"]["line_number"], e["data"]["lines"]["text"].rstrip("\r\n"))
                        for e in reference if e["type"] in ("context", "match")]
            matches = [(e["data"]["line_number"], e["data"]["lines"]["text"].strip())
                       for e in reference if e["type"] == "match"]
            args = ["node", CLI, "doc", "search", source, query, "--context", str(radius), "--jsonl"]
            result = subprocess.run(args, capture_output=True, check=True, timeout=30)
            assert not result.stderr and result.stdout.endswith(b"\n")
            records = [json.loads(s) for s in result.stdout.splitlines()]
            assert records[0]["command"] == "doc search"
            assert [(r["line"], r["text"]) for r in records if r["type"] == "match"] == matches, cmd
            actual = [(r["line"], r["text"]) for r in records if r["type"] == "context"]
            assert actual == expected, (cmd, set(actual) ^ set(expected))
            assert records[-1] == dict(type="summary", matches=len(matches), context=len(expected), status="ok")
            assert len(records) == len(expected) + len(matches) + 2
            count += 1
            hits += len(matches)
            lines += len(expected)
    print(f"ripgrep matched {count} query/window pairs, {hits} hits and {lines} lines including context.")


def compare_stream(folder, compound, mapped=False):
    count = 250_000
    left, right = folder / "a.csv", folder / "b.tsv"
    columns = ["v", "run", "id"] if compound else ["v", "id"]
    renames = {"id": "device", "run": "seq", "v": "reading"}
    pairs = {k: renames[k] for k in columns} if mapped else {}
    revision = [pairs.get(c, c) for c in columns]
    with left.open("w", encoding="utf8") as a, right.open("w", encoding="utf8") as b:
        a.write("id,run,v\n" if compound else "id,v\n")
        b.write("\t".join(revision) + "\n")
        for i in range(count):
            j = count-i-1
            if compound:
                a.write(f"{i//500:03},{i%500:03},a{i}\n")
                b.write(f"b{j}\t{j%500:03}\t{j//500:03}\n")
            else:
                a.write(f"{i:06},a{i}\n")
                b.write(f"b{j}\t{j:06}\n")
    args = ["node", CLI, "data", "compare", left, right, "--key", "id", "--jsonl", "--strict"]
    if compound:
        args.extend(["--key", "run"])
    for old, new in pairs.items():
        args.extend(["--map-column", f"{old}={new}"])
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        stream = process.stdout
        header = json.loads(stream.readline())
        assert header["key"] == (["id", "run"] if compound else "id")
        assert header["layout"]["revision"]["headers"] == revision
        assert header["columns"].get("mapped", []) == [dict(before=k, after=v) for k,v in pairs.items()]
        sleep(0.1)  # Let a small OS pipe fill before consuming the first body record.
        size = 0
        for i in range(count):
            line = stream.readline()
            size += len(line)
            assert line.endswith(b"\n")
            assert json.loads(line) == dict(
                type="changed", key=[f"{i//500:03}", f"{i%500:03}"] if compound else f"{i:06}",
                before=dict(record=i+1, location=dict(kind="lines", start=i+2, end=i+2)),
                after=dict(record=count-i, location=dict(kind="lines", start=count-i+1, end=count-i+1)),
                cells=[dict(column="v", beforeColumn=3 if compound else 2, afterColumn=1, before=f"a{i}", after=f"b{i}")]), i
        assert json.loads(stream.readline()) == dict(
            type="summary", status="ok", strictPassed=False, identical=False,
            counts=dict(added=0, removed=0, changed=count, unchanged=0, changedCells=count))
        assert process.wait(timeout=10) == 1 and not stream.read() and not process.stderr.read()
    print(f"Checked every {len(header['layout']['revision']['headers'])-1}-column key, value and position in {count} reversed records ({size} body bytes, {len(pairs)} mapped headers).")


def check_dense_report(folder):
    # A long heading is part of every context citation. The output is much
    # larger than the input. Neither process needs to retain it to compare it.
    heading = "中" * 186
    doc = (folder / "dense.md").resolve()
    count = 110_000
    doc.write_bytes((f"# {heading}\n" + "x\n" * count).encode("utf8"))
    args = ["node", "--max-old-space-size=96", CLI, "doc", "search", doc, "x", "--context", "1"]
    expected = hashlib.sha256()

    def encode(row):
        return json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode("utf8")

    header = dict(schemaVersion=1, status="ok", filePath=str(doc), keyword="x")
    expected.update(encode(header)[:-1] + b',"matches":[')
    for n in range(2, count + 2):
        if n != 2:
            expected.update(b",")
        expected.update(encode(dict(line=n, text="x")))
    expected.update(b'],"context":[')
    for n in range(1, count + 2):
        if n != 1:
            expected.update(b",")
        expected.update(encode(dict(line=n, text="x" if n > 1 else "# " + heading, section=heading)))
    expected.update(b"]}\n")
    with subprocess.Popen([*args, "--json"], stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        actual = hashlib.sha256()
        total = 0
        while chunk := process.stdout.read(65536):
            total += len(chunk)
            actual.update(chunk)
        assert process.wait(timeout=10) == 0 and not process.stderr.read()
        assert expected.digest() == actual.digest()
    for mode, status in [("--json", 1), ("--human", 0)]:
        with subprocess.Popen([*args, mode], stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
            assert process.stdout.read(256)
            process.stdout.close()
            assert process.wait(timeout=10) == status and not process.stderr.read()
    print(f"Verified {total} JSON bytes for {count} hits under a 96 MiB old-space limit and two early closes.")


def stress(folder):
    check_dense_report(folder)
    compare_stream(folder, False)
    compare_stream(folder, True)
    compare_stream(folder, True, mapped=True)
    doc = folder / "dense.txt"
    doc.write_text("x\n" * 500_000, encoding="utf8")
    args = ["node", "--max-old-space-size=96", CLI, "doc", "search", doc, "x", "--jsonl"]
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        stream = process.stdout
        assert json.loads(stream.readline())["type"] == "start"
        for i in range(1, 500_001):
            assert json.loads(stream.readline()) == dict(type="match", line=i, text="x")
        assert json.loads(stream.readline()) == dict(type="summary", status="ok", matches=500_000, context=0)
        assert process.wait(timeout=10) == 0 and not stream.read() and not process.stderr.read()
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        assert json.loads(process.stdout.readline())["type"] == "start"
        process.stdout.close()
        assert process.wait(timeout=10) == 1 and not process.stderr.read()
    print("Checked 500,000 hits with a 96 MiB V8 old-space limit and a separate early reader disconnect.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true", help="also exercise large and interrupted pipes")
    options = parser.parse_args()
    search()
    if options.stress:
        with TemporaryDirectory(prefix="zw-stream-") as root:
            stress(Path(root))
