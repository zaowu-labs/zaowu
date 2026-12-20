import {
  action,
  command,
  confirm,
  type CommandEntry,
  type DomainEntries,
} from './catalog/entry.js';
import { dataCommands } from './catalog/data.js';
import { devCommands } from './catalog/dev.js';
import { docCommands } from './catalog/doc.js';

export type { CommandEntry } from './catalog/entry.js';

export const COMMAND_CATALOG: Readonly<Record<string, CommandEntry>> = {
  init: command(0, [...confirm], [], '初始化项目配置，预览配置文件'),
  doctor: command(
    0,
    ['--strict'],
    [],
    '诊断环境，检查安装和工具链',
    'installation setup troubleshooting'
  ),
  'ai:ask': action(
    async () => (await import('./handlers/ai-handlers.js')).handleAiAsk,
    null,
    [...confirm, '--file', '--stdin', '--model', '--provider', '--output', '--raw'],
    ['Explain Git staging', '--provider', 'echo'],
    '向模型提问，本地回显或读取文件'
  ),
  'ai:providers': action(
    async () => (await import('./handlers/ai-handlers.js')).handleAiProviders,
    0,
    ['--provider'],
    [],
    '列出 AI 模型提供商和配置状态'
  ),
  'auto:plan': action(
    async () => (await import('./handlers/auto-handlers.js')).handleAutoPlan,
    1,
    ['--strict'],
    ['workflow.yml'],
    '预览自动化工作流的步骤与权限'
  ),
  'auto:run': action(
    async () => (await import('./handlers/auto-handlers.js')).handleAutoRun,
    1,
    [...confirm],
    ['workflow.yml'],
    '预览或执行自动化工作流'
  ),
  'auto:validate': action(
    async () => (await import('./handlers/auto-handlers.js')).handleAutoValidate,
    1,
    ['--strict'],
    ['workflow.yml'],
    '检查自动化工作流配置和权限'
  ),
  'config:get': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigGet,
    1,
    [],
    ['project.name'],
    '读取一个配置项'
  ),
  'config:migrate': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigMigrate,
    0,
    [...confirm],
    [],
    '预览配置迁移'
  ),
  'config:path': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigPath,
    0,
    [],
    [],
    '定位当前配置文件路径'
  ),
  'config:set': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigSet,
    2,
    [...confirm, '--global'],
    ['project.name', 'weekly'],
    '预览修改配置项'
  ),
  'config:show': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigShow,
    0,
    [],
    [],
    '查看生效的项目和全局配置'
  ),
  'config:validate': action(
    async () => (await import('./handlers/config-handlers.js')).handleConfigValidate,
    0,
    ['--strict'],
    ['--strict'],
    '验证配置，检查拼写和无效值'
  ),
  ...dataCommands,
  ...devCommands,
  ...docCommands,
  'plugin:install': action(
    async () => (await import('./handlers/plugin-handlers.js')).handlePluginInstall,
    1,
    [...confirm, '--source'],
    ['hello-tools', '--source', './hello-tools'],
    '预览安装本地插件'
  ),
  'plugin:list': action(
    async () => (await import('./handlers/plugin-handlers.js')).handlePluginList,
    0,
    [],
    [],
    '列出已安装插件'
  ),
  'plugin:remove': action(
    async () => (await import('./handlers/plugin-handlers.js')).handlePluginRemove,
    1,
    [...confirm],
    ['hello-tools'],
    '预览移除本地插件'
  ),
  'plugin:validate': action(
    async () => (await import('./handlers/plugin-handlers.js')).handlePluginValidate,
    1,
    ['--strict'],
    ['./hello-tools'],
    '验证插件清单'
  ),
  'teach:plan': action(
    async () => (await import('./handlers/teach-handlers.js')).handleTeachPlan,
    null,
    [],
    ['Git staging'],
    '根据主题或教材生成教学计划、大纲'
  ),
  'teach:quiz': action(
    async () => (await import('./handlers/teach-handlers.js')).handleTeachQuiz,
    null,
    ['--count', '--format'],
    ['lesson.md', '--count', '5'],
    '根据教材生成练习题和测验'
  ),
  'web:fetch': action(
    async () => (await import('./handlers/web-handlers.js')).handleWebFetch,
    1,
    [...confirm],
    ['https://example.org'],
    '预览获取网页正文'
  ),
  'web:inspect': action(
    async () => (await import('./handlers/web-handlers.js')).handleWebInspect,
    1,
    [...confirm],
    ['https://example.org'],
    '预览检查网址和 HTTP 响应头'
  ),
} satisfies DomainEntries & Record<'init' | 'doctor', CommandEntry>;
