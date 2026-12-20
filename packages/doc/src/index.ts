export type { DocumentEvidence, SummaryOptions } from './evidence.js';
export { scanDocument, type ScanOptions } from './scan.js';
export type { ScanPage, ScanLine, ReadingOrder } from './layout.js';
export { DOC_DOMAIN } from './domain.js';
export {
  type DocumentSummary,
  type DocumentExtract,
  type DocumentConversion,
  type DocumentOutlineItem,
  type DocumentOutline,
  type DocumentSearchMatch,
  type DocumentSearchResult,
} from './contracts.js';
export { summarizeDocument } from './summary.js';
export { extractDocument } from './extract.js';
export { outlineDocument } from './outline.js';
export {
  prepareDocumentSearch,
  searchDocument,
  searchRecords,
  type PreparedSearch,
  type SearchRecord,
} from './search.js';
export { convertDocument } from './convert.js';
export type { DocumentTables, DocumentTable, TableSpan } from './table-grid.js';
export { extractDocumentTables } from './tables.js';
export { projectTableRows, projectTables, tableCsv } from './table-projection.js';
export {
  compareDocuments,
  prepareDocumentComparison,
  type DocumentComparison,
  type DocumentComparisonOptions,
  type DocumentComparisonRecord,
  type PreparedDocumentComparison,
} from './compare.js';
export type { DocumentChange } from './comparison-hunks.js';
export type { ComparedLine, DocumentSide } from './comparison-source.js';
