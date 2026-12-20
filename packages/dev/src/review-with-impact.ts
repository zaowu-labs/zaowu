import type {
  BranchReviewResult,
  DevCommandRunner,
  DevReviewMode,
  DevReviewResult,
} from './contracts.js';
import { branchResult, collectBranch } from './branch-review.js';
import { collectReview, analyzeReview } from './review.js';
import { analyzeImpact, type ReviewImpact, type ImpactOptions } from './impact.js';

// Keep ordinary patch reviews synchronous. Only the selected impact scope
// may use bindings from source outside the changed lines.
export async function reviewWithImpact(
  runner: DevCommandRunner,
  cwd: string,
  scope: DevReviewMode | { base: string },
  options: ImpactOptions = {}
): Promise<(DevReviewResult | BranchReviewResult) & { impact: ReviewImpact }> {
  if (typeof scope === 'object') {
    const patch = collectBranch(runner, cwd, scope.base);
    const impact = await analyzeImpact(runner, cwd, patch.range, options, patch.hunks);
    return { ...branchResult(patch), impact };
  }
  const { source, summary, hunks } = collectReview(runner, { cwd, mode: scope });
  const impact = await analyzeImpact(runner, cwd, source, options, hunks);
  return { ...analyzeReview(source, summary, hunks), impact };
}
