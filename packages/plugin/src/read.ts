import { readBoundedFile, stripUtf8Bom } from '@zaowu-labs/core';

const MAX_PLUGIN_BYTES = 1024 * 1024;
export const readPluginFile = (filePath: string): Promise<Buffer> =>
  readBoundedFile(filePath, MAX_PLUGIN_BYTES, {
    failed: {
      code: 'PLUGIN_READ_FAILED',
      message: 'Could not read plugin manifest.',
      why: `The manifest at \`${filePath}\` is not a readable regular file.`,
      fix: 'Check the path and file permissions.',
    },
    tooLarge: {
      code: 'PLUGIN_SOURCE_INVALID',
      message: 'Plugin manifest is too large.',
      why: 'Plugin manifests are limited to one MiB.',
      fix: 'Reduce the manifest to metadata and command descriptions.',
    },
  });
export const readJson = async (filePath: string): Promise<unknown> =>
  JSON.parse(stripUtf8Bom((await readPluginFile(filePath)).toString('utf8')));
