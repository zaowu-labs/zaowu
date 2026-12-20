import { action, confirm, type DomainEntries, streamQuery } from './entry.js';

export const docCommands: DomainEntries<'doc'> = {
  'doc:compare': action(
    async () => (await import('../handlers/doc-compare.js')).handleDocCompare,
    2,
    ['--context', '--ignore-space-change', '--strict', '--jsonl'],
    ['examples/docs/status.md', 'examples/docs/status-revised.md', '--context', '1'],
    '对比两版文档的原文差异和行号',
    'compare diff revision changed lines Word PDF Markdown 修订 版本变化 比较 文档对比 逐行输出 差异 JSON Lines',
    [
      {
        query: streamQuery,
        args: ['examples/docs/status.md', 'examples/docs/status-revised.md', '--jsonl'],
      },
    ]
  ),
  'doc:convert': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocConvert,
    1,
    [...confirm, '--format', '--output', '--raw'],
    ['report.md', '--format', 'text', '--raw'],
    '转换文档，导出 Markdown 或纯文本'
  ),
  'doc:extract': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocExtract,
    1,
    [],
    ['report.html'],
    '提取文档标题、来源链接和元数据',
    'document headings links URLs sources metadata frontmatter code blocks'
  ),
  'doc:outline': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocOutline,
    1,
    [],
    ['report.md'],
    '列出文档标题层级与大纲'
  ),
  'doc:scan': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocScan,
    1,
    [...confirm, '--layout', '--pages', '--raw', '--focus'],
    ['notes.pdf', '--pages', '1'],
    '预览本地扫描件文字识别（macOS）',
    'ocr image scan PDF JPG PNG layout 识别 图片 双栏 扫描件'
  ),
  'doc:tables': action(
    async () => (await import('../handlers/doc-tables.js')).handleDocTables,
    1,
    ['--table', '--header-rows', '--borderless', '--raw', '--fill-merged'],
    ['notes.md'],
    '提取文档表格、核对多层表头并导出 CSV',
    'table markdown html docx pdf csv 表格 导出 数据 提取 表头 多层表头 复合表头 header rows grouped headings',
    [
      {
        query: /表头|header rows|grouped headings/,
        args: ['examples/docs/trials.html', '--header-rows', '2'],
      },
    ]
  ),
  'doc:search': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocSearch,
    2,
    ['--context', '--join-lines', '--whole-word', '--jsonl'],
    ['report.md', 'budget'],
    '在文档中搜索关键词和行号',
    '逐行输出 流式导出 JSON Lines 跨行搜索 断行 词组 短语 wrapped phrase PDF Markdown 全词 完整单词 whole word',
    [
      {
        query: streamQuery,
        args: ['examples/docs/wrapped.md', '发布日期', '--join-lines', '--context', '1', '--jsonl'],
      },
      {
        query: /全词|完整单词|whole[- ]?word/,
        args: ['examples/docs/status.md', 'active', '--whole-word', '--context', '1'],
      },
      {
        query: /跨行|断行|短语|wrapped|phrase|join-lines/,
        args: ['examples/docs/wrapped.md', '发布日期', '--join-lines', '--context', '1'],
      },
    ]
  ),
  'doc:summary': action(
    async () => (await import('../handlers/doc-handlers.js')).handleDocSummary,
    1,
    ['--focus', '--points', '--whole-word'],
    ['report.md'],
    '生成文档摘要，概括报告内容',
    'summarize document report focus evidence 引用 证据 重点 全词 完整单词 whole word',
    [
      {
        query: /全词|完整单词|whole[- ]?word/,
        args: ['examples/docs/status.md', '--focus', 'active', '--whole-word'],
      },
    ]
  ),
};
