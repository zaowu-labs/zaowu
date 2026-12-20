"""Cross-check batch summaries with expanded records and exact rational arithmetic."""
import argparse
import csv
from datetime import date, timedelta
from fractions import Fraction
import json
from pathlib import Path
import random
from tempfile import TemporaryDirectory

from cli_runner import zw

FIELDS = ("day", "group", "value", "samples")
ARGS = ("--metric", "value", "--group-by", "group", "--trend", "day", "--weight", "samples")


def report(path, *args):
    return json.loads(zw(path.parent, "data", "analyze", path.name, *args, "--json", timeout=90))


def write(root, rows, fmt):
    path = root / ("batches." + fmt)
    with path.open("w", encoding="utf8", newline="") as output:
        if fmt in ("csv", "tsv"):
            writer = csv.writer(output, delimiter="," if fmt == "csv" else "\t")
            writer.writerow(FIELDS)
            writer.writerows(rows)
        else:
            records = [dict(zip(FIELDS, row)) for row in rows]
            if fmt == "json":
                json.dump(records, output)
            else:
                for record in records:
                    print(json.dumps(record), file=output)
    return path


def stats(rows):
    mass = sum(Fraction(r[3]) for r in rows)
    mean = sum(Fraction(r[2])*Fraction(r[3]) for r in rows) / mass
    equal = sum(Fraction(r[2]) for r in rows) / len(rows)
    return mass, mean, equal


def as_number(value):
    try:
        result = float(value)
    except OverflowError:
        return None
    return result if not value or result != 0 else None


def point(rows, result):
    mass, mean, equal = stats(rows)
    assert result["count"] == len(rows)
    assert result["weightSum"] == as_number(mass)
    assert result["average"] == float(mean), (result, mean)
    assert result["rowAverage"] == float(equal)
    return mass, mean, equal


def direction(a, b):
    return "up" if a < b else "down" if a > b else "flat"


def verify(rows, data):
    point(rows, data["weighted"])
    trend = data["trend"]
    groups = trend["byGroup"]
    assert groups["comparison"] == "complete"
    for item in data["grouping"]["groups"]:
        point([r for r in rows if r[1] == item["key"]], item)
    days = sorted({r[0] for r in rows})
    assert [d["key"] for d in trend["points"]] == days
    series = [point([r for r in rows if r[0] == d["key"]], d) for d in trend["points"]]
    total, start, a = series[0]
    final, end, b = series[-1]
    assert trend["direction"] == direction(start, end)
    assert trend["rowDirection"] == direction(a, b)
    change = trend["change"]
    assert change["difference"] == as_number(end-start)
    assert change["relativePercent"] == (as_number((end-start)*100/start) if start > 0 else None)
    assert change["highestDay"] == days[max(range(len(days)), key=lambda i: series[i][1])]
    assert change["lowestDay"] == days[min(range(len(days)), key=lambda i: series[i][1])]
    adjusted = Fraction()
    shifted = False
    directions = set()
    assert {g["key"] for g in groups["groups"]} == {r[1] for r in rows}
    for group in groups["groups"]:
        subset = [r for r in rows if r[1] == group["key"]]
        w, first, _ = point([r for r in subset if r[0] == days[0]], group["first"])
        z, last, _ = point([r for r in subset if r[0] == days[-1]], group["last"])
        assert group["difference"] == as_number(last-first)
        assert group["direction"] == direction(first, last)
        directions.add(group["direction"])
        adjusted += w*last/total
        shifted |= w/total != z/final
    opposite = {"up": {"down"}, "down": {"up"}}.get(trend["direction"])
    assert groups["mixChanged"] == shifted
    assert groups["reversal"] == (directions == opposite and shifted)
    assert groups["fixedMixLastAverage"] == as_number(adjusted)
    assert groups["effects"] == {"withinGroups": as_number(adjusted-start),
                                "mix": as_number(end-adjusted)}


def compare(root):
    rng = random.Random(9141)
    cases = expanded = 0
    for index in range(36):
        rows = []
        scale = (0, -220, 220, 0, -7, 50)[index % 6]
        for d in range(3):
            for g in range(1 + index % 7):
                for _ in range(rng.randint(1, 5)):
                    weight = str(rng.randint(1, 11))
                    if index % 6:
                        weight += "e" + str((0, -210, 210, -1, rng.randint(-150, 150), -200)[index % 6])
                    value = str(rng.randint(-99, 99)) + "e" + str(scale)
                    rows.append((f"2024-03-0{d+1}", str(g), value, weight))
        rng.shuffle(rows)
        fmt = ("csv", "tsv", "json", "jsonl")[index % 4]
        data = report(write(root, rows, fmt), *ARGS)
        verify(rows, data)
        cases += 1
        if not index % 6:
            details = [(*row[:3], 1) for row in rows for _ in range(int(row[3]))]
            raw = report(write(root, details, "csv"), *ARGS[:-2])
            assert raw["numericColumns"][0]["average"] == data["weighted"]["average"]
            for key in ("direction", "change"):
                assert raw["trend"][key] == data["trend"][key]
            for key in ("mixChanged", "reversal", "effects", "fixedMixLastAverage"):
                assert raw["trend"]["byGroup"][key] == data["trend"]["byGroup"][key]
            expanded += len(details)
    print(f"Checked {cases} exact comparisons, four input formats and {expanded} expanded observations.")


def stress(root):
    groups, days = 200, 3660
    dates = [str(date(2010, 1, 1) + timedelta(days=i)) for i in range(days)]
    first, last = [], []
    sums, weights = [0]*days, [0]*days
    path = root / "scale.csv"
    with path.open("w") as output:
        output.write("day,group,value,samples\n")
        for i in range(250000):
            d = 0 if i < groups else days-1 if i < 2*groups else 1 + i % (days-2)
            n, w = i % 177 - 52, 1 + i*31 % 97
            sums[d] += n*w
            weights[d] += w
            if d == 0:
                first.append((n, w))
            if d == days-1:
                last.append((n, w))
            output.write(f"{dates[d]},{i % groups},{n},{w}\n")
    result = report(path, *ARGS)
    trend = result["trend"]
    assert len(trend["points"]) == days and len(trend["byGroup"]["groups"]) == groups
    for i, item in enumerate(trend["points"]):
        assert item["average"] == sums[i]/weights[i] and item["weightSum"] == weights[i]
    fixed = sum(last[i][0]*first[i][1] for i in range(groups)) / weights[0]
    assert trend["byGroup"]["fixedMixLastAverage"] == fixed
    assert result["weighted"]["average"] == sum(sums)/sum(weights)
    print(f"Verified 250,000 records, {days} daily results and first-day weighting across {groups} groups.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stress", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="zw-weighted-") as directory:
        compare(Path(directory))
        if args.stress:
            stress(Path(directory))
