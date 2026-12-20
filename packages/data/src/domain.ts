import { createCapabilityLedger, type DomainDefinition } from '@zaowu-labs/core';
export const DATA_DOMAIN = {
  name: 'data',
  summary: 'Data workflows for inspection, analysis, and cleanup',
  capabilities: createCapabilityLedger({
    readsFiles: true,
    writesFiles: true,
  }),
  commands: [
    {
      name: 'inspect',
      summary: 'Inspect a dataset or spreadsheet',
      status: 'available',
    },
    {
      name: 'analyze',
      summary: 'Analyze a dataset or spreadsheet',
      status: 'available',
    },
    {
      name: 'compare',
      summary: 'Compare two tables by key and locate changes in their sources',
      status: 'available',
    },
    {
      name: 'clean',
      summary: 'Clean data with preview and explicit output control',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'schema',
      summary: 'Infer column types and missing values in a table',
      status: 'available',
    },
    {
      name: 'sample',
      summary: 'Show sample records from a table or worksheet',
      status: 'available',
    },
    {
      name: 'sheets',
      summary: 'List available sheets in a spreadsheet workbook',
      status: 'available',
    },
  ],
} as const satisfies DomainDefinition;
