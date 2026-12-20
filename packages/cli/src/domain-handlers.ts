import { COMMAND_CATALOG } from './command-catalog.js';
import type { DomainActionHandler } from './handler-utils.js';
export type { DomainActionHandler, DomainHandlerContext } from './handler-utils.js';

/** Discover and validate without loading the action's runtime dependencies. */
export const getDomainActionHandler = (
  domainName: string,
  actionName: string
): DomainActionHandler | undefined => {
  const load = COMMAND_CATALOG[domainName + ':' + actionName]?.load;
  if (!load) return undefined;
  return async (args, context) => (await load())(args, context);
};
