"""Independently compare decoded JSON records without floating-point conversion."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from cli_runner import zw


class Number(str):
    """Preserve decimal spelling, including -0, separately from strings."""


def decode(text):
    return json.loads(text, parse_float=Number, parse_int=Number)


missing = object()


def serialize(value):
    if value is missing:
        return ""
    if isinstance(value, Number):
        return str(value)
    if isinstance(value, dict):
        names = sorted(value, key=lambda key: key.encode("utf-16-be"))
        return "{" + ",".join(serialize(k) + ":" + serialize(value[k]) for k in names) + "}"
    if isinstance(value, list):
        return "[" + ",".join(map(serialize, value)) + "]"
    return json.dumps(value, ensure_ascii=False)


def evidence(value):
    kind = {Number: "number", bool: "boolean", type(None): "null", str: "string",
            dict: "object", list: "array", object: "missing"}[type(value)]
    return kind, value if kind == "string" else serialize(value)


def combinations(root):
    values = [
        None, 'null', '""', '" "', '" a "', '"a"', '"\\u0061"', 'false', '"false"',
        'true', '"true"', '0', '-0', '"-0"', '1', '1.00', '1e+00', '1e9000', '1e-9000',
        '9007199254740992', '9007199254740993', '"9007199254740993"',
        '[1,"x",true]', '[1,true,"x"]', '"[1,\\"x\\",true]"',
        '{"b":["\\u0061",1],"a":true}', '{ "a": true, "b": [ "a", 1 ] }',
        '{"a":true,"b":["a","1"]}', '{"💡":null,"\ue000":4,"__proto__":1,"constructor":[]}',
        '{"constructor":[],"__proto__":1,"💡":null,"\ue000":4}', '"线\\r\\n2\\t"', '"a\\u00a0b"',
    ]
    old, new, expected = [], [], {}
    for a in values:
        for b in values:
            i = len(old)
            # Every pair shares a key's text but differs in its component types.
            key = str(i // 2) if i % 2 else json.dumps(str(i // 2))
            left = '{"phase":false,"id":' + key + (',"v":' + a if a else '') + '}'
            right = '{' + ('"reading":' + b + ',' if b else '') + '"run":' + key + ',"phase":false}'
            old.append(left)
            new.append(right)
            previous = evidence(decode(left).get("v", missing))
            current = evidence(decode(right).get("reading", missing))
            if previous != current:
                expected[i] = (previous, current, evidence(decode(key)))
    args = ("data", "compare", "a.json", "b.jsonl", "--key", "phase", "--key", "id",
            "--map-column", "id=run", "--map-column", "v=reading", "--json-types", "--strict")
    (root / "a.json").write_text("[" + ",\n".join(old) + "]")
    (root / "b.jsonl").write_text("\n\n".join(reversed(new)))
    raw = zw(root, *args, "--jsonl", code=1)
    events = [json.loads(line) for line in raw.rstrip("\n").split("\n")]
    assert events[0]["jsonTypes"] and events[-1]["strictPassed"] is False
    assert events[-1]["counts"] == dict(added=0, removed=0, changed=len(expected),
                                        changedCells=len(expected), unchanged=len(old)-len(expected))
    assert len(events) == len(expected) + 2
    for row, (i, (before, after, identifier)) in zip(events[1:-1], expected.items()):
        assert row["type"] == "changed"
        assert row["keyTypes"] == ["boolean", identifier[0]] and row["key"] == ["false", identifier[1]]
        assert row["before"]["location"] == {"kind": "json", "index": i}
        line = 2 * (len(old) - 1 - i) + 1
        assert row["after"]["location"] == {"kind": "lines", "start": line, "end": line}
        assert row["cells"] == [dict(column="v", beforeColumn=3, afterColumn=1,
                                     beforeType=before[0], before=before[1],
                                     afterType=after[0], after=after[1])], (i, row)
    brief = json.loads(zw(root, *args, "--json", code=1))
    assert brief["counts"] == events[-1]["counts"]
    for example, event in zip(brief["examples"]["changed"], events[1:11]):
        assert {**example, "type": "changed"} == {**event, "omittedCells": 0}
    # Swap every revision to the original, keeping the rename and reverse order.
    fixed = [row.replace('"id":', '"run":').replace('"v":', '"reading":') for row in old]
    (root / "b.jsonl").write_text("\n".join(reversed(fixed)))
    repaired = json.loads(zw(root, *args, "--json"))
    assert repaired["strictPassed"] and repaired["counts"]["unchanged"] == len(old)
    print(f"Verified {len(old)} value pairs with {len(expected)} changes, typed compound keys and repairs.")


def large(root):
    count = 250_000
    for side in [0, 1]:
        with (root / f"{side}.ndjson").open("w") as out:
            for i in (reversed(range(count)) if side else range(count)):
                key = str(i // 2) if i % 2 else json.dumps(str(i // 2))
                value = '"1"' if side and i % 5000 == 0 else '1'
                out.write('{"id":' + key + ',"v":{"k":[' + value + ']}}\n')
    args = ("data", "compare", "0.ndjson", "1.ndjson", "--key", "id", "--json-types", "--jsonl")
    events = list(map(json.loads, zw(root, *args, timeout=120).splitlines()))
    assert events[-1]["counts"] == dict(added=0, removed=0, changed=50, changedCells=50,
                                       unchanged=count - 50)
    assert [row["before"]["record"] for row in events[1:-1]] == list(range(1, count, 5000))
    with (root / "1.ndjson").open("a") as out:
        out.write('{"id":"tail"}\n')
    result = json.loads(zw(root, *args, error_output=True, code=1, timeout=120))
    assert result["error"]["code"] == "DATA_INPUT_TOO_LARGE"
    print("Verified 250,000 mixed-type keys in reverse order. Rejected row 250,001 before output.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--stress", action="store_true")
    with TemporaryDirectory(prefix="zw-json-types-") as folder:
        combinations(Path(folder))
        if parser.parse_args().stress:
            large(Path(folder))
