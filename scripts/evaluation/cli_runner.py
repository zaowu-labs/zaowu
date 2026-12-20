"""Run local evaluation commands without importing any optional reference libraries."""
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "packages/cli/dist/index.js"
TSC = ROOT / "node_modules/typescript/bin/tsc"


def fixture_environment(folder):
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("GIT_")}
    env.update(GIT_NO_LAZY_FETCH="1", GIT_CONFIG_NOSYSTEM="1",
               GIT_CONFIG_GLOBAL=str(ROOT / 'scripts' / 'fixture.gitconfig'),
               HOME=str(folder), USERPROFILE=str(folder), XDG_CONFIG_HOME=str(folder))
    return env


def run(folder, *args, stdin=None, code=0, error_output=False, timeout=60):
    """Check exit code and both channels, even when Python assertions are disabled."""
    env = fixture_environment(folder)
    result = subprocess.run(args, cwd=folder, env=env, input=stdin, capture_output=True, timeout=timeout)
    expected, extra = ((result.stderr, result.stdout) if error_output
                       else (result.stdout, result.stderr))
    if result.returncode != code or extra:
        raise RuntimeError((args, result.returncode, result.stderr[:1000], result.stdout[:1000]))
    return expected.decode("utf8")


def zw(folder, *args, stdin=None, code=0, error_output=False, timeout=60):
    return run(folder, "node", CLI, *args, stdin=stdin, code=code,
               error_output=error_output, timeout=timeout)
