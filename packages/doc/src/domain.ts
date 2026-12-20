import { createCapabilityLedger, type DomainDefinition } from '@zaowu-labs/core';
export const DOC_DOMAIN = {
  name: 'doc',
  summary: 'Document workflows for summary, extraction, and conversion',
  capabilities: createCapabilityLedger({
    readsFiles: true,
    writesFiles: true,
    executesShell: true,
  }),
  commands: [
    {
      name: 'summary',
      summary: 'Summarize a document',
      status: 'available',
    },
    {
      name: 'extract',
      summary: 'Extract structured content from a document',
      status: 'available',
    },
    {
      name: 'convert',
      summary: 'Convert a document with explicit output control',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'outline',
      summary: 'Create an outline from document headings',
      status: 'available',
    },
    {
      name: 'search',
      summary: 'Search a supported document for a keyword',
      status: 'available',
    },
    {
      name: 'compare',
      summary: 'Compare extracted document text with source lines',
      status: 'available',
    },
    {
      name: 'scan',
      summary: 'Preview local OCR for scanned PDFs and images on macOS',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'tables',
      summary: 'Inspect structured tables or pipe one as CSV',
      status: 'available',
    },
  ],
} as const satisfies DomainDefinition;
