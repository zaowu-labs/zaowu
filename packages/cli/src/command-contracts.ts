import { DOMAIN_DEFINITIONS } from './domains.js';

export interface CommandContract {
  id: string;
  args: readonly string[];
  helpArgs: readonly string[];
  helpIncludes: readonly string[];
  json: boolean;
  sensitive: boolean;
  schemaFile?: string;
}

const commandSchemaFile = (id: string): string =>
  `schemas/zaowu.command.${id.replace('.', '-')}.schema.json`;

/**
 * Root command surfaces tracked in docs/CAPABILITY_MATRIX.md that are not
 * COMMAND_CONTRACTS entries (aliases of `--help`/`--version`). The capability
 * matrix check and `zw doctor` both derive their counts from this list so the
 * two can never drift apart.
 */
export const ADDITIONAL_ROOT_SURFACES = ['zw help', 'zw --version', 'zw version'] as const;

export const COMMAND_CONTRACTS: readonly CommandContract[] = [
  {
    id: 'root.help',
    args: ['--help'],
    helpArgs: ['--help'],
    helpIncludes: ['ZaoWu / 造物', 'zw doctor'],
    json: true,
    sensitive: false,
  },
  {
    id: 'init',
    args: ['init'],
    helpArgs: ['init', '--help'],
    helpIncludes: ['ZaoWu Init', 'zw init --yes', '--plan-fingerprint <hash>'],
    json: true,
    sensitive: true,
    schemaFile: commandSchemaFile('init'),
  },
  {
    id: 'doctor',
    args: ['doctor'],
    helpArgs: ['doctor', '--help'],
    helpIncludes: ['ZaoWu Doctor', 'zw doctor --json'],
    json: true,
    sensitive: false,
    schemaFile: commandSchemaFile('doctor'),
  },
  ...DOMAIN_DEFINITIONS.flatMap((domain) =>
    domain.commands
      .filter((action) => action.status === 'available')
      .map((action) => {
        const args = [domain.name, action.name];
        const id = args.join('.');
        const title = args
          .map((part) => (part === 'ai' ? 'AI' : part[0].toUpperCase() + part.slice(1)))
          .join(' ');
        return {
          id,
          args,
          helpArgs: [...args, '--help'],
          helpIncludes: ['ZaoWu ' + title, 'zw ' + args.join(' ')],
          json: true,
          sensitive: Boolean(action.sensitive),
          schemaFile: commandSchemaFile(id),
        };
      })
  ),
];
