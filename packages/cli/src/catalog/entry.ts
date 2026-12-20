import type { BOOLEAN_OPTIONS, VALUE_OPTIONS } from '../option-registry.js';
type CommandOption = (typeof BOOLEAN_OPTIONS)[number] | (typeof VALUE_OPTIONS)[number];
import type { ActionKey, ActionHelp } from '../domains.js';
import type { DomainActionHandler } from '../handler-utils.js';
/** CLI input and discovery metadata. Domain packages own behavior and sensitivity. */
interface TaskExample {
  query: RegExp;
  args: readonly string[];
}
type Loader = () => Promise<DomainActionHandler>;
export interface CommandEntry {
  load?: Loader;
  maxTargets: number | null;
  options: readonly CommandOption[];
  exampleArgs: readonly string[];
  summaryZh: string;
  keywords: string;
  tasks: readonly TaskExample[];
}
export const command = (
  maxTargets: number | null,
  options: readonly CommandOption[],
  exampleArgs: readonly string[],
  summaryZh: string,
  keywords = '',
  tasks: readonly TaskExample[] = []
): CommandEntry => ({ maxTargets, options, exampleArgs, summaryZh, keywords, tasks });

export const action = (load: Loader, ...args: Parameters<typeof command>) => ({
  ...command(...args),
  load,
});

export const streamQuery = /jsonl|json lines|逐行|流式/;
export const confirm = ['--dry-run', '--plan-fingerprint', '--yes'] as const;

export type DomainEntries<D extends keyof ActionHelp = keyof ActionHelp> = Record<
  Extract<ActionKey, `${D}:${string}`>,
  CommandEntry & { load: Loader }
>;
