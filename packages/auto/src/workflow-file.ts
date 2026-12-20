import { readBoundedFile, decodeTextBytes } from '@zaowu-labs/core';

export const readWorkflowFile = async (filePath: string): Promise<string> => {
  const bytes = await readBoundedFile(filePath, 4 * 1024 * 1024, {
    failed: {
      code: 'WORKFLOW_READ_FAILED',
      message: 'Could not read workflow file.',
      why: `ZaoWu could not read \`${filePath}\` as a regular file.`,
      fix: 'Check the path and file permissions, then try again.',
    },
    tooLarge: {
      code: 'WORKFLOW_PARSE_FAILED',
      message: 'Workflow file is too large.',
      why: 'Workflow input exceeds four MiB before parsing; text remains limited to one million characters.',
      fix: 'Split the workflow into smaller files.',
    },
  });
  return decodeTextBytes(
    bytes,
    {
      code: 'WORKFLOW_PARSE_FAILED',
      message: 'Could not decode workflow text.',
      why: 'The workflow contains malformed text or a NUL character.',
      fix: 'Save the workflow as UTF-8 or as UTF-16 with a byte-order mark, then preview it again.',
    },
    { preserveBom: true }
  );
};
