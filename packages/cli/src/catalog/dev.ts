import { action, confirm, type DomainEntries } from './entry.js';

export const devCommands: DomainEntries<'dev'> = {
  'dev:commit': action(
    async () => (await import('../handlers/dev-handlers.js')).handleDevCommit,
    0,
    [...confirm, '--ai', '--model', '--provider'],
    [],
    '根据暂存区改动准备 Git 提交说明'
  ),
  'dev:review': action(
    async () => (await import('../handlers/dev-handlers.js')).handleDevReview,
    0,
    [
      ...confirm,
      '--ai',
      '--model',
      '--provider',
      '--staged',
      '--worktree',
      '--base',
      '--impact',
      '--public-api',
      '--include-untracked',
      '--strict',
    ],
    ['--staged'],
    '审查 Git 暂存区、工作区和分支的代码改动',
    '检查 提交 未跟踪 新文件 审查新文件 公开接口 公共接口 导出兼容性 public api exports compatibility Python untracked new files 边界 条件 异步 跨文件 影响 调用方 分支 PR branch comparison logic await impact callers',
    [
      {
        query: /未跟踪|新\s*文件|untracked|new\s+files?/,
        args: ['--worktree', '--impact', '--include-untracked'],
      },
      {
        query: /公开接口|公共接口|导出兼容|public[- ]?api|exports?|compatibility/i,
        args: ['--staged', '--public-api', '--strict'],
      },
      { query: /分支|branch|\bpr\b|--base/, args: ['--base', 'main', '--impact'] },
      { query: /工作区|worktree/, args: ['--worktree', '--impact'] },
      { query: /调用方|影响|impact|callers?|python/, args: ['--staged', '--impact'] },
    ]
  ),
  'dev:status': action(
    async () => (await import('../handlers/dev-handlers.js')).handleDevStatus,
    0,
    [],
    [],
    '查看 Git 仓库状态和未跟踪文件'
  ),
  'dev:sync': action(
    async () => (await import('../handlers/dev-handlers.js')).handleDevSync,
    0,
    [...confirm, '--discard-local'],
    [],
    '预览 Git 分支同步'
  ),
};
