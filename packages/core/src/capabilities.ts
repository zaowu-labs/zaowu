import { createHash } from 'node:crypto';

export interface CapabilityLedger {
  readsFiles: boolean;
  writesFiles: boolean;
  modifiesGit: boolean;
  executesShell: boolean;
  usesNetwork: boolean;
  accessesSecrets: boolean;
  installsDependencies: boolean;
  changesSystem: boolean;
}

export const NO_CAPABILITIES: CapabilityLedger = {
  readsFiles: false,
  writesFiles: false,
  modifiesGit: false,
  executesShell: false,
  usesNetwork: false,
  accessesSecrets: false,
  installsDependencies: false,
  changesSystem: false,
};

export const createCapabilityLedger = (
  overrides: Partial<CapabilityLedger> = {}
): CapabilityLedger => ({
  ...NO_CAPABILITIES,
  ...overrides,
});

export type OperationRisk = 'low' | 'medium' | 'high';
export type OperationPlanFingerprintAlgorithm = 'sha256-v2';

export interface OperationPlan {
  schemaVersion: 1;
  risk: OperationRisk;
  confirmationRequired: boolean;
  subjects: string[];
  reads: string[];
  writes: string[];
  deletes: string[];
  executes: string[];
  network: string[];
  secrets: string[];
  notes: string[];
  fingerprintAlgorithm: OperationPlanFingerprintAlgorithm;
  fingerprint: string;
}

/** A persisted plan can be inspected, but only a current one can be confirmed. */
export type SavedOperationPlan = Omit<OperationPlan, 'fingerprintAlgorithm'> & {
  fingerprintAlgorithm: OperationPlanFingerprintAlgorithm | 'sha256-v1';
};

export type OperationPlanOverrides = Partial<
  Omit<OperationPlan, 'schemaVersion' | 'fingerprintAlgorithm' | 'fingerprint'>
>;

type OperationPlanFingerprintInput = Omit<
  OperationPlan,
  'confirmationRequired' | 'fingerprintAlgorithm' | 'fingerprint'
>;

const OPERATION_PLAN_FINGERPRINT_ALGORITHM: OperationPlanFingerprintAlgorithm = 'sha256-v2';

const stableOperationPlanInput = (plan: OperationPlanFingerprintInput): string => {
  const sortArray = (arr: readonly string[]): string[] => [...arr].sort();

  return JSON.stringify({
    algorithm: OPERATION_PLAN_FINGERPRINT_ALGORITHM,
    schemaVersion: plan.schemaVersion,
    risk: plan.risk,
    subjects: sortArray(plan.subjects),
    reads: sortArray(plan.reads),
    writes: sortArray(plan.writes),
    deletes: sortArray(plan.deletes),
    executes: plan.executes,
    network: sortArray(plan.network),
    secrets: sortArray(plan.secrets),
    // Presentation text is deliberately excluded. Bind authorization in subjects.
  });
};

export const fingerprintOperationPlan = (plan: OperationPlanFingerprintInput): string =>
  createHash('sha256').update(stableOperationPlanInput(plan), 'utf8').digest('hex');

export const hashOperationContent = (content: string): string =>
  createHash('sha256').update(content, 'utf8').digest('hex');

export const createContentOperationSubjects = (content: string): string[] => [
  `content-sha256:${hashOperationContent(content)}`,
  `content-length:${content.length}`,
];

export const createOperationPlan = (overrides: OperationPlanOverrides = {}): OperationPlan => {
  const plan = {
    schemaVersion: 1 as const,
    risk: 'low' as OperationRisk,
    confirmationRequired: false,
    subjects: [],
    reads: [],
    writes: [],
    deletes: [],
    executes: [],
    network: [],
    secrets: [],
    notes: [],
    ...overrides,
  };

  return {
    ...plan,
    fingerprintAlgorithm: OPERATION_PLAN_FINGERPRINT_ALGORITHM,
    fingerprint: fingerprintOperationPlan(plan),
  };
};

function isCurrentPlan(plan: SavedOperationPlan): plan is OperationPlan {
  try {
    if (
      plan?.schemaVersion !== 1 ||
      plan.fingerprintAlgorithm !== OPERATION_PLAN_FINGERPRINT_ALGORITHM ||
      !['low', 'medium', 'high'].includes(plan.risk) ||
      typeof plan.confirmationRequired !== 'boolean'
    )
      return false;
    // Saved JSON is outside TypeScript's guarantees. Validate the original
    // fields before any list is copied or sorted.
    for (const list of [
      plan.subjects,
      plan.reads,
      plan.writes,
      plan.deletes,
      plan.executes,
      plan.network,
      plan.secrets,
      plan.notes,
    ]) {
      if (!Array.isArray(list)) return false;
      for (const entry of list) if (typeof entry !== 'string') return false;
    }
    return plan.fingerprint === fingerprintOperationPlan(plan);
  } catch {
    return false;
  }
}

// A verifier only constructs this one error. Other codes can evolve
// independently in the caller's copy of core.
type MismatchError = new (options: {
  code: 'OPERATION_PLAN_MISMATCH';
  message: string;
  why: string;
  fix: string;
}) => Error;

/**
 * Shared assertion used by the CLI for sensitive commands that accept
 * --plan-fingerprint + --yes.
 *
 * Centralizing it here (in core, next to OperationPlan) removes the previous
 * near-duplicate implementations that lived in packages/cli.
 */
export const assertOperationPlanFingerprint = (
  expectedFingerprint: string | undefined,
  operationPlan: SavedOperationPlan,
  shouldCheck: boolean,
  ZaoWuErrorCtor: MismatchError
): void => {
  if (!shouldCheck) return;
  // A saved plan and its supplied fingerprint may both belong to an old
  // release. Verify the supplied plan itself before comparing approvals.
  if (!isCurrentPlan(operationPlan)) {
    throw new ZaoWuErrorCtor({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'This operation plan is outdated or has changed.',
      why: 'The saved plan does not match the current approval format and operations.',
      fix: 'Generate a fresh preview from the original input and confirm the new plan.',
    });
  }
  if (expectedFingerprint === undefined) return;
  const expected =
    typeof expectedFingerprint === 'string' ? expectedFingerprint.trim().toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(expected)) {
    throw new ZaoWuErrorCtor({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'Operation plan fingerprint does not match.',
      why: 'The supplied confirmation must contain exactly 64 hexadecimal characters.',
      fix: 'Generate a fresh preview and use its complete operationPlan.fingerprint value.',
    });
  }

  if (expected === operationPlan.fingerprint) {
    return;
  }

  throw new ZaoWuErrorCtor({
    code: 'OPERATION_PLAN_MISMATCH',
    message: 'Operation plan fingerprint does not match.',
    why:
      `The confirmed operation expected plan fingerprint \`${expected}\`, ` +
      `but the current operation plan is \`${operationPlan.fingerprint}\`.`,
    fix:
      'Re-run the command without `--yes` to preview the current operation plan, ' +
      'then confirm with the new `operationPlan.fingerprint`.',
  });
};
