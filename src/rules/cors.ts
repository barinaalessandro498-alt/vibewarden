import { makeFinding } from '../core/finding.ts';
import { LIMITS } from '../core/limits.ts';
import { TEST_FILE } from '../core/paths.ts';
import type { Finding, ScanFile } from '../core/types.ts';
import { evidenceFor } from './secrets/detect.ts';

const CODE_FILE = /\.(?:[cm]?[jt]sx?)$/;
const CONFIG_FILE = /(?:^|\/)(?:vercel\.json|netlify\.toml|_headers|serverless\.ya?ml)$/;

const ORIGIN_STAR = /\borigin\s*:\s*['"`]\*['"`]/;
const ORIGIN_REFLECT =
  /\borigin\s*:\s*(?:true\b|req(?:uest)?\.headers(?:\.origin\b|\[\s*['"]origin['"]\s*\]))/;
const ACAO = /access-control-allow-origin/i;
const STAR_VALUE = /['"`]\*['"`]|:\s*\*\s*$/;
const REFLECT_VALUE = /req(?:uest)?\.headers(?:\.origin\b|\[\s*['"]origin['"]\s*\])|req\.get\(\s*['"]origin['"]\s*\)/i;
const CORS_DEFAULT = /\bcors\(\s*\)/;
const CREDENTIALS_OPTION = /\bcredentials\s*:\s*true\b/;
const CREDENTIALS_HEADER = /access-control-allow-credentials/i;
const COMMENT = /^\s*(?:\/\/|\/?\*|#)/;
const WINDOW = 15;

export function checkCors(file: ScanFile, lines: string[]): Finding[] {
  if ((!CODE_FILE.test(file.path) && !CONFIG_FILE.test(file.path)) || TEST_FILE.test(file.path)) return [];
  const findings: Finding[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.length > LIMITS.maxLineLength || COMMENT.test(line)) continue;

    let ruleId: string | null = null;
    if (ORIGIN_REFLECT.test(line) || (ACAO.test(line) && REFLECT_VALUE.test(line))) {
      ruleId = hasCredentialsNear(lines, i) ? 'COR002' : 'COR003';
    } else if (ORIGIN_STAR.test(line) || (ACAO.test(line) && starNear(lines, i))) {
      ruleId = hasCredentialsNear(lines, i) ? 'COR001' : 'COR003';
    } else if (CORS_DEFAULT.test(line)) {
      // cors() senza opzioni risponde con Access-Control-Allow-Origin: *
      ruleId = 'COR003';
    }
    if (ruleId) {
      findings.push(makeFinding(ruleId, { file: file.path, line: i + 1, evidence: evidenceFor(line, false) }));
    }
  }
  return findings;
}

function starNear(lines: string[], index: number): boolean {
  for (let j = index; j <= Math.min(lines.length - 1, index + 2); j++) {
    if (STAR_VALUE.test(lines[j] ?? '')) return true;
  }
  return false;
}

function hasCredentialsNear(lines: string[], index: number): boolean {
  const from = Math.max(0, index - WINDOW);
  const to = Math.min(lines.length - 1, index + WINDOW);
  for (let j = from; j <= to; j++) {
    const l = lines[j] ?? '';
    if (l.length > LIMITS.maxLineLength) continue;
    if (CREDENTIALS_OPTION.test(l)) return true;
    if (CREDENTIALS_HEADER.test(l)) {
      const around = `${l} ${lines[j + 1] ?? ''} ${lines[j + 2] ?? ''}`;
      if (/\btrue\b/.test(around)) return true;
    }
  }
  return false;
}
