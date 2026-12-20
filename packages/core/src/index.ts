export {
  assertOperationPlanFingerprint,
  createCapabilityLedger,
  createContentOperationSubjects,
  createOperationPlan,
  fingerprintOperationPlan,
  hashOperationContent,
  NO_CAPABILITIES,
} from './capabilities.js';
export type {
  CapabilityLedger,
  OperationPlan,
  OperationPlanFingerprintAlgorithm,
  OperationPlanOverrides,
  SavedOperationPlan,
  OperationRisk,
} from './capabilities.js';
export { findDomainCommand } from './domains.js';
export type { DomainCommandDefinition, DomainCommandStatus, DomainDefinition } from './domains.js';
export { isKnownZaoWuErrorCode, ZAOWU_ERROR_CODES } from './error-codes.js';
export type { ZaoWuErrorCode } from './error-codes.js';
export { isZaoWuError, ZaoWuError } from './errors.js';
export type { ZaoWuErrorJSON, ZaoWuErrorOptions } from './errors.js';
export {
  assertSafeOutputPath,
  isPathEscapingDirectory,
  pathExists,
  prepareExclusiveOutputPath,
  publishTextFile,
  readBoundedFile,
  readTextFileOrThrow,
  writeTextFileExclusive,
} from './fs.js';
export { textDifference, type TextDifference, type TextSpan } from './text-difference.js';
export { decimalIdentity } from './decimal.js';
export { createInputEncoder } from './input-encoder.js';
export { readOfficePart } from './office-xml.js';
export { decodeTextBytes, stripUtf8Bom } from './text.js';
export { scanMarkdown, type MarkdownScan } from './markdown.js';
export {
  projectMergedLabels,
  type CellRegion,
  type ColumnSelection,
  type MergeEvidence,
} from './merged-cells.js';
export { projectHeaderLabels } from './header-labels.js';
export { resolveTableHeaders, type HeaderAdjustment } from './header-names.js';
