import { SEVERITY_RANK, type Finding, type Severity } from './types.ts';

// La formula è documentata in docs/scoring.md: se cambi qui, aggiorna anche lì.
export const PENALTY: Record<Severity, number> = { critical: 30, high: 12, medium: 4, low: 1 };
export const REPEAT_FACTOR = 0.5;
export const NEEDS_REVIEW_FACTOR = 0.5;
export const CRITICAL_CAP = 40;

export function computeScore(findings: Finding[]): number {
  const seen = new Set<string>();
  let penalty = 0;
  // Ordinati per gravità: la prima occorrenza di una regola (quella a peso pieno) è la più grave.
  const ordered = [...findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  for (const f of ordered) {
    let p = PENALTY[f.severity];
    if (seen.has(f.ruleId)) p *= REPEAT_FACTOR;
    else seen.add(f.ruleId);
    if (f.needsReview) p *= NEEDS_REVIEW_FACTOR;
    penalty += p;
  }
  let score = Math.max(0, Math.round(100 - penalty));
  if (findings.some((f) => f.severity === 'critical')) score = Math.min(score, CRITICAL_CAP);
  return score;
}
