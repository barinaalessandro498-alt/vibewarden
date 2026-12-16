import { tr } from '../../core/i18n.ts';
import path from 'node:path';
import { makeFinding } from '../../core/finding.ts';
import { runGit } from '../../core/git.ts';
import { LIMITS } from '../../core/limits.ts';
import type { Finding, ScanWarning } from '../../core/types.ts';
import { SKIP_DIRS } from '../../core/walker.ts';
import { isEnvFileName } from '../env.ts';
import { evidenceFor, findSecretsInLine } from './detect.ts';

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Cerca segreti nelle righe AGGIUNTE negli ultimi commit.
 * `known` contiene le impronte già trovate nei file attuali: quelle non vengono ripetute.
 */
export async function checkHistory(root: string, known: Set<string>, warnings: ScanWarning[]): Promise<Finding[]> {
  const res = await runGit(
    root,
    [
      'log',
      '-p',
      `-n${LIMITS.historyCommits}`,
      '--format=%x00%h',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--no-prefix',
      '--relative',
      '-U0',
    ],
    undefined,
    LIMITS.historyMaxBytes,
  );
  if (!res || res.code !== 0) {
    warnings.push({
      code: 'history-unavailable',
      message: tr('Git history not scanned (no commits, history too large or git not available).', 'Cronologia git non analizzata (nessun commit, cronologia troppo grande o git non disponibile).'),
    });
    return [];
  }

  const findings: Finding[] = [];
  const seen = new Set(known);
  const lines = res.stdout.split('\n');
  let commit = '';
  let file: string | null = null;
  let newLine = 0;
  let oldLeft = 0;
  let newLeft = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (oldLeft > 0 || newLeft > 0) {
      if (raw.startsWith('+')) {
        if (file) {
          const next = lines[i + 1] ?? '';
          scanAddedLine(raw.slice(1), next.startsWith('+') ? next.slice(1) : '', file, newLine);
        }
        newLeft--;
        newLine++;
        continue;
      }
      if (raw.startsWith('-')) {
        oldLeft--;
        continue;
      }
      if (raw.startsWith(' ')) {
        oldLeft--;
        newLeft--;
        newLine++;
        continue;
      }
      if (raw.startsWith('\\')) continue;
      oldLeft = 0;
      newLeft = 0;
    }
    if (raw.startsWith('\0')) {
      commit = raw.slice(1).trim();
      file = null;
      continue;
    }
    if (raw.startsWith('+++ ')) {
      const p = unquotePath(raw.slice(4).trim());
      file = p === '/dev/null' || isSkippedPath(p) ? null : p;
      continue;
    }
    const hunk = HUNK.exec(raw);
    if (hunk) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      newLine = Number(hunk[2]);
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3]);
    }
  }
  return findings;

  function scanAddedLine(text: string, nextLine: string, filePath: string, lineNo: number): void {
    for (const hit of findSecretsInLine(text, nextLine)) {
      if (seen.has(hit.fingerprint)) continue;
      seen.add(hit.fingerprint);
      findings.push(
        makeFinding('SEC020', {
          file: filePath,
          line: lineNo,
          commit,
          evidence: evidenceFor(text, isEnvFileName(path.posix.basename(filePath))),
          secret: { type: hit.type, masked: hit.masked, fingerprint: hit.fingerprint },
        }),
      );
    }
  }
}

function isSkippedPath(p: string): boolean {
  return p.split('/').some((segment) => SKIP_DIRS.has(segment));
}

function unquotePath(p: string): string {
  if (p.length >= 2 && p.startsWith('"') && p.endsWith('"')) {
    return p.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  return p;
}
