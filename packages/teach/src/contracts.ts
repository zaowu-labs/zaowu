export type TeachingSource = { kind: 'topic' } | { kind: 'file'; path: string };

export interface TeachPlanResult {
  schemaVersion: 1;
  status: 'ok';
  topic: string;
  source: TeachingSource;
  outline: string[];
}

export interface TeachQuizResult {
  schemaVersion: 1;
  status: 'ok';
  topic: string;
  source: TeachingSource;
  requestedCount: number;
  questionCount: number;
  shortfallReason?: string;
  questions: string[];
  format?: string;
  content?: string;
}
