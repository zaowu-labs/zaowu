import { describe, expect, it } from 'vitest';
import {
  assertOperationPlanFingerprint,
  ZaoWuError,
  createContentOperationSubjects,
  createOperationPlan,
} from './index';

describe('operation plans', () => {
  it('adds a stable fingerprint for the operational footprint', () => {
    const preview = createOperationPlan({
      confirmationRequired: true,
      subjects: ['config:project.name'],
      reads: ['zw.yml'],
      writes: ['zw.yml'],
    });
    const confirmed = createOperationPlan({
      confirmationRequired: false,
      subjects: ['config:project.name'],
      reads: ['zw.yml'],
      writes: ['zw.yml'],
    });

    expect(preview.fingerprintAlgorithm).toBe('sha256-v2');
    expect(preview.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(confirmed.fingerprint).toBe(preview.fingerprint);
  });

  it('changes the fingerprint when the operational footprint changes', () => {
    const first = createOperationPlan({
      subjects: ['plugin:readme-gen'],
      writes: ['.zaowu/plugins/readme-gen.json'],
    });
    const second = createOperationPlan({
      subjects: ['plugin:readme-gen'],
      deletes: ['.zaowu/plugins/readme-gen.json'],
    });

    expect(second.fingerprint).not.toBe(first.fingerprint);
  });

  it('keeps the same fingerprint regardless of list element order', () => {
    const first = createOperationPlan({
      subjects: ['plugin:readme-gen', 'plugin:test'],
      reads: ['file-a.txt', 'file-b.txt'],
    });
    const second = createOperationPlan({
      subjects: ['plugin:test', 'plugin:readme-gen'],
      reads: ['file-b.txt', 'file-a.txt'],
    });

    expect(second.fingerprint).toBe(first.fingerprint);
  });

  it('creates stable content subjects for write fingerprints', () => {
    expect(createContentOperationSubjects('Hello ZaoWu')).toEqual([
      'content-sha256:a7d02f19394cf02b00f12731918b84444a4b66fbb70a063dd52eb7c4525bd5eb',
      'content-length:11',
    ]);
  });
});

it('binds ordered execution but ignores display copy', () => {
  const make = (executes: string[], notes: string[]) =>
    createOperationPlan({ executes, notes }).fingerprint;
  expect(make(['a', 'b'], ['preview'])).not.toBe(make(['b', 'a'], ['preview']));
  expect(make(['a', 'b'], ['preview'])).toBe(make(['a', 'b'], ['预览']));
});

it.each(['earlier format', 'changed list', 'incomplete'])(
  'requires a fresh plan before confirmation for %s',
  (change) => {
    const plan = createOperationPlan({ writes: ['first.txt'] });
    if (change === 'earlier format') Object.assign(plan, { fingerprintAlgorithm: 'sha256-v1' });
    if (change === 'changed list') plan.writes.push('extra.txt');
    if (change === 'incomplete') Reflect.deleteProperty(plan, 'writes');
    expect(() =>
      assertOperationPlanFingerprint(plan.fingerprint, plan, false, ZaoWuError)
    ).not.toThrow();
    for (const expected of [plan.fingerprint, undefined]) {
      expect(() => assertOperationPlanFingerprint(expected, plan, true, ZaoWuError)).toThrow(
        expect.objectContaining({ code: 'OPERATION_PLAN_MISMATCH' })
      );
    }
  }
);

it('accepts an earlier plan for inspection and requires re-planning before confirmation', () => {
  const stored = { ...createOperationPlan(), fingerprintAlgorithm: 'sha256-v1' as const };
  class EarlierError extends Error {
    constructor(readonly options: { code: 'OPERATION_PLAN_MISMATCH'; message: string }) {
      super(options.message);
    }
  }
  expect(() =>
    assertOperationPlanFingerprint(stored.fingerprint, stored, true, EarlierError)
  ).toThrow(EarlierError);
  expect(() => assertOperationPlanFingerprint(undefined, stored, true, EarlierError)).toThrow(
    /outdated/
  );
  expect(() =>
    assertOperationPlanFingerprint(undefined, stored, false, EarlierError)
  ).not.toThrow();
});

it('rejects invalid persisted fields even when no separate approval was supplied', () => {
  const valid = createOperationPlan({ writes: ['a'] });
  for (const edit of [
    { writes: 'a' },
    { confirmationRequired: undefined },
    { notes: [true] },
    { notes: Array(2) },
    { secrets: undefined },
    { risk: null },
  ]) {
    const plan = Object.assign({ ...valid }, edit);
    expect(() => assertOperationPlanFingerprint(undefined, plan, true, ZaoWuError)).toThrow(
      expect.objectContaining({ code: 'OPERATION_PLAN_MISMATCH' })
    );
  }
});

it('distinguishes a missing approval from an invalid explicit value', () => {
  const plan = createOperationPlan();
  for (const expected of [
    '',
    '   ',
    'invalid-token',
    'z'.repeat(64),
    '1'.repeat(63),
    'f'.repeat(65),
  ]) {
    expect(() => assertOperationPlanFingerprint(expected, plan, true, ZaoWuError)).toThrow(
      expect.objectContaining({
        code: 'OPERATION_PLAN_MISMATCH',
        why: expect.stringContaining('64 hexadecimal'),
      })
    );
  }
  expect(() => assertOperationPlanFingerprint(undefined, plan, true, ZaoWuError)).not.toThrow();
  expect(() =>
    assertOperationPlanFingerprint(
      ' ' + plan.fingerprint.toUpperCase() + ' ',
      plan,
      true,
      ZaoWuError
    )
  ).not.toThrow();
});
