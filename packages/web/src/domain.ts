import { createCapabilityLedger, type DomainDefinition } from '@zaowu-labs/core';
export const WEB_DOMAIN = {
  name: 'web',
  summary: 'Web workflows with explicit network access and target disclosure',
  capabilities: createCapabilityLedger({
    usesNetwork: true,
  }),
  commands: [
    {
      name: 'inspect',
      summary: 'Inspect a web target after explicit user request',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'fetch',
      summary: 'Fetch web content with clear target disclosure',
      status: 'available',
      sensitive: true,
    },
  ],
} as const satisfies DomainDefinition;
