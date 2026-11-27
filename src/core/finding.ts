import { getRule } from './catalog.ts';
import type { Finding, SecretInfo, Severity } from './types.ts';

export interface FindingInput {
  file: string;
  line?: number;
  commit?: string;
  /** Deve essere già redatto (vedi evidenceFor). */
  evidence: string;
  secret?: SecretInfo;
  details?: Record<string, string>;
  /** Sostituisce la gravità di default della regola. */
  severity?: Severity;
}

export function makeFinding(ruleId: string, input: FindingInput): Finding {
  const rule = getRule(ruleId);
  return {
    ruleId,
    severity: input.severity ?? rule.severity,
    title: rule.title,
    category: rule.category,
    risk: rule.risk,
    needsReview: rule.needsReview ?? false,
    file: input.file,
    line: input.line,
    commit: input.commit,
    evidence: input.evidence,
    secret: input.secret,
    details: input.details,
  };
}
