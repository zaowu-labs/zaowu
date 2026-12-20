"""Replay local ZaoWu package import paths against the committed HEAD."""
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from cli_runner import ROOT, run, zw


def compare(scratch):
    def git(*args):
        return run(scratch, "git", "-C", ROOT, *args)

    # Use only committed package metadata, independent of the CLI's TS program.
    def inventory(revision):
        names = git("ls-tree", "-r", "-z", "--name-only", revision, "--", "packages")
        paths = set(names.split("\0"))
        entries = {}
        for path in sorted(paths):
            if not re.fullmatch(r"packages/[^/]+/package\.json", path):
                continue
            info = json.loads(git("cat-file", "blob", revision + ":" + path))
            if info.get("private"):
                continue
            exports = info.get("exports", ".")
            if isinstance(exports, dict) and any(k.startswith(".") for k in exports):
                keys = [k for k, v in exports.items() if v is not None]
            else:
                keys = [] if exports is None else ["."]
            for key in keys:
                assert key.startswith(".") and "*" not in key
                entry = info["name"] + key[1:]
                assert entry not in entries
                entries[entry] = path
        return paths, entries

    revisions = git("rev-list", "--first-parent", "--max-count=35", "HEAD").splitlines()
    if len(revisions) < 2:
        raise SystemExit("Need at least two local commits for package history.")
    head = revisions[0]
    current_paths, current = inventory(head)
    assert current
    total = removed = type_gaps = 0
    distinct = set()
    for base in revisions[1:]:
        paths, entries = inventory(base)
        result = json.loads(zw(ROOT, "dev", "review", "--base", base, "--public-api", "--json"))
        assert result["range"]["headCommit"] == head and result["range"]["mergeBase"] == base
        api = result["impact"]["publicApi"]
        # This oracle verifies paths. Keep reporting gaps caused by unavailable
        # declaration types separately from missing public entry coverage.
        assert not api["omitted"] and len(api["examples"]) == min(api["gaps"], 10)
        assert all(i["reason"] == "unknown-types" for i in api["examples"]), (base, api["examples"])
        type_gaps += api["gaps"]
        assert len(entries) == api["checkedEntries"] == len(api["entries"])
        assert {e["entry"] for e in api["entries"]} == entries.keys()
        for entry in api["entries"]:
            assert entry["before"] in paths
            if entry["entry"] in current:
                assert entry["after"] in current_paths
            else:
                assert "after" not in entry
        expected = {name: path for name, path in entries.items() if name not in current}
        actual = {i["entry"]: i["before"]["filePath"] for i in api["issues"]
                  if i["kind"] == "removed-entry"}
        assert actual == expected, (base, expected, actual)
        total += len(entries)
        removed += len(expected)
        distinct.update(expected)
    print(f"Verified {len(revisions)-1} comparisons to {head[:12]}, {total} entry checks, "
          f"{removed} removed paths across snapshots and {len(distinct)} distinct removed imports. "
          f"Reported {type_gaps} additional gaps across public type checks.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    with TemporaryDirectory(prefix="zw-public-history-") as folder:
        compare(Path(folder))
