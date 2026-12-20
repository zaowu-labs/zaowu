import { action, confirm, type DomainEntries, streamQuery } from './entry.js';

const comparisonExample = [
  'examples/data/readings-before.csv',
  'examples/docs/readings-after.md',
  '--against-table',
  '1',
  '--key',
  'id',
] as const;
const sheet = ['--sheet', '--display-values', '--header-rows'] as const;

export const dataCommands: DomainEntries<'data'> = {
  'data:analyze': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataAnalyze,
    1,
    [
      ...sheet,
      '--metric',
      '--where',
      '--weight',
      '--group-by',
      '--trend',
      '--correlate',
      '--trace',
      '--sequence',
      '--table',
      '--borderless',
      '--fill-merged',
      '--stdin',
      '--format',
    ],
    ['orders.csv'],
    '统计表格数量、最小值、最大值和均值',
    'JSONL NDJSON JSON Lines 逐行日志 日志分析 分组 趋势 相关性 异常值 中位数 重复 缺失 占比 变化 分解 增幅 反转 outliers median correlation group trend duplicates mix reversal percent 筛选 filter where 加权平均 权重 weighted mean weight',
    [
      {
        query: /加权|权重|weight/,
        args: [
          'examples/data/bench-batches.csv',
          '--metric',
          'score',
          '--weight',
          'samples',
          '--trend',
          'day',
          '--group-by',
          'bench',
        ],
      },
      {
        query: /where|筛选|filter/,
        args: ['examples/data/status.csv', '--where', 'phase=active', '--metric', 'ms', '--trace'],
      },
      {
        query: /jsonl|ndjson|json lines|逐行日志|日志分析/,
        args: [
          'examples/data/calibration.jsonl',
          '--metric',
          'elapsed',
          '--group-by',
          'rig',
          '--trace',
        ],
      },
      {
        query: /占比|变化分解|增幅|反转|mix|reversal|percent|趋势|trend/,
        args: [
          'examples/data/bench-series.csv',
          '--metric',
          'score',
          '--trend',
          'day',
          '--group-by',
          'bench',
        ],
      },
    ]
  ),
  'data:compare': action(
    async () => (await import('../handlers/data-compare.js')).handleDataCompare,
    2,
    [
      '--key',
      '--map-column',
      '--sheet',
      '--against-sheet',
      '--table',
      '--header-rows',
      '--against-table',
      '--against-header-rows',
      '--fill-merged',
      '--borderless',
      '--formulas',
      '--json-types',
      '--jsonl',
      '--strict',
    ],
    comparisonExample,
    '按唯一键核对两版表格，定位增删和修改',
    'JSON 类型 字段类型 缺失字段 json types missing null 列名映射 列名变更 字段改名 改名 映射 rename map column field migration 联合键 复合键 多列键 composite key 逐行输出 流式导出 JSON Lines 公式 变更 差异 对比 比对 表格比对 表格对比 报表 对账 数据校验 diff reconcile rows changes document table PDF XLSX compare',
    [
      {
        query: /映射|列名变更|改名|rename|map.column|migration/,
        args: [
          'examples/data/calibration.jsonl',
          'examples/data/calibration-revised.csv',
          '--key',
          'rig',
          '--key',
          'run',
          '--map-column',
          'rig=device',
          '--map-column',
          'elapsed=duration_s',
        ],
      },
      {
        query: /联合键|复合键|多列键|composite/,
        args: [
          'examples/data/measurements-before.csv',
          'examples/docs/measurements.html',
          '--against-table',
          '1',
          '--key',
          'series',
          '--key',
          'day',
          '--fill-merged',
          'series',
        ],
      },
      {
        query: /字段类型|缺失字段|json[ -]?types?|json 类型|null/i,
        args: ['before.json', 'after.jsonl', '--key', 'id', '--json-types', '--strict'],
      },
      { query: streamQuery, args: [...comparisonExample, '--jsonl'] },
      { query: /公式|formula/, args: ['before.xlsx', 'after.xlsx', '--key', 'id', '--formulas'] },
    ]
  ),
  'data:clean': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataClean,
    1,
    [...confirm, '--output', ...sheet, '--raw'],
    ['orders.csv', '--output', 'clean.csv'],
    '清洗表格，预览导出 CSV 或 TSV',
    'spreadsheet trim whitespace export CSV TSV'
  ),
  'data:inspect': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataInspect,
    1,
    [...sheet],
    ['orders.csv'],
    '查看表格行列、字段和缺失值',
    'Excel XLSX worksheet 工作表 多层表头 复合表头 header rows grouped headings',
    [{ query: /表头|header|heading/, args: ['trials.xlsx', '--header-rows', '2', '--json'] }]
  ),
  'data:sample': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataSample,
    1,
    ['--rows', ...sheet],
    ['orders.csv', '--rows', '3'],
    '抽样查看表格的前几行数据',
    'spreadsheet table Excel CSV TSV XLSX JSON preview first rows'
  ),
  'data:schema': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataSchema,
    1,
    [...sheet],
    ['orders.csv'],
    '推断表格字段类型，查看样例与空值',
    'spreadsheet column types missing values'
  ),
  'data:sheets': action(
    async () => (await import('../handlers/data-handlers.js')).handleDataSheets,
    1,
    [],
    ['orders.xlsx'],
    '列出 Excel 工作表名称',
    'spreadsheet worksheets tabs workbook'
  ),
};
