import type { ActionHelp } from './domains.js';
import { aiHelp } from './help/ai.js';
import { autoHelp } from './help/auto.js';
import { configHelp } from './help/config.js';
import { dataHelp } from './help/data.js';
import { devHelp } from './help/dev.js';
import { docHelp } from './help/doc.js';
import { pluginHelp } from './help/plugin.js';
import { teachHelp } from './help/teach.js';
import { webHelp } from './help/web.js';

export const ACTION_HELP: Record<string, Record<string, string>> = {
  ai: aiHelp,
  auto: autoHelp,
  config: configHelp,
  data: dataHelp,
  dev: devHelp,
  doc: docHelp,
  plugin: pluginHelp,
  teach: teachHelp,
  web: webHelp,
} satisfies ActionHelp;
