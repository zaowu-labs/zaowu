import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { checkStructure } from './source-structure.mjs';

const root = path.resolve('packages');
const files = new Map();
async function visit(directory) {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = directory + '/' + entry.name;
    if (entry.isDirectory()) await visit(relative);
    else if (entry.isFile() && relative.endsWith('.ts') && !/\.(test|d)\.ts$/.test(relative))
      files.set(relative, await readFile(path.join(root, relative), 'utf8'));
  }
}
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isDirectory()) await visit(entry.name + '/src');
}
const errors = checkStructure(files);
if (errors.length) {
  process.stderr.write(errors.join('\n') + '\n');
  process.exitCode = 1;
} else
  process.stdout.write(
    'Source structure verified for ' +
      files.size +
      ' production TypeScript files. Public entry points, package boundaries and static dependency cycles checked.\n'
  );
