# 造物上手指南

造物把文档、表格、Git 和模型工具放在同一个命令行入口 `zw` 下。可以先在任意目录生成一份教学提纲，体验一次完整的本地任务。

```bash
zw teach plan "Git 暂存区"
```

输出包含学习目标、练习与检查项。这条命令使用本地模板，在空目录里也能运行。如果终端找不到 `zw`，可先查看[安装说明](GETTING_STARTED.md#install)。从源码运行时，在仓库根目录使用 `corepack pnpm --silent zw` 代替下文的 `zw`。

## 按任务找命令

从 1.4.0 起，可以用中文或英文关键词查找命令。想抽查表格时，可以直接这样查：

```bash
zw help --search 表格抽样
zw help doc --search links
zw help data sample
```

第一条会给出 `zw data sample orders.csv --rows 3`。把文件名换成自己的即可运行。短表格按列显示，空单元格显示为 `""`。较宽的表格逐行列出字段，完整保留长内容。用 `zw doc extract 文件.md` 可以直接查看文档标题、链接目标和文首元数据。

在已初始化的项目中，`zw config set defaults.output json` 可预览把默认输出改为 JSON。按预览中的确认命令保存后，普通命令的成功结果和错误都会使用 JSON。随时加 `--human` 可临时切回可读报告；需要管道原文时，对支持的命令使用 `--raw`。帮助和版本默认保持可读。

## 从自己的文件开始

在源码仓库内，可以直接使用自带样例。使用已安装的 CLI 时，把路径换成自己的文件。

```bash
zw doc outline examples/docs/report.md
zw data inspect examples/data/sales.csv
zw data sample examples/data/sales.csv --rows 1 --json
```

第一条命令列出报告章节。第二条检查表格规模与列名。第三条输出一条 JSON 记录，其中 `region` 为 `north`，`amount` 为字符串 `1200`。这些操作均在本地完成。

## 保留 Excel 里的订单编号

以下用法适用于当前开发版。假设订单编号在 Excel 中显示为 `00007`，其底层数值可能是 `7`。先列出工作表，再选择需要的表示形式。

```bash
zw data sheets orders.xlsx
zw data sample orders.xlsx --sheet Orders --display-values --rows 3
zw data clean orders.xlsx --sheet Orders --display-values --output orders.csv
```

把 `Orders` 换成第一条命令列出的表名。第三条先显示目标路径、清洗统计和确认命令。核对后复制整条确认命令即可创建文件。若目标文件已存在，请换一个文件名。计算金额或百分比的均值时，默认读取底层数值。

## 核对订单数据和报告来源

开发版的 `zw data sample orders.json --json` 会保留长订单号原文，包括嵌套字段中的编号。对 CSV 或 JSON 运行 `zw data analyze` 时，数量 `1,000` 和 `2,000` 的均值是 `1500`。金额和百分比单独识别。超出数值范围或会丢精度的单元格会按列报告跳过数量。

用 `zw doc extract report.html --json` 可核对原文链接，`zw doc convert report.html --format markdown --raw` 可导出带链接的正文。用文件生成练习时，`zw teach quiz ./lesson.md --count 5` 会说明实际题数。材料不足时，补充不同的知识点即可增加题数。

## 把报告正文交给模型

开发版的 `--raw` 可以把转换后的正文直接交给下一条命令。先用 Echo 检查模型将收到的内容。

```bash
zw doc convert examples/docs/report.md --format text --raw | zw ai ask "提取待办事项" --stdin --provider echo --raw
```

Echo 在本地回显输入。需要实际生成答案时，可选择已配置的 OpenAI、Anthropic 或 Ollama。网络请求先显示预览，确认时要重新提供相同的管道输入。密钥通过环境变量设置。[模型配置与工作流示例](WORKFLOWS.md)

## 检查运行环境和工作流

```bash
zw doctor
zw help auto plan
zw auto plan examples/workflows/message.yml --strict --json
```

开发版的 `--strict` 适合 CI。规划成功且步骤均可运行时，报告包含 `"strictPassed": true`。有警告或步骤被阻止时，退出码为 1，完整报告仍写入标准输出。需要保存项目偏好时，运行 `zw init` 预览配置，再按提示创建。

配置检查也支持 `zw config validate --strict --json`。例如将 `defaults.output` 写成 `xml` 时，报告会标出文件和字段，退出码为 1。项目只声明个别设置时，其余设置可继承全局值。用 `zw config set` 改一个字段会保留其他字段的继承关系。`zw config migrate` 的预览会列出规范化后写入文件的实际值。
