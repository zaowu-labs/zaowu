export type { JsonCellType, JsonKeyType } from './json-comparison.js';
export type { GroupTrend, TrendChange } from './contracts.js';
export type { Distribution } from './statistics.js';
export type {
  DocumentTableSegment,
  DocumentTableSource,
  AnalysisOptions,
  WeightedSummary,
  WeightReason,
  Quality,
  Relationships,
} from './contracts.js';
export { DATA_DOMAIN } from './domain.js';
export {
  type CellEvidence,
  type HeaderAdjustment,
  type DataTable,
  type TableSourceInfo,
  type DataInspectResult,
  type NumericColumnAnalysis,
  type DataAnalyzeResult,
  type DataAnalysisReport,
  type DataCleanResult,
  type DataColumnSchema,
  type DataSchemaResult,
  type DataSampleResult,
  type DataReadOptions,
  type DataSheetsResult,
} from './contracts.js';
export { loadDataTable } from './read-table.js';
export { inspectData } from './inspect.js';
export type { PipeFormat } from './pipe.js';
export type { TraceItem, TraceReason, RecordTrace } from './trace.js';
export type { SourceLocation } from './source-location.js';
export type { RowCondition, RowFilter } from './row-filter.js';
export { validateAnalysisLabel, analysisColumns } from './analysis-columns.js';
export { analyzeData, analyzePipedData, analyzeDocumentTable } from './analyze.js';
export { cleanData } from './clean.js';
export { inferDataSchema } from './schema.js';
export { sampleData } from './sample.js';
export { listSheets } from './workbook.js';
export { formatSourceLocation, cellAddress } from './location-output.js';
export { comparisonMapping, type ColumnMapping } from './comparison-mapping.js';
export { comparisonKeyColumns, type ComparisonKey } from './comparison-key.js';
export { compareData, type DataCompareResult } from './compare.js';
export type { ComparisonInput, ComparedSource, RecordPosition } from './comparison-input.js';
export {
  comparisonRecords,
  type ComparisonRecord,
  type ComparisonOptions,
} from './comparison-records.js';
