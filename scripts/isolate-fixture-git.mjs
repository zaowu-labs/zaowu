import { devNull } from 'node:os';
import process from 'node:process';

// Only imported by test processes. A hook can export GIT_INDEX_FILE, GIT_DIR
// or GIT_WORK_TREE and redirect even a command with an explicit fixture cwd.
for (const key of Object.keys(process.env)) {
  if (key.toUpperCase().startsWith('GIT_')) delete process.env[key];
}
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.GIT_CONFIG_GLOBAL = devNull;
