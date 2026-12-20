import { worksheetGrid, type WorksheetGrid } from './workbook-grid.js';
import { prepareWorkbook } from './workbook-archive.js';
import { readDataFile } from './input-limits.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { DataReadOptions } from './contracts.js';

interface WorkbookReader {
  names: string[];
  open(
    index: number,
    options: DataReadOptions,
    withFormats: boolean
  ): {
    grid: WorksheetGrid;
    epoch1904: boolean;
  };
}

export async function withWorkbook<T>(
  filePath: string,
  read: (reader: WorkbookReader) => T
): Promise<T> {
  try {
    const bytes = await readDataFile(filePath);
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message: 'Could not read data file.',
        why: `ZaoWu tried to read \`${filePath}\` as an XLSX workbook, but the file is not an XLSX ZIP container.`,
        fix: 'Check the workbook format or export the data as `.csv`, `.tsv`, or `.xlsx`.',
      });
    }

    const workbookBuffer = await prepareWorkbook(bytes, filePath);
    const XLSX = await import('xlsx');
    const { restoreWorksheetNumbers } = await import('./workbook-numbers.js');

    // Parse names first. Read cells only on the selected sheet. A physical
    // row cutoff would silently hide records below an offset header.
    const names = XLSX.read(workbookBuffer, { type: 'buffer', bookSheets: true }).SheetNames ?? [];
    return read({
      names,
      open(index, options, withFormats) {
        const sheetName = names[index];
        const workbook = XLSX.read(workbookBuffer, {
          type: 'buffer',
          sheets: index,
          bookFiles: true,
          cellHTML: false,
          sheetStubs: true,
          cellFormula: true,
          xlfn: true,
          cellStyles: false,
          cellNF: withFormats,
        });
        if (!Object.hasOwn(workbook.Sheets, sheetName) || !workbook.Sheets[sheetName])
          throw new ZaoWuError({
            code: 'DATA_READ_FAILED',
            message: 'Could not read the selected worksheet.',
            why: 'The workbook lists ' + sheetName + ' but its cells could not be loaded.',
            fix: 'Save a fresh workbook or export the selected sheet as CSV.',
          });
        const grid = worksheetGrid(workbook.Sheets[sheetName], sheetName, XLSX.utils, options);
        restoreWorksheetNumbers(workbook, index, grid, options.displayValues);
        return { grid, epoch1904: !!workbook.Workbook?.WBProps?.date1904 };
      },
    });
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;

    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message: 'Could not read data file.',
      why: `ZaoWu tried to read \`${filePath}\` as an XLSX file, but the file was not readable. The workbook may be corrupt, encrypted, or unsupported.`,
      fix: 'Check the path, file permissions, and workbook format, then run the command again.',
    });
  }
}
