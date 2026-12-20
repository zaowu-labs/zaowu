# Upgrading to ZaoWu 2.0

## 从 1.x 升级

升级前保留当前版本号及锁文件。使用[安装指南](GETTING_STARTED.md#install)更新 CLI，在终端运行 `zw --version` 和 `zw doctor --json`。版本应为 `2.0.0`。只使用命令行时，原来的命令名和 `zw.yml` 配置版本保持不变。

1. 重新运行尚未确认的操作，去掉 `--yes` 和旧的 `--plan-fingerprint`，核对最新预览里的文件、网络目标和执行顺序。只使用新预览给出的确认命令。旧的审批凭据不能沿用。
2. 使用自动生成列名的脚本，先用 `zw data inspect <文件> --json` 核对 `headerAdjustments`。重复列名的编号可能变化。原始列名优先保留。
3. 使用 TypeScript 的项目请同步升级直接依赖的 `@zaowu-labs/*` 包。更新审批计划类型、错误处理和文件格式分支，再运行项目的类型检查和测试。输出中断后先检查目标文件，再决定是否重试。
4. 比较两个 JSON 数据源时，可用 `--json-types` 识别字段类型变化。[中文示例](GETTING_STARTED.zh-CN.md#检查-json-字段类型)展示了数字变成字符串的情况。

## Before updating

Keep your current lockfile and CLI version for reproducible builds. Follow the [installation guide](GETTING_STARTED.md#install), including the command-scoped option for npm 12 when needed. Check `zw --version` for `2.0.0` and run `zw doctor --json`. Existing command names, `zw.yml` version 1 and the JSON envelope version remain in use.

### Refresh pending approvals

Preview each pending action again from the original input. Omit `--yes` and the old `--plan-fingerprint`. Review the affected paths, network destinations and ordered actions before using the new confirmation command. Editing an old plan or replacing only its algorithm name cannot authorize execution. Stale plans fail with `OPERATION_PLAN_MISMATCH`.

### Check scripts and library consumers

Update all directly used `@zaowu-labs/*` packages together. Rebuild downstream code and run the tests that cover each integration. The [consumer checks against 1.4.0](reviews/2026-12-20-public-field-declarations.md) identified three changes that can break TypeScript assignments.

| Contract                                     | Required change                                                                                                                                                                                                         |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OperationPlan` and workflow or sync results | Accept `sha256-v2` for new plans. Rebuild plans with current APIs. The verifier still accepts a legacy plan as input to report a migration error.                                                                       |
| `ZaoWuErrorCode` and error handlers          | Handle `OUTPUT_WRITE_FAILED` in exhaustive mappings. A failed report can follow a completed file write. Inspect the destination before retrying. For JSON Lines, require the final summary before accepting the stream. |
| `DataTable.format` and `loadDataTable`       | Add a `jsonl` case for `.jsonl` and `.ndjson`. Plain JSON arrays still use `json`.                                                                                                                                      |

Check generated column selectors with `zw data inspect <file> --json`. The reader reserves literal names before assigning generated names. A header of `ms,ms,ms_2` becomes `ms,ms_3,ms_2`. Review `headerAdjustments` and preview exports again.

Strict review now recognizes additional caller errors and compound conditions. Inspect the report on stdout when a completed strict check exits 1. For JSON comparisons, [typed comparison](GETTING_STARTED.md#check-json-field-types) is opt-in. Existing text comparisons keep their default behavior.
