import { ZaoWuError, type ColumnSelection } from '@zaowu-labs/core';

const revisionFlags = (instruction: string) =>
  instruction.replace(/--(table|header-rows)\b/g, '--against-$1');

export async function documentInput(
  filePath: string,
  number: string,
  {
    borderless,
    columns,
    headerRows,
    revision,
  }: {
    borderless: boolean;
    columns: ColumnSelection;
    headerRows?: number;
    revision?: boolean;
  }
) {
  const { extractDocumentTables, projectTables } = await import('@zaowu-labs/doc');
  try {
    const { tables, format } = await extractDocumentTables(filePath, number, {
      borderless,
      headerRows,
    });
    const { source, ...grid } = projectTables(tables, columns);
    return { filePath, ...grid, documentTable: { format, ...source } };
  } catch (error) {
    if (!revision || !(error instanceof ZaoWuError)) throw error;
    // The document reader uses standalone option names. Only adapt its
    // instructions, never the evidence or the path supplied by the user.
    throw new ZaoWuError({
      code: error.code,
      exitCode: error.exitCode,
      why: error.why,
      message:
        'Revision document: ' +
        (error.code === 'OPTION_VALUE_INVALID' ? revisionFlags(error.message) : error.message),
      fix: error.fix && revisionFlags(error.fix),
    });
  }
}
