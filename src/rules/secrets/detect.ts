import { LIMITS } from '../../core/limits.ts';
import { entropy, fingerprint, maskSecret } from '../../core/mask.ts';
import { looksLikePlaceholder, SECRET_PATTERNS } from './patterns.ts';

/**
 * Risultato di un rilevamento. Contiene SOLO l'anteprima mascherata e l'impronta:
 * il valore reale non esce mai da questo modulo.
 */
export interface SecretHit {
  ruleId: string;
  type: string;
  masked: string;
  fingerprint: string;
  column: number;
}

export function findSecretsInLine(line: string, nextLine = ''): SecretHit[] {
  if (line.length > LIMITS.maxLineLength) return [];
  const hits: SecretHit[] = [];
  for (const pattern of SECRET_PATTERNS) {
    for (const match of line.matchAll(pattern.regex)) {
      const value = match[0];
      const index = match.index ?? 0;
      const ctx = { rest: line.slice(index + value.length), nextLine };
      const ruleId = pattern.classify ? pattern.classify(value, ctx) : pattern.ruleId;
      if (!ruleId) continue;
      if (!pattern.skipPlaceholderCheck && looksLikePlaceholder(value)) continue;
      hits.push({
        ruleId,
        type: pattern.type,
        masked: pattern.mask ? pattern.mask(value) : maskSecret(value),
        fingerprint: fingerprint(pattern.fingerprintSource ? pattern.fingerprintSource(value, ctx) : value),
        column: index + 1,
      });
    }
  }
  return hits;
}

const QUOTED_TOKEN = /(['"`])([A-Za-z0-9+/_=.-]{24,500})\1/g;

/** Maschera tutti i segreti riconoscibili in un testo, più le stringhe lunghe e casuali. */
export function redact(text: string): string {
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern.regex, (value) => (pattern.mask ? pattern.mask(value) : maskSecret(value)));
  }
  return out.replace(QUOTED_TOKEN, (whole, quote: string, token: string) =>
    looksRandom(token) ? `${quote}${maskSecret(token)}${quote}` : whole,
  );
}

/** Estratto da mostrare nel report: sempre redatto e accorciato. */
export function evidenceFor(line: string, isEnvFile: boolean): string {
  let text = line.trim();
  const eq = text.indexOf('=');
  if (isEnvFile && eq !== -1) {
    // In un .env ogni valore è potenzialmente un segreto: lo mascheriamo sempre.
    const value = unquote(text.slice(eq + 1).trim());
    text = `${text.slice(0, eq + 1)}${value ? maskSecret(value) : ''}`;
  } else {
    text = redact(text);
  }
  const max = LIMITS.maxEvidenceLength;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function unquote(value: string): string {
  return value.replace(/^(['"])(.*)\1$/, '$2');
}

function looksRandom(token: string): boolean {
  return /\d/.test(token) && /[a-z]/.test(token) && /[A-Z]/.test(token) && entropy(token) >= 3.5;
}
