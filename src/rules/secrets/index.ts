import { makeFinding } from '../../core/finding.ts';
import { LIMITS } from '../../core/limits.ts';
import { fingerprint, maskSecret } from '../../core/mask.ts';
import type { Finding, ScanFile, SecretInfo, Severity } from '../../core/types.ts';
import { evidenceFor, findSecretsInLine, unquote, type SecretHit } from './detect.ts';
import { looksLikePlaceholder } from './patterns.ts';

/** Prefissi delle variabili che i bundler copiano nel codice del browser. */
const CLIENT_VAR = /\b(?:NEXT_PUBLIC|NUXT_PUBLIC|EXPO_PUBLIC|VITE|REACT_APP|PUBLIC)_[A-Z0-9_]{1,100}/g;
const SENSITIVE_NAME =
  /SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|PASSWD|OPENAI|ANTHROPIC|DATABASE_URL|DB_PASS|AWS_SECRET|GITHUB_TOKEN|STRIPE_SK/;
const AWS_SECRET_NAME = /secret[_-]?access[_-]?key|aws[_-]?secret/i;
const AWS_SECRET_VALUE = /(?<![A-Za-z0-9/+])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/;

export { checkHistory } from './history.ts';

export function checkSecrets(file: ScanFile, lines: string[]): Finding[] {
  const findings: Finding[] = [];
  const reportedClientVars = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.length > LIMITS.maxLineLength) continue;
    const lineNo = i + 1;
    const hits = findSecretsInLine(line, lines[i + 1] ?? '');
    const clientVars = [...line.matchAll(CLIENT_VAR)].map((m) => m[0]);

    if (hits.length > 0 && clientVars.length > 0) {
      for (const hit of hits) {
        findings.push(
          makeFinding('SEC010', {
            file: file.path,
            line: lineNo,
            evidence: evidenceFor(line, file.isEnvFile),
            secret: toSecretInfo(hit),
          }),
        );
      }
      continue;
    }

    // Un .env ignorato da git è il posto giusto per i segreti: lì contano solo le variabili pubbliche.
    if (file.exposed) {
      for (const hit of hits) {
        findings.push(
          makeFinding(hit.ruleId, {
            file: file.path,
            line: lineNo,
            evidence: evidenceFor(line, file.isEnvFile),
            secret: toSecretInfo(hit),
            severity: hit.ruleId === 'SEC006' ? awsSeverity(lines, i) : undefined,
          }),
        );
      }
    }
    if (hits.length > 0) continue;
    if (file.isEnvFile && line.trimStart().startsWith('#')) continue;

    const sensitive = clientVars.find((v) => SENSITIVE_NAME.test(v) && !reportedClientVars.has(v));
    if (!sensitive) continue;
    const secret = file.isEnvFile ? envValueSecret(line, sensitive) : undefined;
    if (file.isEnvFile && !secret) continue; // variabile vuota o segnaposto
    reportedClientVars.add(sensitive);
    findings.push(
      makeFinding('SEC010', {
        file: file.path,
        line: lineNo,
        evidence: evidenceFor(line, file.isEnvFile),
        secret,
      }),
    );
  }
  return findings;
}

function toSecretInfo(hit: SecretHit): SecretInfo {
  return { type: hit.type, masked: hit.masked, fingerprint: hit.fingerprint };
}

/** Il solo Access Key ID non basta per autenticarsi: è critico solo se c'è anche il secret vicino. */
function awsSeverity(lines: string[], index: number): Severity {
  const from = Math.max(0, index - 3);
  const to = Math.min(lines.length - 1, index + 3);
  for (let j = from; j <= to; j++) {
    const l = lines[j] ?? '';
    if (AWS_SECRET_NAME.test(l) && AWS_SECRET_VALUE.test(l)) return 'critical';
  }
  return 'high';
}

function envValueSecret(line: string, name: string): SecretInfo | undefined {
  const eq = line.indexOf('=');
  if (eq === -1) return undefined;
  const value = unquote(line.slice(eq + 1).trim());
  if (!value || looksLikePlaceholder(value)) return undefined;
  return { type: `Valore di ${name}`, masked: maskSecret(value), fingerprint: fingerprint(value) };
}
