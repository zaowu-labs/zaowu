import type { ApiLocation } from './public-surface.js';
import type { TypeEnvironment } from './platform-declarations.js';

export interface PublicMemberDeclaration {
  path: string[];
  before?: ApiLocation;
  after?: ApiLocation;
  beforeType?: ApiLocation;
  afterType?: ApiLocation;
}

export interface PublicApiIssue {
  entry: string;
  exportName?: string;
  kind:
    | 'removed-entry'
    | 'removed-export'
    | 'lost-value'
    | 'lost-type'
    | 'call-arity'
    | 'construct-arity'
    | 'type-arity'
    | 'type-constraint'
    | 'lost-member'
    | 'type-input'
    | 'type-output'
    | 'value-type'
    | 'parameter-type'
    | 'return-type'
    | 'signature-type';
  parameter?: number;
  memberPath?: string[];
  additionalMemberPaths?: string[][];
  memberPathsTruncated?: true;
  memberDeclarations?: PublicMemberDeclaration[];
  argumentCount?: number;
  before: ApiLocation;
  after?: ApiLocation;
}
export type Site = Required<Pick<PublicApiIssue, 'entry' | 'exportName' | 'before' | 'after'>>;

export interface PublicApiGap {
  reason:
    | 'no-public-entry'
    | 'ambiguous-package'
    | 'invalid-manifest'
    | 'unsupported-entry'
    | 'unresolved-entry'
    | 'incomplete-surface'
    | 'unknown-signature'
    | 'unknown-types'
    | 'limit';
  entry?: string;
  exportName?: string;
  manifest?: string;
}
export interface PublicApiImpact {
  entries: {
    entry: string;
    before: string;
    after?: string;
    checkedExports: number;
    typeEnvironment?: TypeEnvironment;
  }[];
  checkedEntries: number;
  checkedExports: number;
  checkedCallables: number;
  checkedTypes: number;
  checkedValues: number;
  issues: PublicApiIssue[];
  omitted: number;
  gaps: number;
  examples: PublicApiGap[];
}

export function publicReport() {
  const result: PublicApiImpact = {
    entries: [],
    checkedEntries: 0,
    checkedExports: 0,
    checkedCallables: 0,
    checkedTypes: 0,
    checkedValues: 0,
    issues: [],
    omitted: 0,
    gaps: 0,
    examples: [],
  };
  const issue = (item: PublicApiIssue) => {
    if (result.issues.length < 50) result.issues.push(item);
    else result.omitted++;
  };
  const gap = (item: PublicApiGap) => {
    result.gaps++;
    if (result.examples.length < 10) result.examples.push(item);
  };
  // Keep the earliest name and arity findings even when many types changed.
  const typed: PublicApiIssue[] = [];
  const typeIssue = (item: PublicApiIssue) => {
    if (typed.length < 50) typed.push(item);
    else result.omitted++;
  };
  const finish = () => {
    typed.forEach(issue);
    result.checkedEntries = result.entries.length;
    result.checkedExports = result.entries.reduce((n, item) => n + item.checkedExports, 0);
    if (!result.checkedEntries && !result.gaps) gap({ reason: 'no-public-entry' });
    return result;
  };
  return {
    entries: result.entries,
    issue,
    gap,
    typeIssue,
    checked: (key: 'checkedCallables' | 'checkedTypes' | 'checkedValues') => {
      result[key]++;
    },
    finish,
  };
}

export type PublicReport = ReturnType<typeof publicReport>;
