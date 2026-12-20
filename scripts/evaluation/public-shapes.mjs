// The only consumer lives outside the repository. Compare the package
// contract, repair it, then require a clean result on the same command.
export function shapeChanges({ put, git, check }) {
  const file = 'timing/read.ts';
  const baseline = [
    'export interface Options {book:{limit?:number}}',
    'export type Entry<T> = {records:{item:T}[]};',
    'export type Page<T=string> = T[];',
    'export const defaults={size:12,units:"days"};',
    'export interface Row {id:number;note?:string}',
    'export type Metric<T> = {value:T};',
  ].join('\n');
  put(file, baseline);
  git('add', '--', '.');
  const flags = ['dev', 'review', '--worktree', '--public-api', '--strict'];
  const evidence = ({ strictPassed, reviewChecks, impact: { publicApi: api } }) => [
    strictPassed,
    reviewChecks.callerErrors,
    reviewChecks.apiBreaks,
    reviewChecks.apiGaps,
    api.checkedTypes,
    api.checkedValues,
    api.issues.map((i) => [
      i.exportName,
      i.kind,
      i.memberPath ?? i.argumentCount ?? i.parameter ?? null,
    ]),
  ];
  put(
    file,
    baseline
      .replace('limit?', 'limit')
      .replace('item:T', 'item?:T')
      .replace('T=string', 'T')
      .replace(',units:"days"', '')
      .replace(';note?:string', '')
      .replace('Metric<T>', 'Metric<T extends number>')
  );
  check(
    'dev',
    'distinguish type inputs, outputs, properties, generic arguments and exported values',
    flags,
    [
      false,
      0,
      6,
      0,
      3,
      1,
      [
        ['Page', 'type-arity', 0],
        ['Options', 'type-input', ['book', 'limit']],
        ['Entry', 'type-output', ['records', '[]', 'item']],
        ['defaults', 'value-type', null],
        ['Row', 'lost-member', ['note']],
        ['Metric', 'type-constraint', 1],
      ],
    ],
    evidence,
    { exit: 1 }
  );
  put(
    file,
    baseline
      .replace('Entry<T>', 'Entry<U>')
      .replace('item:T', 'item:U')
      .replace('size:12', 'size:7')
      .replace('Metric<T>', 'Metric<T,Unused=string>')
  );
  check(
    'dev',
    'allow changed implementation values, renamed parameters and a new optional type argument',
    flags,
    [true, 0, 0, 0, 5, 1, []],
    evidence
  );
}

// Downstream property reads can fail even when both versions remain
// assignable. Exercise the same edit through an asynchronous public API.
export function publicReads({ put, git, check }) {
  const file = 'timing/read.ts';
  const old =
    'export declare function load(): Promise<{rows:{id:number; unit?:string; note?:string}[]; page?:number}>;';
  put(file, old);
  git('add', '--', '.');
  const flags = ['dev', 'review', '--worktree', '--public-api', '--strict'];
  const inspect = (r) => [
    r.strictPassed,
    r.reviewChecks.apiBreaks,
    r.reviewChecks.apiGaps,
    r.impact.publicApi.issues.map((i) => [
      i.exportName,
      i.kind,
      i.memberPath,
      i.additionalMemberPaths,
    ]),
  ];
  put(file, old.replace('; unit?:string; note?:string', '').replace('; page?:number', ''));
  check(
    'dev',
    'locate three lost optional reads in an otherwise assignable Promise',
    flags,
    [
      false,
      1,
      0,
      [['load', 'lost-member', ['rows', '[]', 'unit'], [['rows', '[]', 'note'], ['page']]]],
    ],
    inspect,
    { exit: 1 }
  );
  put(file, old.replace('id:number', 'id:string').replace('; note?:string', ''));
  check(
    'dev',
    'distinguish an incompatible Promise result from a missing optional property read',
    flags,
    [
      false,
      2,
      0,
      [
        ['load', 'return-type', ['rows', '[]', 'id'], undefined],
        ['load', 'lost-member', ['rows', '[]', 'note'], undefined],
      ],
    ],
    inspect,
    { exit: 1 }
  );
  put(file, old.replace('id:number', 'id:number; count:number'));
  check(
    'dev',
    'accept repaired optional reads alongside a new result field',
    flags,
    [true, 0, 0, []],
    inspect
  );

  const blank = ' {kind:"blank";column:number}';
  const other = ' {kind:"duplicate";column:number;original?:string}';
  const tagged = (variants) =>
    'type Row = ' + variants.join('|') + ';\nexport declare function load():Promise<{rows:Row[]}>;';
  put(file, tagged([blank, other]));
  git('add', '--', '.');
  put(file, tagged([other.replace(';original?:string', ''), blank]));
  check(
    'dev',
    'locate an optional field read after narrowing a reordered result',
    flags,
    [false, 1, 0, [['load', 'lost-member', ['rows', '[]', 'original'], undefined]]],
    inspect,
    { exit: 1 }
  );
  put(file, tagged([other, blank]));
  check(
    'dev',
    'allow reordered variants after the missing field is restored',
    flags,
    [true, 0, 0, []],
    inspect
  );

  const types = 'timing/units.ts';
  const exported =
    'import type {Unit} from "./units";\nexport interface Reading {\n  unit: Unit;\n  count:number;\n}\nexport declare function load():Promise<Reading[]>;';
  put(file, exported);
  put(types, 'export type Unit = "value-before";');
  git('add', '--', '.');
  put(file, '// moved field\n' + exported);
  put(types, '\n\nexport type Unit = "value-after";');
  const location = (name, line, column) => ({ filePath: name, line, column });
  const declarations = {
    before: location(file, 3, 3),
    after: location(file, 4, 3),
    beforeType: location(types, 1, 13),
    afterType: location(types, 3, 13),
  };
  check(
    'dev',
    'trace both directions and a promise to the same moved property and imported type',
    flags,
    [
      false,
      3,
      0,
      false,
      ...[['[]', 'unit'], ['unit'], ['unit']].map((path) => ({ path, ...declarations })),
    ],
    (r) => [
      r.strictPassed,
      r.reviewChecks.apiBreaks,
      r.reviewChecks.apiGaps,
      JSON.stringify(r).includes('value-after'),
      ...r.impact.publicApi.issues.map((i) => i.memberDeclarations?.[0]),
    ],
    { exit: 1 }
  );
  put(types, '\n\nexport type Unit = "value-before";');
  git('add', '--', '.');
  put(file, exported.replace('  count:number;\n', ''));
  check(
    'dev',
    'use only the old location for a missing field in a returned record',
    flags,
    [
      ['return-type', { path: ['[]', 'count'], before: location(file, 5, 3) }],
      ['type-output', { path: ['count'], before: location(file, 5, 3) }],
    ],
    (r) => r.impact.publicApi.issues.map((i) => [i.kind, i.memberDeclarations?.[0]]),
    { exit: 1 }
  );
  put(file, exported);
}
