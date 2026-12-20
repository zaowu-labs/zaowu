"""Build real downstream consumers separately from both Git snapshots."""
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from cli_runner import TSC, run, zw


def evaluate(root, cases):
    package = root / "lib"
    package.mkdir(parents=True)
    run(package, "git", "init", "-q")
    (package / "package.json").write_text('{"name":"@sample/series","exports":"./index.ts"}')
    (package / "index.ts").write_text('export * from "./series";')
    source = package / "series.ts"
    lines = ["import * as old from './previous';", "import * as next from './lib/index';"]
    sites = {}
    for i, (_, _, uses) in enumerate(cases):
        for kind, use in uses:
            sites[len(lines)+1] = (f"E{i}", kind)
            lines.append(use.replace("NAME", f"E{i}").replace("USE", f"use{len(lines)}"))
    (root / "consumer.ts").write_text("\n".join(lines))
    (root / "tsconfig.json").write_text(json.dumps({
        "compilerOptions": {"target": "es2022", "strict": True, "noEmit": True,
                            "types": [], "lib": ["es2022"], "moduleResolution": "bundler",
                            "module": "esnext"},
        "files": ["consumer.ts"]}))

    def declarations(side):
        return "\n".join(row[side].replace("NAME", f"E{i}") for i, row in enumerate(cases))

    def compile_client(code):
        return run(root, "node", TSC, "--project", ".", "--pretty", "false", code=code)

    source.write_text(declarations(0))
    (root / "previous.ts").write_text(source.read_text())
    run(package, "git", "add", "--", ".")
    assert not compile_client(0)
    source.write_text(declarations(1))
    output = compile_client(2)
    diagnostics = re.findall(r"consumer.ts\((\d+),\d+\): error TS\d+:", output)
    assert diagnostics and len(diagnostics) == output.count("error TS"), output[:500]
    expected = {sites[int(line)] for line in diagnostics}
    args = ("dev", "review", "--worktree", "--public-api", "--strict", "--json")
    result = json.loads(zw(package, *args, code=1))
    api = result["impact"]["publicApi"]
    assert not api["omitted"] and not api["gaps"] and not result["reviewChecks"]["callerErrors"]
    observed = {(issue["exportName"], issue["kind"]) for issue in api["issues"]}
    assert expected == observed, (expected - observed, observed - expected)
    assert result["reviewChecks"]["apiBreaks"] == len(expected) == len(diagnostics)
    source.write_text("// repaired\n" + declarations(0))
    clean = json.loads(zw(package, *args))
    counts = clean["impact"]["publicApi"]
    assert clean["strictPassed"] and not counts["gaps"]
    assert counts["checkedTypes"] + counts["checkedValues"] + counts["checkedCallables"] == len(cases)
    return len(sites), len(expected)


def check_locations(issue, paths, original):
    # Recover the member spelling from the prior file independently of
    # the compiler. A removed field has no declaration in the new file.
    examples = issue["memberDeclarations"]
    assert [e["path"] for e in examples] == paths
    for example in examples:
        assert set(example) == {"path", "before"}
        location = example["before"]
        assert location["filePath"] == "index.ts"
        line = original.splitlines()[location["line"] - 1]
        assert line[location["column"] - 1:].startswith(example["path"][-1] + "?:")


