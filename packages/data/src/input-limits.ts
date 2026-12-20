import { decodeTextBytes, readBoundedFile, ZaoWuError } from '@zaowu-labs/core';

export const MAX_DATA_BYTES = 20 * 1024 * 1024;
export const MAX_DATA_ROWS = 250_000;
export const MAX_DATA_COLUMNS = 1_024;
const MAX_DATA_CELLS = 2_000_000;

export const dataTooLarge = (): ZaoWuError =>
  new ZaoWuError({
    code: 'DATA_INPUT_TOO_LARGE',
    message: 'Dataset is too large to process safely.',
    why: 'Limits: 20 MiB input, 250,000 data rows, 1,024 columns, two million cells; XLSX also allows 2,000 ZIP entries and 64 MiB inflated content.',
    fix: 'Split the dataset, remove unused rows/columns, or export a smaller CSV file.',
  });

export const assertTableSize = (rows: number, columns: number, headerRows = 1): void => {
  if (
    rows > MAX_DATA_ROWS ||
    columns > MAX_DATA_COLUMNS ||
    (rows + headerRows) * columns > MAX_DATA_CELLS
  )
    throw dataTooLarge();
};

export const readDataFile = (filePath: string): Promise<Buffer> =>
  readBoundedFile(filePath, MAX_DATA_BYTES, {
    failed: {
      code: 'DATA_READ_FAILED',
      message: 'Could not read data file.',
      why: `ZaoWu could not read \`${filePath}\` as a regular file.`,
      fix: 'Check the path and file permissions, then try again.',
    },
    tooLarge: dataTooLarge(),
  });

export const readDataText = async (
  filePath: string,
  format: import('./pipe.js').PipeFormat
): Promise<string> => {
  return decodeDataBytes(await readDataFile(filePath), format);
};
export const decodeDataBytes = (bytes: Buffer, format: import('./pipe.js').PipeFormat): string => {
  if (format !== 'json' && format !== 'jsonl') {
    return decodeTextBytes(bytes, {
      code: 'DATA_READ_FAILED',
      message: 'Could not decode delimited table text.',
      why: 'The input contains invalid text encoding or NUL characters.',
      fix: 'Export the table as UTF-8, UTF-16 with a byte-order mark, or XLSX.',
    });
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message: 'Table text is not valid UTF-8.',
      why: 'Replacing undecodable bytes would silently change cell content.',
      fix: 'Export JSON and JSON Lines as UTF-8, or use an XLSX workbook.',
    });
  }
};
