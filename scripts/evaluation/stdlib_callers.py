"""Local CPython compatibility probe. Requires only Python 3.12, Git and a built zw."""
import ast
import json
import os
from pathlib import Path
import subprocess
import sysconfig
from tempfile import TemporaryDirectory

CLI = Path(__file__).resolve().parents[2] / "packages/cli/dist/index.js"
PACKAGES = ("asyncio", "concurrent", "email", "html", "json", "logging",
            "tomllib", "unittest", "urllib", "xml")


def fixtures(root):
    """Pair each selected API with a complete call and a missing-argument call."""
    library = Path(sysconfig.get_path("stdlib"))
    lines, expected = [], set()
    files = 0
    for package in PACKAGES:
        for source in sorted((library / package).rglob("*.py")):
            relative = source.relative_to(library)
            if "test" in relative.parts or source.is_symlink():
                continue
            text = source.read_text(encoding="utf-8")
            tree = ast.parse(text)
            target = root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
            files += 1
            module = ".".join(relative.with_suffix("").parts).removesuffix(".__init__")
            for fn in tree.body:
                if not isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    continue
                if fn.decorator_list or fn.name.startswith("_") or len(expected) >= 40:
                    continue
                args = fn.args
                required = len(args.posonlyargs) + len(args.args) - len(args.defaults)
                if not required:
                    continue
                values = ["1"] * required
                values.extend(f"{arg.arg}=1" for arg, default in zip(args.kwonlyargs, args.kw_defaults)
                              if default is None)
                alias = f"sample_{len(expected)}"
                lines.extend([f"from {module} import {fn.name} as {alias}",
                              f"{alias}({', '.join(values)})", f"{alias}()"])
                expected.add(len(lines))
                break
    return files, lines, expected


def check(root):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
               HOME=str(root), USERPROFILE=str(root), XDG_CONFIG_HOME=str(root))

    def run(*argv):
        return subprocess.run(argv, cwd=root, env=env, check=True, capture_output=True,
                              text=True, timeout=60).stdout

    files, lines, expected = fixtures(root)
    if files < 100 or len(expected) < 20:
        raise RuntimeError("This check needs a complete CPython standard library.")
    probe = root / "probe.py"
    probe.write_text("pass\n", encoding="utf-8")
    run("git", "init", "--quiet")
    run("git", "add", "--", ".")
    probe.write_text("\n".join(lines) + "\n", encoding="utf-8")
    report = json.loads(run("node", CLI, "dev", "review", "--worktree", "--impact", "--json"))
    result = report["impact"]["python"]
    hits = {item["line"] for item in result["issues"]
            if item["kind"] == "missing-argument" and item["filePath"] == "probe.py"}
    if (hits != expected or len(result["issues"]) != len(hits) or result["omitted"]
            or result["incompleteConsumers"] or result["files"] != files+1):
        raise AssertionError((expected ^ hits, result))
    print(f"CPython: {files} files, {result['checkedCalls']} checked calls, "
          f"{result['skippedCalls']} skipped, {len(hits)} missing arguments and "
          f"{len(hits)} controls, no unexpected diagnostics.")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="zw-stdlib-") as folder:
        check(Path(folder))
