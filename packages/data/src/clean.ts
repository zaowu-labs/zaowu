import { tableSourceInfo } from './source.js';
import { requireSavedValues } from './workbook-evidence.js';
import { assertSafeOutputPath, ZaoWuError, writeTextFileExclusive } from '@zaowu-labs/core';
import type { DataReadOptions, DataCleanResult } from './contracts.js';
import path from 'node:path';
import { loadDataTable } from './read-table.js';
import { serializeDelimitedLine } from './delimited.js';
import { getMissingByColumn } from './inspect.js';

const assertSafeDataOutputPath = (inputPath: string, outputPath: string): Promise<void> =>
  assertSafeOutputPath(inputPath, outputPath, {
    inputConflict: {
      code: 'DATA_OUTPUT_CONFLICT',
      message: 'Data output path conflicts with input path.',
      why: '`zw data clean` refuses to overwrite the input dataset.',
      fix: 'Choose a different `--output` path.',
    },
    alreadyExists: {
      code: 'DATA_OUTPUT_CONFLICT',
      message: 'Data output file already exists.',
      why: `ZaoWu will not silently overwrite \`${outputPath}\`.`,
      fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
    },
  });

export const cleanData = async (
  inputPath: string,
  options: DataReadOptions & { outputPath?: string; yes?: boolean; expectedContent?: string } = {}
): Promise<DataCleanResult> => {
  // Clean emits delimited output. JSON input would be silently converted to
  // CSV, which violates "no magic without control" — refuse instead.
  if (['.json', '.jsonl', '.ndjson'].includes(path.extname(inputPath).toLowerCase())) {
    throw new ZaoWuError({
      code: 'DATA_FORMAT_UNSUPPORTED',
      message: 'Data clean does not support JSON input yet.',
      why: '`zw data clean` writes delimited CSV/TSV output, so cleaning JSON or JSON Lines would silently change its format.',
      fix: 'Export the data as `.csv`, `.tsv`, or `.xlsx` first, then run `zw data clean` again.',
    });
  }

  const extension = path.extname(options.outputPath ?? '').toLowerCase();
  if (!['', '.txt', '.csv', '.tsv'].includes(extension)) {
    throw new ZaoWuError({
      code: 'DATA_FORMAT_UNSUPPORTED',
      message: 'Unsupported data clean output format.',
      why: 'The cleaner writes delimited text and cannot produce the requested file format.',
      fix: 'Choose a .csv or .tsv output path, or use .txt or no extension for the default delimiter.',
    });
  }
  const table = await loadDataTable(inputPath, options);
  requireSavedValues(table.cellEvidence, table.sheetName);
  const delimiter = extension === '.csv' ? ',' : extension === '.tsv' ? '\t' : table.delimiter;
  const lines = [
    serializeDelimitedLine(table.headers, delimiter),
    ...table.rows.map((row) => serializeDelimitedLine(row, delimiter)),
  ];
  const content = `${lines.join('\n')}\n`;

  if (options.outputPath && options.yes) {
    if (options.expectedContent !== undefined && content !== options.expectedContent)
      throw new ZaoWuError({
        code: 'OPERATION_PLAN_MISMATCH',
        message: 'Data content changed after plan verification.',
        why: 'The cleaned output no longer matches the content authorized by the operation plan. No file was written.',
        fix: 'Run the preview again and confirm its new fingerprint.',
      });
    await assertSafeDataOutputPath(inputPath, options.outputPath);
    await writeTextFileExclusive(options.outputPath, content, {
      exists: {
        code: 'DATA_OUTPUT_CONFLICT',
        message: 'Data output file already exists.',
        why: `ZaoWu will not silently overwrite \`${options.outputPath}\`.`,
        fix: 'Choose a new `--output` path, or remove the existing file yourself first.',
      },
      failed: {
        code: 'DATA_WRITE_FAILED',
        message: 'Could not write cleaned data.',
        why: `ZaoWu tried to write \`${options.outputPath}\`, but the file system rejected the write.`,
        fix: 'Check the output directory and permissions, then run the command again.',
      },
    });
  }

  return {
    schemaVersion: 1,
    status: options.outputPath && !options.yes ? 'preview' : 'ok',
    inputPath,
    ...tableSourceInfo(table),
    outputPath: options.outputPath,
    content,
    wroteFile: Boolean(options.outputPath && options.yes),
    removedEmptyRows: table.emptyLineCount,
    trimmedCells: table.trimmedCellCount,
    missingByColumn: getMissingByColumn(table),
  };
};
