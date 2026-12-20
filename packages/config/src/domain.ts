import { createCapabilityLedger, type DomainDefinition } from '@zaowu-labs/core';
export const CONFIG_DOMAIN = {
  name: 'config',
  summary: 'Inspect and manage ZaoWu configuration',
  capabilities: createCapabilityLedger({
    readsFiles: true,
    writesFiles: true,
  }),
  commands: [
    {
      name: 'show',
      summary: 'Show resolved ZaoWu configuration',
      status: 'available',
    },
    {
      name: 'path',
      summary: 'Print the resolved configuration file path',
      status: 'available',
    },
    {
      name: 'validate',
      summary: 'Validate the resolved configuration file',
      status: 'available',
    },
    {
      name: 'get',
      summary: 'Read one supported configuration key',
      status: 'available',
    },
    {
      name: 'set',
      summary: 'Preview or write one supported configuration key',
      status: 'available',
      sensitive: true,
    },
    {
      name: 'migrate',
      summary: 'Preview or apply safe config migrations',
      status: 'available',
      sensitive: true,
    },
  ],
} as const satisfies DomainDefinition;