def check_readers(root):
    # Each downstream line reads one property. Compare the actual TypeScript
    # failure sites to the complete path examples, independently of assignment.
    package = root / "catalog"
    package.mkdir()
    run(package, "git", "init", "-q")
    (package / "package.json").write_text('{"name":"@sample/catalog","exports":"./index.ts"}')
    source = package / "index.ts"
    fields = ["unit", "label", "caption", "series", "note", "source"]
    kinds = {"Sheet": "type", "saved": "value", "load": "promise"}

    def declarations(removed):
        remaining = "".join(f";{key}?: string" for key in fields[removed:])
        source.write_text(
            "type Row = { id: number" + remaining + " };\n"
            "type Page = { entries: readonly Row[] };\n"
            "export type Sheet = Page;\n"
            "export declare const saved: Page;\n"
            "export declare function load(): Promise<Page>;\n"
        )

    lines = ["import * as c from './catalog/index';", "declare const sheet: c.Sheet;",
             "declare const loaded: Awaited<ReturnType<typeof c.load>>;"]
    sites = {}
    for name, obj in zip(kinds, ["sheet", "c.saved", "loaded"]):
        for key in fields + ["id"]:
            lines.append(f"void {obj}.entries[0].{key};")
            sites[len(lines)] = (name, ("entries", "[]", key))
    (root / "client.ts").write_text("\n".join(lines))
    (root / "tsconfig.json").write_text(json.dumps({
        "compilerOptions": {"target": "es2022", "strict": True, "noEmit": True,
                            "types": [], "lib": ["es2022"], "moduleResolution": "bundler",
                            "module": "esnext"}, "files": ["client.ts"]}))
    declarations(0)
    original = source.read_text()
    run(package, "git", "add", "--", ".")
    args = ("dev", "review", "--worktree", "--public-api", "--strict", "--json")
    for removed in (0, 1, 3, 5, 6, 0):
        declarations(removed)
        source.write_text("// published field review\n" + source.read_text())
        output = run(root, "node", TSC, "--project", ".", "--pretty", "false",
                     code=2 if removed else 0)
        diagnostics = re.findall(r"client.ts\((\d+),\d+\): error TS2339:", output)
        assert len(diagnostics) == output.count("error TS") == removed * len(kinds), output
        expected = [sites[int(line)] for line in diagnostics]
        report = json.loads(zw(package, *args, code=1 if removed else 0))
        api = report["impact"]["publicApi"]
        assert not api["gaps"] and not api["omitted"] and not report["reviewChecks"]["callerErrors"]
        assert report["reviewChecks"]["apiBreaks"] == (len(kinds) if removed else 0)
        assert {i["exportName"] for i in api["issues"]} == (set(kinds) if removed else set())
        for issue in api["issues"]:
            assert issue["kind"] == "lost-member"
            paths = [p for name, p in expected if name == issue["exportName"]]
            displayed = [issue["memberPath"], *issue.get("additionalMemberPaths", [])]
            assert [tuple(parts) for parts in displayed] == paths[:5]
            check_locations(issue, displayed, original)
            assert issue.get("memberPathsTruncated", False) == (len(paths) > 5)
    print("Matched tsc for 126 downstream field reads, including a sixth removal and a repair.")


def check_tagged_readers(root):
    """Compile narrowed reads that ordinary structural assignment still allows."""
    package = root / "tags"
    package.mkdir()
    run(package, "git", "init", "-q")
    (package / "package.json").write_text('{"name":"@sample/headers","exports":"./index.ts"}')
    source = package / "index.ts"
    tags = ['"private-a"', '"private-b"', '10', '20', 'true', 'false']
    client = ['import * as t from "./tags";']
    sites = {}
    for i, tag in enumerate(tags):
        client.append(f"declare const r{i}:t.Report;")
        for symbol, expression in [("Report", f"r{i}"), ("saved", "t.saved"), ("load", "await t.load()")]:
            key = f"form{i}"
            client.append(f"{{const row=({expression}).rows[0]; if(row.kind==={tag}) row.{key};}}")
            sites[len(client)] = symbol, key
    (root / "client.ts").write_text("\n".join(client))

    def revision(removed, reverse):
        records = [f'{{kind:{tag};id:number;' + ("" if i in removed else f"form{i}?:number") + "}"
                   for i, tag in enumerate(tags)]
        if reverse:
            records.reverse()
        source.write_text("type Change = " + " | ".join(records) + ";\n" +
                          "export interface Report {rows:readonly Change[]}\n" +
                          "export declare const saved:Report;\n" +
                          "export declare function load():Promise<Report>;\n")

    def compile_client(code):
        return run(root, "node", TSC, "client.ts", "--target", "es2022", "--module", "esnext",
                   "--moduleResolution", "bundler", "--strict", "--noEmit", "--pretty", "false",
                   code=code)

    revision([], False)
    original = source.read_text()
    assert not compile_client(0)
    run(package, "git", "add", "--", ".")
    for removed in ([0, 2, 5], []):
        revision(removed, True)
        output = compile_client(2 if removed else 0)
        misses = re.findall(r"client.ts\((\d+),\d+\): error TS2339:", output)
        expected = {sites[int(n)] for n in misses}
        assert len(expected) == output.count("error TS") == 3 * len(removed), output[:500]
        raw = zw(package, "dev", "review", "--worktree", "--public-api", "--strict", "--json",
                 code=1 if removed else 0)
        result = json.loads(raw)
        findings = result["impact"]["publicApi"]["issues"]
        assert len(findings) == result["reviewChecks"]["apiBreaks"] == (3 if removed else 0)
        observed = set()
        for finding in findings:
            assert finding["kind"] == "lost-member"
            displayed = [finding["memberPath"], *finding.get("additionalMemberPaths", [])]
            check_locations(finding, displayed, original)
            for path in displayed:
                assert path[:-1] == ["rows", "[]"]
                observed.add((finding["exportName"], path[-1]))
        assert expected == observed and "private-" not in json.dumps(findings)
    print("Matched nine missing reads from tagged variants and 18 valid reads after reordering.")


