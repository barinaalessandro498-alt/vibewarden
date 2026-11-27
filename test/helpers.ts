import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ScanFile } from '../src/core/types.ts';
import { isEnvFileName } from '../src/rules/env.ts';

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const UPPER_DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function rand(n: number, alphabet = ALNUM): string {
  return [...randomBytes(n)].map((b) => alphabet[b % alphabet.length]).join('');
}

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function jwt(role: string): string {
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ iss: 'supabase', role })}.${rand(43)}`;
}

/** Intestazione PEM composta a pezzi, così nessun file del repository sembra una chiave privata. */
export const PEM_HEADER = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ');

/**
 * Segreti FINTI generati a ogni esecuzione. Nel repository non c'è nessuna stringa che li riproduca:
 * GitHub push protection e gli scanner dei provider non li vedono.
 */
export const fake = {
  anthropic: () => ['sk', 'ant', 'api03', rand(93)].join('-'),
  openai: () => ['sk', 'proj', rand(60)].join('-'),
  openaiLegacy: () => `sk-${rand(20)}${'T3Blbk' + 'FJ'}${rand(20)}`,
  stripeLive: () => ['sk', 'live', rand(24)].join('_'),
  stripeTest: () => ['sk', 'test', rand(24)].join('_'),
  supabaseSecret: () => ['sb', 'secret', rand(32)].join('_'),
  serviceRole: () => jwt('service_role'),
  anon: () => jwt('anon'),
  awsId: () => `${'AK'}${'IA'}${rand(16, UPPER_DIGITS)}`,
  awsSecret: () => rand(40, `${ALNUM}/+`),
  github: () => [`gh${'p'}`, rand(36)].join('_'),
  githubPat: () => ['github', 'pat', rand(82, `${ALNUM}_`)].join('_'),
  pemBody: () => Array.from({ length: 3 }, () => rand(64, `${ALNUM}+/`)).join('\n'),
};

export function scanFile(p: string, extra: Partial<ScanFile> = {}): ScanFile {
  return {
    path: p,
    absPath: p,
    size: 0,
    isEnvFile: isEnvFileName(path.posix.basename(p)),
    tracked: true,
    exposed: true,
    ...extra,
  };
}

export function lines(text: string): string[] {
  return text.split(/\r?\n/);
}

export interface TempProject {
  dir: string;
  write: (rel: string, content: string) => void;
  git: (...args: string[]) => string;
  cleanup: () => void;
}

export function tempProject(files: Record<string, string> = {}, options: { git?: boolean } = {}): TempProject {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vibewarden-test-'));
  const write = (rel: string, content: string) => {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.email=test@example.invalid', '-c', 'user.name=test', '-c', 'core.autocrlf=false', ...args], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  for (const [rel, content] of Object.entries(files)) write(rel, content);
  if (options.git) git('init', '-q', '-b', 'main');
  return { dir, write, git, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
