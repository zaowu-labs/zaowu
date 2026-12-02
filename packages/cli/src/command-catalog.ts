/** CLI input and discovery metadata. Domain packages own behavior and sensitivity. */
export interface CommandEntry {
  maxTargets: number | null;
  options: readonly string[];
  exampleArgs: readonly string[];
  summaryZh: string;
  keywords: string;
}
const command = (
  maxTargets: number | null,
  options: readonly string[],
  exampleArgs: readonly string[],
  summaryZh: string,
  keywords = ''
): CommandEntry => ({ maxTargets, options, exampleArgs, summaryZh, keywords });

const confirm = ['--dry-run', '--plan-fingerprint', '--yes'];
const sheet = ['--sheet', '--display-values'];

export const COMMAND_CATALOG: Readonly<Record<string, CommandEntry>> = {
  init: command(0, [...confirm], [], '初始化项目配置，预览配置文件'),
  doctor: command(
    0,
    ['--strict'],
    [],
    '诊断环境，检查安装和工具链',
    'installation setup troubleshooting'
  ),
  'ai:ask': command(
    null,
    [...confirm, '--file', '--stdin', '--model', '--provider', '--output', '--raw'],
    ['Explain Git staging', '--provider', 'echo'],
    '向模型提问，本地回显或读取文件'
  ),
  'ai:providers': command(0, ['--provider'], [], '列出 AI 模型提供商和配置状态'),
  'auto:plan': command(1, ['--strict'], ['workflow.yml'], '预览自动化工作流的步骤与权限'),
  'auto:run': command(1, [...confirm], ['workflow.yml'], '预览或执行自动化工作流'),
  'auto:validate': command(1, ['--strict'], ['workflow.yml'], '检查自动化工作流配置和权限'),
  'config:get': command(1, [], ['project.name'], '读取一个配置项'),
  'config:migrate': command(0, [...confirm], [], '预览配置迁移'),
  'config:path': command(0, [], [], '定位当前配置文件路径'),
  'config:set': command(2, [...confirm, '--global'], ['project.name', 'weekly'], '预览修改配置项'),
  'config:show': command(0, [], [], '查看生效的项目和全局配置'),
  'config:validate': command(0, ['--strict'], ['--strict'], '验证配置，检查拼写和无效值'),
  'data:analyze': command(1, [...sheet], ['orders.csv'], '统计表格数量、最小值、最大值和均值'),
  'data:clean': command(
    1,
    [...confirm, '--output', ...sheet, '--raw'],
    ['orders.csv', '--output', 'clean.csv'],
    '清洗表格，预览导出 CSV 或 TSV',
    'spreadsheet trim whitespace export CSV TSV'
  ),
  'data:inspect': command(1, [...sheet], ['orders.csv'], '查看表格行列、字段和缺失值'),
  'data:sample': command(
    1,
    ['--rows', ...sheet],
    ['orders.csv', '--rows', '3'],
    '抽样查看表格的前几行数据',
    'spreadsheet table Excel CSV TSV XLSX JSON preview first rows'
  ),
  'data:schema': command(
    1,
    [...sheet],
    ['orders.csv'],
    '推断表格字段类型，查看样例与空值',
    'spreadsheet column types missing values'
  ),
  'data:sheets': command(
    1,
    [],
    ['orders.xlsx'],
    '列出 Excel 工作表名称',
    'spreadsheet worksheets tabs workbook'
  ),
  'dev:commit': command(
    0,
    [...confirm, '--ai', '--model', '--provider'],
    [],
    '根据暂存区改动准备 Git 提交说明'
  ),
  'dev:review': command(
    0,
    [...confirm, '--ai', '--model', '--provider', '--staged', '--worktree'],
    ['--staged'],
    '审查 Git 暂存区代码改动'
  ),
  'dev:status': command(0, [], [], '查看 Git 仓库状态和未跟踪文件'),
  'dev:sync': command(0, [...confirm, '--discard-local'], [], '预览 Git 分支同步'),
  'doc:convert': command(
    1,
    [...confirm, '--format', '--output', '--raw'],
    ['report.md', '--format', 'text', '--raw'],
    '转换文档，导出 Markdown 或纯文本'
  ),
  'doc:extract': command(
    1,
    [],
    ['report.html'],
    '提取文档标题、来源链接和元数据',
    'document headings links URLs sources metadata frontmatter code blocks'
  ),
  'doc:outline': command(1, [], ['report.md'], '列出文档标题层级与大纲'),
  'doc:search': command(2, [], ['report.md', 'budget'], '在文档中搜索关键词和行号'),
  'doc:summary': command(
    1,
    [],
    ['report.md'],
    '生成文档摘要，概括报告内容',
    'summarize document report'
  ),
  'plugin:install': command(
    1,
    [...confirm, '--source'],
    ['hello-tools', '--source', './hello-tools'],
    '预览安装本地插件'
  ),
  'plugin:list': command(0, [], [], '列出已安装插件'),
  'plugin:remove': command(1, [...confirm], ['hello-tools'], '预览移除本地插件'),
  'plugin:validate': command(1, ['--strict'], ['./hello-tools'], '验证插件清单'),
  'teach:plan': command(null, [], ['Git staging'], '根据主题或教材生成教学计划、大纲'),
  'teach:quiz': command(
    null,
    ['--count', '--format'],
    ['lesson.md', '--count', '5'],
    '根据教材生成练习题和测验'
  ),
  'web:fetch': command(1, [...confirm], ['https://example.org'], '预览获取网页正文'),
  'web:inspect': command(1, [...confirm], ['https://example.org'], '预览检查网址和 HTTP 响应头'),
};
