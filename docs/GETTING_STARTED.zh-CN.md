# 造物上手指南

造物把文档、表格、Git 和模型工具放在同一个命令行入口 `zw` 下。可以先在任意目录生成一份教学提纲，体验一次完整的本地任务。

```bash
zw teach plan "Git 暂存区"
```

输出包含学习目标、练习与检查项。这条命令使用本地模板，在空目录里也能运行。如果终端找不到 `zw`，可先查看[安装说明](GETTING_STARTED.md#install)。从源码运行时，在仓库根目录使用 `corepack pnpm --silent zw` 代替下文的 `zw`。

从 1.x 升级到 2.0.0 时，先[重新预览待确认的操作，检查脚本和依赖](UPGRADING_2.md)。运行 `zw --version` 核对当前终端使用的版本。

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

## 复核运费异常

以下示例使用开发版。在仓库根目录构建后运行。

```bash
corepack pnpm build
corepack pnpm --silent zw data analyze examples/data/deliveries.csv --metric freight --group-by region --trend day --correlate units --trace
corepack pnpm --silent zw doc summary examples/docs/deliveries.md --focus 运费 --points 2
corepack pnpm --silent zw doc search examples/docs/deliveries.md 运费 --context 1
```

运费中位数为 99.5 元。第 7 条记录的运费为 890 元，值得核对。12 月 4 日的日均值为 496.5 元，明显高于前后两天。复盘报告第 12 至 13 行解释了团队的处理决定。命令只读文件，异常记录仍参与统计。记录编号从表头后的第一条有效记录开始，含换行的单元格也只占一条记录。

`--metric` 选择数值列，其他三个比较选项可分别使用。趋势支持 `YYYY-MM-DD` 文本和 Excel 中有日历格式的原始日期序号。普通数字和纯时间不会被猜成日期。选择 `--display-values` 后，只按显示文本匹配 ISO 日期。每项比较都列出排除原因及前十个记录编号，先检查指标再检查比较列，每条记录只计一次。列名不匹配时，先用 `zw data schema 文件名` 查看。`--correlate` 用同一组完整数值对计算 Pearson 线性相关系数和 Spearman 秩相关系数。后者比较排列顺序，相等值取平均秩。少于三对或任一列恒定时，两项都返回 `null`。相关性不能说明因果关系。

在这份样例的 10 对观测中，Pearson 约为 −0.028，Spearman 约为 0.787。按件数和运费各自排序时，两者大致同向，原值之间的线性关系却很弱。`--trace` 会把第 7 条记录指回 CSV 第 8 行。先核对这笔 890 元的运费和文档证据，再决定如何解释差异。

## 按唯一编号核对两版表格

```sh
corepack pnpm --silent zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id
```

这组生成样本里，编号 `001` 的读数从 28 变成 29，分别位于 CSV 第 2 行和 Markdown 第 6 行。编号 `002` 被删除，`005` 是新增记录，另两条没有变化。移动行、调整列顺序不会算成修改。

第一个文件作为基准，第二个文件作为新版。Excel 选表分别用 `--sheet` 和 `--against-sheet`，文档表号分别用 `--table` 和 `--against-table`。连续 PDF 表格可传 `--table 2-4`。先用 `zw doc tables` 核对页码、表头和单位。对无边框 PDF 可加 `--borderless`。

键列需存在于两边，每条记录的键唯一且非空。按解析后的文本比较，`001` 和 `1` 不相同。Excel 使用存储值，单元格格式显示的前导零可能不在存储值里。未填单元格、缺失字段和 JSON 空值按空文本处理。新增和删除的列单独统计。若键重复会列出记录号，请核对原文或选择另一个唯一列。`--strict --json` 在存在差异时返回退出码 1，标准输出保留报告。每类最多展示 10 条示例，每条最多展示 5 个修改字段，统计覆盖全部记录。

## 审查待提交的代码

```bash
zw dev review --worktree
zw dev review --staged --json
```

例如把 `amount >= 100` 改为 `amount > 100`，本地审查会指出新行号并建议检查等于阈值的情况。结合需求测试 99、100、101。没有匹配的警告时，仍需运行项目测试。未跟踪文件只列出文件名。

### 检查改动有没有配套测试

将实现和测试一起暂存后，运行 `zw dev review --staged --strict`。如果改了 `packages/<包名>/src` 里的实现，却只删掉或注释掉原来的断言，审查会提示 `Tests not detected`。只在另一个包补测试，仍会提示 `Package tests not detected`，并列出需要核对的包。

若看到 `Disabled test marker added`，先按行号查看 `test.skip`、`it.todo` 等标记，再实际运行受影响的测试。这项检查根据改动判断，无法确认断言是否执行。

### 在 CI 中检查调用方

如果包供其他项目使用，发布前可以检查公开接口。

```sh
zw dev review --worktree --public-api
zw dev review --staged --public-api --strict --json
```

例如，把 `read(offset = 0)` 改成 `read(offset: number)` 后，仓库内可能没有报错，但其他项目的 `read()` 会失效。报告会给出包的导入路径、导出名和不再接受的参数个数。需要保留兼容性时，可以恢复默认值或补上重载。

`--public-api` 已包含 `--impact`。如果入口无法解析，请核对 `package.json` 的导出映射和所选 Git 版本。新文件尚未暂存时，可用 `--worktree --public-api --include-untracked` 明确纳入。严格模式会分别统计不兼容项和未完成的检查。即使参数数量不变，把可选的 `tag` 改成必填也可能让旧调用失败。报告会标出第几个参数不再兼容，并在能定位时显示字段路径。返回值新增 `null` 时，检查 `return-type`。如遇 `unknown-types`，请在依赖齐全的下游项目中编译验证。动态导出、复杂类型运算和运行时行为也需要单独测试。

如果导出的 `Options` 把 `limit` 改为必填，`type-input` 提醒你检查旧调用方传入的对象。如果原来必有的返回字段变为可选，`type-output` 提醒你检查读取该字段的代码。`lost-member` 会标出消失的可选属性。删除 `Page<T = string>` 的默认类型可能触发 `type-arity`，此时可以恢复默认类型，或给使用 `Page` 的代码补上类型参数。

例如，`load()` 异步返回一页读数。删掉每条读数的可选单位和备注后，原来读取 `rows[0].unit` 和 `rows[0].note` 的调用方会编译失败。审查会在同一条 `lost-member` 提示中列出 `rows[].unit` 和 `rows[].note`。一条提示最多展示 5 个位置。看到 `and more` 时，请对照下游编译结果继续检查。

遇到 `Buffer`、`AbortSignal` 或 `HTMLElement` 这类平台类型时，先看 `Type environments`。JSON 中每个需要比较类型的入口都带有 `typeEnvironment`。两个版本都声明了 `@types/node` 时，默认使用工具自带的 Node 20 类型。最近的 `tsconfig.json` 可以用 `types: []` 关闭自动选择。浏览器类型需要在 `lib` 中列出 `dom` 或由源码显式引用。实际项目使用其他版本时，请用原项目的依赖再编译一次。

只改调用方也可以用 `--impact`，例如把库函数的数字入参误写成字符串。报告会指出本次直接改动的调用位置。语法错误可能使依赖它的文件无法完成类型检查。

在干净的 CI 检出中，运行 `zw dev review --base origin/main --impact --strict --json`。工具从共同祖先检查到当前已提交的 HEAD，忽略暂存区和工作区。先确保本地已有目标引用和足够的提交历史。浅克隆缺失历史时会提示错误，工具不会自行拉取。若同名分支和标签冲突，使用 `refs/heads/main` 这类完整名称。

运行 `zw dev review --staged --impact --strict --json`，对比暂存区与 HEAD。检查尚未暂存的改动时换成 `--worktree`，此时以暂存区为基线。看到 `caller.ts:2:3 TS2345` 时，先核对第 2 行第 3 列的参数，再查列出的上游改动。出现警告、新增调用错误或受限调用方时，进程退出码为 1，报告保留在标准输出。参数或读取错误写到标准错误。AI 审查需分开运行。

Python 项目也使用同一条命令。例如把 `def score(n, weight=1)` 改为 `def score(n, *, weight=1)`，原来的 `score(12, 3)` 会触发 `too-many-positional`。将调用改成 `score(12, weight=3)` 后重新审查。`impact.python` 单独列出静态检查过的调用、跳过的调用和无法解析的文件。造物不会导入或运行被审查的 Python 代码。动态分派、装饰器、运行时路径和参数展开仍需项目测试验证。

审查也会跟踪函数体内直接导入的别名。假设函数改为 `def report(path, *rows, unit)`，原来的 `report(path, *rows)` 无法传入必填的关键字参数 `unit`。可以改成 `report(path, *rows, unit="ms")`。如果调用还有 `**options`，结果可能取决于字典里的键。即使严格模式通过，也要核对报告开头标出的跳过项。

新建了模块，还没加入暂存区时，可以显式选择本地读取

```sh
zw dev review --worktree --impact --include-untracked
```

默认只列出未跟踪路径。加上该选项后，本地检查会读取 Git 未忽略的 JS、TS、Python 和支持的项目配置，其他文件只列名称。`impact.untracked.included` 列出实际纳入的路径。不会自动暂存，也不能与 AI、分支或暂存区审查混用。严格模式保留未暂存文件提醒。若遇到链接、二进制内容、文件变动或超限，先处理该输入或去掉这个选项。

每份快照最多 8 MiB，最多包含 2048 个受 Git 跟踪的 JS/TS、Python、package.json 和 tsconfig.json 文件。审查追踪相对导入、再导出、仓库包明确导出的路径、最近一层配置中直接声明的路径别名和源码到输出目录的映射。继承的配置、第三方类型和项目插件不参与检查。仍需运行项目自己的类型检查和测试。

## 从文档表格追查异常值

在构建好的仓库根目录中，先查看有哪些表格，再将选中的一张表传给统计命令。

```bash
corepack pnpm --silent zw doc tables examples/docs/measurements.html
corepack pnpm --silent zw data analyze examples/docs/measurements.html --table 1 --metric value --group-by series --fill-merged series --trend day --trace
corepack pnpm --silent zw doc tables examples/docs/measurements.html --table 1 --raw --fill-merged series | \
  corepack pnpm --silent zw data analyze --stdin --metric value --group-by series --trend day --trace
```

A 组的 10 和 14 平均为 12。B 组只有一个有效读数 28。第 4 条记录需要复查。用 `--table 1 --trace` 直接分析时，报告指向原表第 5 行第 3 列，表头占第 1 行。前面的备注中有换行，所以该记录位于传输的 CSV 第 6 行。直接分析 Excel 时，报告显示工作表的原始行号。JSON 数组下标从 0 开始。

支持 Markdown、HTML、Word 正文表格和有完整网格线及文本层的 PDF，第一行用作表头。可先用 `zw doc tables report.pdf` 核对页码和表号，再运行 `zw data analyze report.pdf --table 1 --metric value --trace`。请将 `value` 换成实际列名。找不到表格时检查边线和文字层，扫描件可用 `zw doc scan` 提取文字。

跨页表格先用 `zw doc tables report.pdf` 核对**表号和页码**。例如第 2 到第 4 张表分别位于第 3、4、5 页，且表头完全相同。确认含义和单位一致后可以执行

```bash
zw doc tables report.pdf --table 2-4 --raw
zw data analyze report.pdf --table 2-4 --metric value --trace --json
```

范围按表号指定。每页的首行只用作表头，输出 CSV 只有一个表头。分析结果中的 `documentTable.segments` 保留各页的起始记录号和记录数，`trace` 保留原表行列。跳页、同页多张入选表、列名不同等情况会停止合并。无边框表请在预览和分析时都加 `--borderless` 并复核识别结果。

直接分析时每个表头都需要有名称且互不重复。合并区域默认只保留左上角的值。只有确认某一列表示分组标签时才使用 `--fill-merged`。对金额列重复填值会改变统计结果。多表文档导出 CSV 时需指定 `--table`。嵌套表格请先在原文中拆开。

## 核对无边框表格与分组趋势

文字可以选中、表格没有网格线时，先运行 `zw doc tables checks.pdf --borderless`。核对页码、行数、首行表头和列位置。推断结果会显示 `inferred: true`。直接分析时保留 `--borderless`，以免两次使用不同的表号。无稳定对齐的段落、合并行和扫描图片不适合这种方法。

```bash
zw data analyze checks.pdf --borderless --table 1 --metric score --group-by bench --trend day --trace
corepack pnpm --silent zw data analyze examples/data/bench-series.csv --metric score --group-by bench --trend day
```

第二条命令使用仓库中的模拟读数。两组各上升 10，但较低读数组的样本占比从 1/6 升到 5/6，整体均值从 68.33 降到 31.67。按首日组别占比重算，末日均值为 78.33。组内均值变化贡献 +10，样本占比变化对应 −46.67，两项相加就是整体均值变化 −36.67。这个估算描述样本构成对均值的影响，不能证明因果关系。首尾任一天缺失分组标签或两天的组别集合不一致时，报告仅显示可核对的组别和读数。

至少有两个有效日期时，`--trend` 会给出首尾均值差、最高和最低日期，以及区间内缺少有效数据的天数。缺测日不补零。起始均值为零或负数时只报告差值并解释为何不显示百分比。即使两个显示值因舍入看起来相同，方向也按舍入前的数值判定。

如果拿到的是分批汇总表，一行代表一个批次的平均分，可以用该批次参与计算的样本数加权。

```sh
corepack pnpm --silent zw data analyze examples/data/bench-batches.csv --metric score --weight samples --group-by bench --trend day
```

四个批次按行等权时，日均分从 45 升到 55。按样本量加权后，日均分从 68.33 降到 31.67，与上面 12 条明细一致。报告同时列出两种结果，便于核对。请确认每行给出的是均值，权重是计算该均值时实际使用的样本数。批次总分不能直接套用这个算法。

加上 `--trace` 可查看权重缺失、为零、为负或无法准确读取的原始位置。筛选先于加权执行。没有可用的正权重时，命令会报错并提示检查数据。分位数和标准差仍按原始行计算。

每个数值列都会给出样本标准差。只有记录顺序有意义时才运行 `zw data analyze readings.csv --metric value --sequence --trace`。一阶自相关使用输入顺序，不按日期自动排序。遇到缺失值或异常文本，先沿 `--trace` 查看原始位置，再决定如何处理。不要为了得到系数直接删除缺口。

## 读取扫描件

仓库提供了自行生成的双页图片 PDF。构建后运行第一条命令预览。第二条会在安装了 Swift 的 macOS 上调用本机 Apple Vision，使用中英文识别，不上传文件。

```bash
corepack pnpm --silent zw doc scan examples/docs/scan.pdf --focus 周五
corepack pnpm --silent zw doc scan examples/docs/scan.pdf --focus 周五 --yes
```

核对第 1 页的双栏阅读顺序和第 2 页的“周五”摘录。问号表示该行置信度低于 0.7。用 `--layout rows` 保留表格同行内容，用 `--layout columns` 按先左后右的顺序读双栏。输入可为 PDF、PNG 或 JPEG，最大 20 MiB。超过 12 页时，用 `--pages 1-12` 分批识别。需要让确认操作与预览内容一致时，复制预览中含 `--plan-fingerprint` 的命令。

## 排查漏检、断行和公式变更

```sh
corepack pnpm --silent zw doc search examples/docs/wrapped.md 发布日期 --join-lines --context 1
```

示例中的“发布”和“日期”在第 3、4 行。运行 `zw doc summary examples/docs/wrapped.md --focus 发布日期` 也能找到这段原文。聚焦摘要会自动识别 Markdown、纯文本和文字层 PDF 中的自然断行。两行都会标出，`--json` 返回 `line`、`endLine` 和原文。默认搜索仍逐行匹配。跨行搜索支持 Markdown、纯文本和有文字层的 PDF。多栏 PDF 请核对提取顺序。

审查独立文件时，运行 `zw dev review --worktree --impact`。即使改动文件没有导入本地模块，也会检查赋值类型、参数和声明冲突等问题。新增文件需要再加 `--include-untracked`。独立检查的文件单独计数。把必填回调改成可选项后，检查调用方是否处理了缺失情况。报告中的 `nullability` 表示访问或调用的值可能为空，`return` 表示应当返回值的函数或访问器缺少返回值。

```sh
zw data inspect before.xlsx --sheet Readings
zw data compare before.xlsx after.xlsx --sheet Readings --against-sheet Readings --key id --formulas
```

默认按保存的值核对。看到 `Readings!AB6` 缺少结果时，可在原应用中重新计算并保存。若只关心计算规则的变化，用 `--formulas` 直接核对两个工作表的公式文本，未使用公式的单元格仍按存储值核对。需要普通表头和唯一键，不支持数组公式。造物不会执行公式。公式示例可能包含原文，分享报告前请检查。

## 核对全部结果

在仓库根目录运行以下示例。安装后可用 `zw help --search 逐行输出` 找到对应命令。

```sh
corepack pnpm --silent zw doc search examples/docs/wrapped.md 发布日期 --join-lines --context 1 --jsonl
corepack pnpm --silent zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id --jsonl
```

第一条命令会返回第 3 至 4 行的命中和合并后的上下文。第二条命令会给出 `001` 在两份文件中的位置、分数从 `28` 到 `29` 的变化，以及删除的 `002` 和新增的 `005` 的完整行。末行应显示新增、删除、修改各一条，另有两条未变。

每行都是一个 JSON 对象。先核对首行的版本和命令，再逐行读取。缺少最后的 `summary` 时丢弃这批结果。对比时加 `--strict`，有差异会返回退出码 1，末行有 `strictPassed: false`。表格值沿用现有的去首尾空白规则，公式模式可能包含完整公式。分享前请检查内容。

如果下游程序需要一个完整的 JSON 对象，把搜索示例里的 `--jsonl` 换成 `--json` 即可。两种格式都能分批写入管道。读取完成后请检查退出码。遇到 `OUTPUT_WRITE_FAILED` 时，丢弃不完整的结果，检查磁盘空间和接收程序。如果命令还会保存文件，重试前先确认文件是否已经写好。

大改动可先运行 `zw dev review --worktree --impact`。开头分开统计具体行的警告和大改动块，并列出建议优先检查的位置。报告会区分测试、脚本和其他路径。看到 `also lines 8–10` 时，除了首行，还要核对第 8 到 10 行。同一规则在一个改动块里只计一次警告。`--json` 保留每条发现，`lineEvidence` 最多列出前 49 行和最后一行，`omitted` 标明省略数量。严格检查按全部发现判定。

例如，文件顶部写了 `import { rename as move } from 'node:fs'`，本次只在文件末尾新增 `move(src, dst)`。普通审查和提交预览只能看到补丁附近的代码。加上 `--impact` 或 `--public-api` 后，工具可以从所选版本识别别名，并排除同名的局部参数。动态生成的方法名和经过多层封装的调用仍需人工核对。

检查配套测试时，`--impact` 会排除能确认只改了语句之间普通注释或空行的文件。仅改测试注释无法消除源码变更的缺测试提示。新增测试文件需要暂存，或用 `--worktree --impact --include-untracked` 纳入审查。

## 从阈值改动查到实验记录

从仓库根目录运行下面的示例。A 组有两条可用读数，平均值为 0.0013。B 组有一条可用读数，第 4 行的 `pending` 会被单独列出。

```sh
corepack pnpm --silent zw data analyze examples/data/calibration.jsonl --metric elapsed --group-by rig --trace
corepack pnpm --silent zw data analyze --stdin --format jsonl --metric elapsed --trace < examples/data/calibration.jsonl
```

`.jsonl` 和 `.ndjson` 每行写一个 UTF-8 对象。空行不参与统计，行号按原文件计算。采样也会检查末尾的记录。如果 JSON 或逐行 JSON 在同一条记录里重复使用列名，请先确认应保留哪个值，再修正源文件。输出选项 `--jsonl` 只用于文档搜索和数据比对。

用 `zw dev review --worktree --strict` 检查阈值改动。例如把 `dt < 1.25e-3` 改成 `dt < 0.0015` 会触发提醒。只把 `1.25e-3` 改写成 `0.00125` 不会触发提醒。用 `zw doc search report.pdf tolerance --context 2` 核对报告，每条结果附页码，上下文只取所在页的原文。执行 `corepack pnpm eval:workflows` 可用临时 Git 仓库、自动生成的 PDF 和本地日志复现完整流程。

## 多层表头与联合键

```sh
zw doc tables examples/docs/trials.html --header-rows 2
zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
zw data compare examples/data/measurements-before.csv examples/docs/measurements.html --against-table 1 --key series --key day --fill-merged series
```

先用前两行生成列名，再按系列统计末次读数。A 组均值为 12，B 组均值为 16。第 6 行第 4 列的 pending 没参与计算。最后一条命令用系列和日期共同定位记录。A 组在 2 月 29 日的读数从 12 改为 14。3 月 1 日的系列从 C 变成 B，报告会列出一次删除和一次新增。遇到重名、空白或跨越表头和数据区的合并单元格，先用 `zw doc tables 文件名 --json` 核对原始结构。

### Excel 里的两行表头

下面用 `trials.xlsx` 代表你自己的工作簿。可以把上面的 [HTML 示例](../examples/docs/trials.html) 按原样放进一张空表，从 C4 开始，保留合并区域，把编号 `01`、`02` 存成文本。先运行 `zw data inspect trials.xlsx`。若提示 C4:C5 合并，先看原表，确认第几行开始才是记录。

```sh
zw data inspect trials.xlsx --header-rows 2 --json
zw data analyze trials.xlsx --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
zw data compare trials.xlsx examples/docs/trials.html --header-rows 2 --against-table 1 --against-header-rows 2 --key series --key run --fill-merged series --strict
```

第一条命令的 `headerGrid` 保留两行原始标签，`columns` 给出可用列名。第二条命令只在纵向合并的范围内补齐 `series`，会指出 F9 的 `pending` 未参与计算。如果样例完整保留，最后一条命令能按系列和编号匹配全部 4 条记录。工作簿和文档的表头行数分别指定。

导出前请核对 `zw data clean trials.xlsx --header-rows 2 --raw`。导出只保留一行组合列名，正文的空格子保持为空。一行只有错误值或没有保存计算结果的公式时，分析仍保留这条缺失记录，`--sequence` 不会把两边的读数当成连续观测。若提示单元格在保存范围外，请把原表另存为完整副本再试。工具会在输出记录或写出文件前停止。

### Word 和 Excel 里的编号能否逐个对上

假设 Word 第一张表和 Excel 工作表都有唯一的 `id` 列，可以先查看表格，再逐行核对。

```sh
zw doc tables readings.docx --json
zw data sample readings.xlsx --json
zw data compare readings.docx readings.xlsx --table 1 --key id --strict --jsonl
```

最后一条命令会把核对结果写成每行一条的 JSON。若报 `DOCUMENT_READ_FAILED` 或 `DATA_READ_FAILED` 且提示编码异常，请按 `why` 里的文件路径找到受损输入，从原始文档另存一份，再重新核对。文件内部的 XML 支持 UTF-8 和带字节序标记的 UTF-16。Excel 会检查整个工作簿的 XML 编码，其他工作表损坏也可能中止读取。遇到这类读取错误时，标准输出为空，不能把空输出当成两表一致。请检查退出码和末尾汇总里的 `identical`。

## 改名后核对字段和记录

执行 `zw dev review --worktree --impact --strict`，检查旧的索引访问，例如 `row['sample_id']`。看到 TS7053 时，先查看指定调用位置，再核对上游字段和键的类型。用 `zw doc search guide.docx sample_id --context 1` 查找迁移说明。行号对应 `zw doc convert guide.docx --format text --raw` 的输出，链接只匹配可见标签。

用仓库自带样本核对两版日志。

```sh
corepack pnpm --silent zw data compare examples/data/calibration.jsonl examples/data/calibration-revised.csv --key rig --key run --map-column rig=device --map-column elapsed=duration_s
```

`rig` 改成了 `device`，`elapsed` 改成了 `duration_s`。按旧表的 `rig` 和 `run` 联合定位，A 组第 002 次测量从 0.0014 变成 0.0015，原文件第 3 行对应新文件第 4 行。其余三条记录保持一致。

每个 `--map-column 旧列名=新列名` 只确认一对同含义、同单位的字段。`--key` 和 `--fill-merged` 使用旧表列名。只改名或调整顺序时 `--strict` 可以通过。值变动、记录增删、未配对的列增删仍会返回 1。重复、缺失或占用了其他同名列的映射会在输出记录前被拒绝。先用 `zw data sample` 或 `zw doc tables` 核实两侧表头。

## 追踪一次状态改名

状态范围从 `active | idle` 改成 `ready | idle` 后，用 `zw dev review --worktree --impact --strict` 检查仍然依赖旧值的调用方。TS2367 指向类型无法相等的比较，TS2678 指向类型不兼容的 `case`。核对分支意图，修复后再次审查。

```sh
corepack pnpm --silent zw doc search examples/docs/status.md active --whole-word --context 1
corepack pnpm --silent zw doc summary examples/docs/status.md --focus active --whole-word
corepack pnpm --silent zw data analyze examples/data/status.csv --where phase=active --metric ms --trace
```

搜索和摘要都指向第 5 行。全词匹配忽略大小写，保留词内下划线，不对连续中文自动分词。分析从 7 条记录中选出 4 条，3 个有效值平均为 12 毫秒。原始记录 4 位于第 5 行，值为 `pending`。

在 `--where phase=active` 后追加 `--where run=005 --where run=006`，可把范围缩小到两次运行，均值为 13 毫秒。同列满足任意一个条件即可，不同列需要同时满足。筛选按去除首尾空白后的文本区分大小写，`--where phase=` 选取缺失项。若没有匹配，先用 `zw data sample` 核对拼写和前导零。筛选值会出现在报告里，也可能保留在命令历史中。详见[任务说明与边界](experience/ZW_STATUS_MIGRATION.md)。

默认分组保留原始单元格，合并标签下的空白行可能漏算。看到提示后，先确认纵向合并区域内的记录都属于同一组，再用 `--fill-merged` 指定标签列。普通空白仍然保留。下方的文档示例选中第 3、4 行，均值为 12。

例如 Excel 里 A 组标签跨两行，分数分别是 10 和 30。运行 `zw data analyze trials.xlsx --metric score --group-by team --fill-merged team --trace` 后，两条记录都会计入 A 组，均值为 20。用 `zw data compare prior.csv trials.xlsx --key team --key run --fill-merged team --strict` 按组名和编号与 CSV 核对。指标、权重、趋势日期和相关分析所用的列需要每条记录有独立的值，遇到合并单元格请在副本中逐行核实。

```sh
corepack pnpm --silent zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --where series=A --fill-merged series --trace
```

## 检查 JSON 字段类型

在源码仓库里运行以下命令，可以找到数值被写成字符串的位置。

```bash
corepack pnpm --silent zw data compare examples/data/calibration.jsonl examples/data/calibration-typed.jsonl --key rig --key run --json-types --strict
```

两份文件第 2 行的设备都是 `B`，批次都是 `001`。`elapsed` 从数字 `0.00125` 变成了字符串 `"0.00125"`。严格检查会返回退出码 1，报告显示 1 个单元格变化，另有 3 条记录一致。去掉 `--json-types` 后按文本比较，4 条记录全部一致。两边都需要使用 JSON、JSON Lines 或 NDJSON。如果键本身变了类型，会分别列出移除和新增的记录。

## 核对两版说明的变化

```sh
corepack pnpm --silent zw doc compare examples/docs/status.md examples/docs/status-revised.md --context 1
zw doc compare draft.docx final.pdf --strict --jsonl
```

示例中，第 5 行从要求导入前替换旧状态，改成了新导入直接使用 `ready`。减号行标出旧稿，加号行标出新稿。`--context 1` 保留前后各一行。把 `--strict` 加入自动检查后，发现差异会返回退出码 1，完整报告仍写入标准输出。输入文件无法读取时，错误写入标准错误。

[文档对比](experience/ZW_DOC_COMPARE.md)支持 Word、带文字层的 PDF 和其他受支持的文档，PDF 会标出原页码。判断范围是提取到的文字。字体、图片、版面和链接背后的地址变化可能不会体现在结果中。`--ignore-space-change` 会忽略行首尾的空格和制表符，并合并行内连续空格与制表符。检查代码缩进时请保留默认设置。如果大量重复行导致计算超限，可按相同章节分开核对。按标识列核对数据请使用 `zw data compare`。
