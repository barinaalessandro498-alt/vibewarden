import { makeFinding } from '../core/finding.ts';
import { LIMITS } from '../core/limits.ts';
import type { Finding, ScanFile } from '../core/types.ts';
import { evidenceFor } from './secrets/detect.ts';

const RULES_FILE = /\.rules$/i;
const RULES_SERVICE = /\bservice\s+(?:cloud\.firestore|firebase\.storage)\b/;
const RTDB_FILE = /(?:^|\/)database\.rules\.json$/i;
const OPS = '(?:read|write|get|list|create|update|delete)';
// "allow read, write;" (nessuna condizione = sempre) oppure "allow read: if true;" (non seguito da &&).
export const ALLOW_OPEN = new RegExp(
  String.raw`\ballow\s+${OPS}(?:\s*,\s*${OPS}){0,6}\s*(?::\s*if\s+true\b(?!\s*&&)[^;]{0,200})?;`,
);
const RTDB_OPEN = /"\.(?:read|write)"\s*:\s*(?:true\b|"true")/;

export type FirebaseRulesKind = 'rules' | 'rtdb';

/** "rules" per Firestore/Storage, "rtdb" per Realtime Database, null se non è un file di regole. */
export function firebaseRulesKind(file: ScanFile, content: string): FirebaseRulesKind | null {
  if (RULES_FILE.test(file.path) && RULES_SERVICE.test(content)) return 'rules';
  if (RTDB_FILE.test(file.path)) return 'rtdb';
  return null;
}

/** Le regole Firestore/Storage hanno commenti //: vanno tolti prima di cercare. */
export function ruleLine(raw: string, kind: FirebaseRulesKind): string {
  return kind === 'rules' ? raw.replace(/\/\/.*$/, '') : raw;
}

export function checkFirebaseRules(file: ScanFile, lines: string[], content: string): Finding[] {
  if (!file.exposed) return [];
  const kind = firebaseRulesKind(file, content);
  if (!kind) return [];

  const findings: Finding[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (raw.length > LIMITS.maxLineLength) continue;
    const line = ruleLine(raw, kind);
    if ((kind === 'rules' && ALLOW_OPEN.test(line)) || (kind === 'rtdb' && RTDB_OPEN.test(line))) {
      findings.push(makeFinding('FIR001', { file: file.path, line: i + 1, evidence: evidenceFor(raw, false) }));
    }
  }
  return findings;
}
