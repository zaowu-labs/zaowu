# ZaoWu Command Capability Matrix

This matrix keeps runnable commands coordinated across domains. It describes
what each command may read, write, execute, or send before future work expands
the CLI surface.

The file-read column describes inputs used by each command. In addition, the CLI may read local and global configuration to select `defaults.output`. Explicit output flags skip this presentation lookup. Help and version use no project preferences.

Legend:

- `none` means the command should not use that capability.
- `preview` means the command reports planned work first and needs confirmation
  before the sensitive action happens.
- `fixed` means only fixed diagnostic or Git commands are executed, never
  arbitrary user-provided shell.

| Command              | File reads                                                                                | File writes     | Git state | Shell execution   | Network          | Secrets           | Safety mode                         |
| -------------------- | ----------------------------------------------------------------------------------------- | --------------- | --------- | ----------------- | ---------------- | ----------------- | ----------------------------------- |
| `zw --help`          | none                                                                                      | none            | none      | none              | none             | none              | read-only                           |
| `zw help`            | none                                                                                      | none            | none      | none              | none             | none              | read-only                           |
| `zw --version`       | none                                                                                      | none            | none      | none              | none             | none              | read-only                           |
| `zw version`         | none                                                                                      | none            | none      | none              | none             | none              | read-only                           |
| `zw init`            | none                                                                                      | `zw.yml`        | none      | none              | none             | none              | preview, `--yes` to write           |
| `zw doctor`          | config path                                                                               | none            | none      | fixed diagnostics | none             | env presence only | read-only                           |
| `zw ai ask`          | optional file/stdin                                                                       | optional output | none      | none              | HTTP endpoint    | env presence/key  | HTTP/output preview, --yes to apply |
| `zw ai providers`    | none                                                                                      | none            | none      | none              | none             | env presence only | read-only                           |
| `zw auto validate`   | workflow file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw auto plan`       | workflow file                                                                             | none            | none      | none              | none             | none              | read-only planning                  |
| `zw auto run`        | workflow file                                                                             | declared file   | none      | blocked           | blocked          | none              | preview, `--yes` for bounded writes |
| `zw config show`     | config file                                                                               | none            | none      | none              | none             | no secret values  | read-only                           |
| `zw config path`     | config path                                                                               | none            | none      | none              | none             | none              | read-only                           |
| `zw config validate` | config file                                                                               | none            | none      | none              | none             | no secret values  | read-only                           |
| `zw config get`      | config file                                                                               | none            | none      | none              | none             | no secret values  | read-only                           |
| `zw config set`      | config file                                                                               | config file     | none      | none              | none             | rejects secrets   | preview, `--yes` to write           |
| `zw config migrate`  | config file                                                                               | config file     | none      | none              | none             | no secret values  | preview, `--yes` to write           |
| `zw data inspect`    | data file                                                                                 | none            | none      | none              | none             | none              | read-only                           |
| `zw data analyze`    | data file, selected document table or explicit stdin                                      | none            | none      | none              | none             | none              | read-only                           |
| `zw data compare`    | two files, worksheets or selected document tables                                         | none            | none      | none              | none             | none              | read-only                           |
| `zw data clean`      | data file                                                                                 | output file     | none      | none              | none             | none              | preview, `--yes` to write           |
| `zw data schema`     | data file                                                                                 | none            | none      | none              | none             | none              | read-only                           |
| `zw data sample`     | data file                                                                                 | none            | none      | none              | none             | none              | read-only                           |
| `zw data sheets`     | data file                                                                                 | none            | none      | none              | none             | none              | read-only                           |
| `zw dev status`      | git status                                                                                | none            | read-only | fixed git         | none             | none              | read-only                           |
| `zw dev review`      | Git diff or committed range, JS/TS, Python, project metadata and opt-in untracked sources | none            | read-only | fixed git         | with `--ai`      | with `--ai`       | local read-only; AI preview first   |
| `zw dev commit`      | staged git diff                                                                           | none            | read-only | fixed git         | with `--ai`      | with `--ai`       | local read-only; AI preview first   |
| `zw dev sync`        | branch and HEAD                                                                           | none            | modifies  | fixed git         | origin fetch     | none              | preview, discard acknowledgement    |
| `zw doc summary`     | document file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw doc extract`     | document file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw doc convert`     | document file                                                                             | output file     | none      | none              | none             | none              | preview, `--yes` to write           |
| `zw doc outline`     | document file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw doc scan`        | image or PDF                                                                              | none            | none      | local Swift OCR   | none             | none              | preview, `--yes` to recognize       |
| `zw doc search`      | document file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw doc compare`     | baseline and revision files                                                               | none            | none      | none              | none             | none              | read-only                           |
| `zw doc tables`      | document file                                                                             | none            | none      | none              | none             | none              | read-only                           |
| `zw plugin list`     | plugin directories                                                                        | none            | none      | none              | none             | none              | read-only                           |
| `zw plugin install`  | plugin target metadata                                                                    | plugin files    | none      | none              | none             | none              | preview, `--yes` to write later     |
| `zw plugin remove`   | plugin metadata                                                                           | plugin files    | none      | none              | none             | none              | preview, `--yes` to write later     |
| `zw plugin validate` | plugin manifest                                                                           | none            | none      | none              | none             | none              | read-only                           |
| `zw teach plan`      | optional topic file                                                                       | none            | none      | none              | none             | none              | read-only                           |
| `zw teach quiz`      | optional topic file                                                                       | none            | none      | none              | none             | none              | read-only                           |
| `zw web inspect`     | none                                                                                      | none            | none      | none              | URL with `--yes` | none              | preview, `--yes` for network        |
| `zw web fetch`       | none                                                                                      | none            | none      | none              | URL with `--yes` | none              | preview, `--yes` for network        |

Before adding a runnable command, update this matrix, the command catalog,
schema coverage, and command contract tests together.
