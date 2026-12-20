"""Check replacement of public callables using independent strict consumers."""
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from cli_runner import ROOT, TSC, run, zw


def compare(root, pairs, environment="es2022"):
    # The compiler sees a separate application outside the CLI's Git snapshot.
    lib = root / "lib"
    lib.mkdir()
    run(lib, "git", "init", "-q")
    (lib / "package.json").write_text('{"name":"@sample/lookup","exports":"./index.ts"}')
    (lib / "index.ts").write_text('export * from "./api";')
    node = "node20" in environment
    dom = "dom" in environment
    settings = {"lib": ["es2022"] + (["dom"] if dom else []), "types": ["node"] if node else []}
    (lib / "tsconfig.json").write_text(json.dumps({"compilerOptions": settings}))
    # The real client can use its own installed declaration files. Resolve
    # explicitly from the evaluation checkout, outside the reviewed repository.
    client = {**settings, "strict": True, "skipLibCheck": True, "target": "es2022",
              "noEmit": True, "module": "esnext", "moduleResolution": "bundler",
              "typeRoots": [str(ROOT / "node_modules" / "@types")]}
    (root / "tsconfig.json").write_text(json.dumps({"compilerOptions": client, "files": ["client.ts"]}))
    source = lib / "api.ts"
    names = [f"v{i}" for i in range(len(pairs))]

    def declarations(revision):
        return "\n".join(pair[revision].replace("NAME", name)
                         for name, pair in zip(names, pairs))

    source.write_text(declarations(0))
    (root / "previous.ts").write_text(source.read_text())
    run(lib, "git", "add", "--", ".")
    lines = ["import * as old from './previous';", "import * as fresh from './lib/index';"]
    lines.extend(f"const use{k}: typeof old.{k} = fresh.{k};" for k in names)
    (root / "client.ts").write_text("\n".join(lines))

    def compile_client(code):
        return run(root, "node", TSC, "--project", ".", "--pretty", "false", code=code)

    assert not compile_client(0)
    source.write_text(declarations(1))
    diagnostics = compile_client(2)
    errors = re.findall(r"client.ts\((\d+),\d+\): error TS(?:2322|2740|2741):", diagnostics)
    assert errors and len(errors) == diagnostics.count("error TS"), diagnostics[:500]
    expected = {names[int(n)-3] for n in errors}
    assert len(expected) <= 50
    args = ("dev", "review", "--worktree", "--public-api", "--strict", "--json")
    r = json.loads(zw(lib, *args, code=1))
    api = r["impact"]["publicApi"]
    assert api["entries"][0]["typeEnvironment"] == environment
    assert api["checkedCallables"] == len(names) == api["checkedExports"]
    assert not api["omitted"] and not api["gaps"] and not r["reviewChecks"]["callerErrors"]
    actual = {i["exportName"] for i in api["issues"]}
    assert actual == expected, (actual-expected, expected-actual)
    assert r["reviewChecks"]["apiBreaks"] == len(expected)
    source.write_text("// restored\n" + declarations(0))
    repaired = json.loads(zw(lib, *args))
    assert repaired["strictPassed"] and repaired["impact"]["publicApi"]["checkedCallables"] == len(names)
    print(f"Independent tsc matched {len(expected)} incompatible and {len(names)-len(expected)} "
          f"compatible {root.name} replacements. Repair accepted.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable validation.")
    types = ["number", "number | string", "1", "number | null", "unknown",
             "{id:number; label?: string}", "{id:number; label: string}"]
    advanced = [
        ("<T>(x:T): T", "<T extends string>(x:T): T"),
        ("(cb:(x:string)=>void):void", "(cb:(x:string|null)=>void):void"),
        ("(x:number):Promise<string[]>", "(x:number):Promise<(string|null)[]>"),
        ("(x:number):void", "(x:number):string"),
        ("(this:{a:number},x:number):void", "(this:{a:1},x:number):void"),
        ("(x:'a'): 1;\nexport declare function NAME(x:'b'): 2", "(x:'a'): 1"),
    ]
    with TemporaryDirectory(prefix="zw-types-") as folder:
        for key, form in [
            ("parameter", "export declare function NAME(id:string,x:TYPE):void;"),
            ("result", "export declare function NAME():TYPE;"),
            ("constructor", "export declare class NAME { constructor(x:TYPE) }"),
        ]:
            root = Path(folder) / key
            root.mkdir()
            compare(root, [(form.replace("TYPE", a), form.replace("TYPE", b))
                           for a in types for b in types])
        root = Path(folder) / "advanced"
        root.mkdir()
        compare(root, [tuple("export declare function NAME"+p+";" for p in pair)
                       for a, b in advanced for pair in [(a, b), (b, a)]])

        for environment, standard in [
            ("node20", ["Buffer", "Uint8Array", "NodeJS.ProcessEnv", "NodeJS.ProcessEnv & {job:string}",
                        "AbortSignal", "Response", 'import("node:stream").Readable']),
            ("dom", ["HTMLElement", "HTMLAnchorElement", "Element", "EventTarget",
                     "Event", "SubmitEvent", "Response"]),
            ("node20+dom", ["Buffer", "Uint8Array", "Request", "Response", "HTMLCanvasElement",
                            "Blob", 'import("node:buffer").Blob']),
        ]:
            for key, form in [("parameter", "export declare function NAME(x:TYPE):void;"),
                              ("result", "export declare function NAME():Promise<TYPE[]>;")]:
                root = Path(folder) / f"{environment}-{key}"
                root.mkdir()
                compare(root, [(form.replace("TYPE", a), form.replace("TYPE", b))
                               for a in standard for b in standard], environment)
