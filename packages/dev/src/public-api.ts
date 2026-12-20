import type ts from 'typescript';
import {
  entryLibraries,
  sharedEnvironment,
  type TypeEnvironment,
} from './platform-declarations.js';
import { publicEntries } from './public-entries.js';
import { publicReport, type PublicReport, type PublicApiImpact } from './public-report.js';
import { surfaceReader, type Snapshot, type SurfacePair } from './public-surface.js';
import { contractReader } from './public-types.js';

export type {
  PublicApiImpact,
  PublicApiIssue,
  PublicApiGap,
  PublicMemberDeclaration,
} from './public-report.js';

interface Match extends SurfacePair {
  coverage: PublicApiImpact['entries'][number];
}

function matchEntries(
  compiler: typeof ts,
  prior: Snapshot,
  current: Snapshot,
  { entries, gap, issue }: PublicReport
) {
  const oldLibraries = entryLibraries(prior),
    newLibraries = entryLibraries(current);
  const groups = new Map<TypeEnvironment, Match[]>();
  let remainingExports = 20000;
  const readOld = surfaceReader(compiler, prior),
    readNew = surfaceReader(compiler, current);
  for (const { entry, before: file, after: target, removedAt } of publicEntries(
    compiler,
    prior,
    current,
    gap
  )) {
    if (removedAt) {
      entries.push({ entry, before: file, checkedExports: 0 });
      issue({ entry, kind: 'removed-entry', before: removedAt });
      continue;
    }
    if (!target) continue;
    const old = readOld(file),
      updated = readNew(target);
    if (!old || !updated) {
      gap({ entry, reason: 'incomplete-surface' });
      continue;
    }
    remainingExports -= old.size;
    if (remainingExports < 0) {
      gap({ reason: 'limit' });
      break;
    }
    const environment = sharedEnvironment(oldLibraries(file), newLibraries(target));
    const matches = groups.get(environment) ?? [];
    const coverage = { entry, before: file, after: target, checkedExports: 0 };
    matches.push({ from: file, to: target, old, updated, coverage });
    groups.set(environment, matches);
    entries.push(coverage);
  }

  return groups;
}

function compareSurface(
  { from, to, old, updated, coverage }: Match,
  environment: TypeEnvironment,
  reader: ReturnType<typeof contractReader>,
  report: PublicReport
) {
  const { issue, gap } = report;
  const { entry } = coverage;
  for (const [exportName, member] of old) {
    const replacement = updated.get(exportName);
    if (!member || (!replacement && updated.has(exportName))) {
      gap({ entry, exportName, reason: 'incomplete-surface' });
      continue;
    }
    coverage.checkedExports++;
    const before = member.location;
    if (!replacement) {
      issue({ entry, exportName, before, kind: 'removed-export' });
      continue;
    }
    const site = { entry, exportName, before, after: replacement.location };
    if (member.type && !replacement.type) issue({ ...site, kind: 'lost-type' });
    if (member.resolved) {
      if (!replacement.resolved) {
        issue({ ...site, kind: 'lost-value' });
        continue;
      }
      coverage.typeEnvironment = environment;
      reader.value(from, to, site, member.resolved, replacement.resolved, report);
    } else if (member.type && replacement.type) {
      coverage.typeEnvironment = environment;
      reader.declared(from, to, site, report);
    }
  }
}

export function comparePublicApi(
  compiler: typeof ts,
  prior: Snapshot,
  current: Snapshot
): PublicApiImpact {
  const report = publicReport();
  const groups = matchEntries(compiler, prior, current, report);
  // Give each environment its own globals. Build the compiler lazily so a
  // package consisting solely of removed names pays no cost.
  for (const [environment, matches] of groups) {
    const reader = contractReader(compiler, prior, current, matches, environment);
    for (const match of matches) compareSurface(match, environment, reader, report);
  }
  return report.finish();
}
