import { assertSafeOutputPath, ZaoWuError, writeTextFileExclusive } from '@zaowu-labs/core';
import type { DocumentConversion } from './contracts.js';
import path from 'node:path';
import { readTextDocument } from './read-document.js';
import { scanDocumentMarkdown } from './markdown-links.js';

const assertSafeDocumentOutputPath = (inputPath: string, outputPath: string): Promise<void> =>
  assertSafeOutputPath(inputPath, outputPath, {
    inputConflict: {
      code: 'DOCUMENT_OUTPUT_CONFLICT',
      message: 'Document output path conflicts with input path.',
      why: '`zw doc convert` refuses to overwrite the input document.',
      fix: 'Choose a different `--output` path.',
    },
    alreadyExists: {
      code: 'DOCUMENT_OUTPUT_CONFLICT',
      message: 'Document output file already exists.',
      why: `ZaoWu will not silently overwrite \`${outputPath}\`.`,
      fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
    },
  });

export const convertDocument = async (
  inputPath: string,
  options: {
    outputPath?: string;
    format?: 'markdown' | 'text';
    yes?: boolean;
    expectedContent?: string;
  } = {}
): Promise<DocumentConversion> => {
  const format =
    options.format ??
    (path.extname(options.outputPath ?? '').toLowerCase() === '.txt' ? 'text' : 'markdown');
  const { content } = await readTextDocument(inputPath, format);
  const converted =
    format === 'text' && ['.md', '.markdown'].includes(path.extname(inputPath).toLowerCase())
      ? scanDocumentMarkdown(content).text
      : content;

  if (options.outputPath && options.yes) {
    if (options.expectedContent !== undefined && converted !== options.expectedContent)
      throw new ZaoWuError({
        code: 'OPERATION_PLAN_MISMATCH',
        message: 'Document content changed after plan verification.',
        why: 'The converted output no longer matches the content authorized by the operation plan. No file was written.',
        fix: 'Run the preview again and confirm its new fingerprint.',
      });
    await assertSafeDocumentOutputPath(inputPath, options.outputPath);
    await writeTextFileExclusive(options.outputPath, converted, {
      exists: {
        code: 'DOCUMENT_OUTPUT_CONFLICT',
        message: 'Document output file already exists.',
        why: `ZaoWu will not silently overwrite \`${options.outputPath}\`.`,
        fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
      },
      failed: {
        code: 'DOCUMENT_WRITE_FAILED',
        message: 'Could not write converted document.',
        why: `ZaoWu tried to write \`${options.outputPath}\`, but the file system rejected the write.`,
        fix: 'Check the output directory and permissions, then run the command again.',
      },
    });
  }

  return {
    schemaVersion: 1,
    status: options.outputPath && !options.yes ? 'preview' : 'ok',
    inputPath,
    outputPath: options.outputPath,
    format,
    content: converted,
    wroteFile: Boolean(options.outputPath && options.yes),
  };
};