def main():
    options = ["string", "string | null", '"constant"', "unknown", "string[]",
               "{book:{size:number}}", "{book:{size?:number}}", "{book:{size:string}}"]
    reads = [("type-input", "const USE: next.NAME = {} as old.NAME;"),
             ("type-output", "const USE: old.NAME = {} as next.NAME;")]
    values = [("value-type", "const USE: typeof old.NAME = next.NAME;")]
    generic = [("type-input", "function USE<T>(x:old.NAME<T>):next.NAME<T>{return x}"),
               ("type-output", "function USE<T>(x:next.NAME<T>):old.NAME<T>{return x}")]
    cases = [(f"export type NAME={a};", f"export type NAME={b};", reads)
             for a in options for b in options]
    cases += [(f"export declare const NAME:{a};", f"export declare const NAME:{b};", values)
              for a in options for b in options]
    # Both versions are assignable. Removing a common field on just one
    # branch still breaks unguarded reads through each public entry shape.
    union = "{id:number;note?:string} | {id:string;note?:string}"
    partial = union.replace(";note?:string", "", 1)
    for pattern, use in [
        ("export interface NAME{row:ROW}", "function USE(e:next.NAME){return e.row.note}"),
        ("export declare const NAME: ROW;", "const USE=next.NAME.note;"),
        ("export declare function NAME():Promise<(ROW)[]>;",
         "async function USE(){return (await next.NAME())[0].note}"),
    ]:
        cases.append((pattern.replace("ROW", union), pattern.replace("ROW", partial),
                      [("lost-member", use)]))
    cases += [
        ("export type NAME={id:number;note?:string}", "export type NAME={id:string}",
         reads + [("lost-member", "function USE(row:next.NAME){return row.note}")]),
        ("export declare const NAME:{id:number;note?:string};", "export declare const NAME:{id:string};",
         values + [("lost-member", "const USE=next.NAME.note;")]),
        ("export declare function NAME():{id:number;note?:string};", "export declare function NAME():{id:string};",
         [("return-type", "const USE:typeof old.NAME=next.NAME;"),
          ("lost-member", "const USE=next.NAME().note;")]),
        ("export type NAME<T>={id:T}", "export type NAME<T>={id?:T}", generic),
        ("export type NAME<T>={id:T}", "export type NAME<U>={id:U}", generic),
        ("export interface NAME<T>{id:T}", "export interface NAME<T>{id:string}", generic),
        ("export type NAME<T=number>=T", "export type NAME<T=string>=T", reads),
        ("export type NAME<T=number>=T", "export type NAME<T>=T",
         [("type-arity", "type USE=next.NAME;")]),
        ("export type NAME<T,U>=[T,U]", "export type NAME<T>=[T]",
         [("type-arity", "type USE=next.NAME<string,boolean>;")]),
        ("export type NAME<T>=T", "export type NAME<T extends number>=T",
         [("type-constraint", "type USE=next.NAME<string>;")]),
        ("export type NAME<T extends number>=T", "export type NAME<T>=T",
         [("type-constraint", "type USE=next.NAME<number>;")]),
        ("export interface NAME {id:string;note?:string}", "export interface NAME {id:string}",
         [("lost-member", "function USE(row:next.NAME){return row.note}")]),
    ]
    with TemporaryDirectory(prefix="zw-public-shapes-") as folder:
        check_readers(Path(folder))
        check_tagged_readers(Path(folder))
        counts = [evaluate(Path(folder) / str(n), cases[n:n+24]) for n in range(0, len(cases), 24)]
    total, errors = map(sum, zip(*counts))
    print(f"Independent tsc agreed on {total} consumer uses of {len(cases)} exports, "
          f"{errors} failures and {total-errors} successes. All repairs accepted.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O for validation.")
    main()
