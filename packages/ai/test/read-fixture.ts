import { readFile } from 'node:fs/promises';
export const readAIFixture = async (name: string): Promise<unknown> =>
  JSON.parse(
    await readFile(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')
  ) as unknown;
