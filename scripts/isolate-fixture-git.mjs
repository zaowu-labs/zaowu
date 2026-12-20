import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';

// Only imported by test processes. A hook can export GIT_INDEX_FILE, GIT_DIR
// or GIT_WORK_TREE and redirect even a command with an explicit fixture cwd.
for (const key of Object.keys(process.env)) {
  if (key.toUpperCase().startsWith('GIT_')) delete process.env[key];
}
process.env.GIT_CONFIG_NOSYSTEM = '1';
// Git for Windows rejects Node's device path for the null device when
// opening a config file. Use a real path outside the temporary repository.
process.env.GIT_CONFIG_GLOBAL = fileURLToPath(new URL('./fixture.gitconfig', import.meta.url));
