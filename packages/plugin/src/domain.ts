import { createCapabilityLedger, type DomainDefinition } from '@zaowu-labs/core';
export const PLUGIN_DOMAIN = {
  name: 'plugin',
  summary: 'Plugin workflows for listing, installing, and removing extensions',
  capabilities: createCapabilityLedger({
    readsFiles: true,
    writesFiles: true,
  }),
  commands: [
    {
      name: 'list',
      summary: 'List installed or available plugins',
      status: 'available',
    },
    {
      name: 'install',
      summary: 'Install a plugin with compatibility checks',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'remove',
      summary: 'Remove an installed plugin with confirmation',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'validate',
      summary: 'Validate a local plugin manifest or plugin id',
      status: 'available',
    },
  ],
} as const satisfies DomainDefinition;
