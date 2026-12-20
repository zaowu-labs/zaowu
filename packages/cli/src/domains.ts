import { AI_DOMAIN } from '@zaowu-labs/ai/domain';
import { AUTO_DOMAIN } from '@zaowu-labs/auto/domain';
import { CONFIG_DOMAIN } from '@zaowu-labs/config/domain';
import type { DomainDefinition } from '@zaowu-labs/core';
import { DATA_DOMAIN } from '@zaowu-labs/data/domain';
import { DEV_DOMAIN } from '@zaowu-labs/dev/domain';
import { DOC_DOMAIN } from '@zaowu-labs/doc/domain';
import { PLUGIN_DOMAIN } from '@zaowu-labs/plugin/domain';
import { TEACH_DOMAIN } from '@zaowu-labs/teach/domain';
import { WEB_DOMAIN } from '@zaowu-labs/web/domain';

const domains = [
  AI_DOMAIN,
  DEV_DOMAIN,
  DOC_DOMAIN,
  DATA_DOMAIN,
  AUTO_DOMAIN,
  WEB_DOMAIN,
  TEACH_DOMAIN,
  PLUGIN_DOMAIN,
  CONFIG_DOMAIN,
] as const;
export const DOMAIN_DEFINITIONS: readonly DomainDefinition[] = domains;
type Domain = (typeof domains)[number];
type Available<D extends Domain> = Extract<D['commands'][number], { status: 'available' }>['name'];
export type ActionKey = {
  [D in Domain as D['name']]: `${D['name']}:${Available<D>}`;
}[Domain['name']];
export type ActionHelp = { [D in Domain as D['name']]: Record<Available<D>, string> };

export const findDomain = (name: string): DomainDefinition | undefined =>
  DOMAIN_DEFINITIONS.find((domain) => domain.name === name);
