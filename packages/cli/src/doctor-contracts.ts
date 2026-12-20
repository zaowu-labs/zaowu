import type { OperationPlan } from '@zaowu-labs/core';

type CheckStatus = 'ok' | 'warning' | 'missing';
type OverallStatus = 'ok' | 'warning';

export interface DoctorCheck {
  name: string;
  status: CheckStatus;
  version?: string;
  details?: string;
  fix?: string;
  required?: boolean;
}

export interface DoctorResult {
  schemaVersion: 1;
  status: OverallStatus;
  checks: DoctorCheck[];
  nextSteps: string[];
  operationPlan: OperationPlan;
}
