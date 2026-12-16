import { tr } from '../../core/i18n.ts';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const WELL_KNOWN_PATH = '/.well-known/vibewarden.txt';
const KEY_DIR = '.vibewarden';
const KEY_FILE = 'site-key';
const KEY_FORMAT = /^[0-9a-f]{64}$/;
// Cartelle che i framework più comuni pubblicano così come sono (Next.js, Vite, Astro, SvelteKit...).
const PUBLIC_DIRS = ['public', 'static'];

/**
 * Il segreto resta sul computer dell'utente; sul sito si pubblica solo il suo hash.
 * Chi legge il file pubblico di un sito altrui non può riusarlo: per scansionare serve il segreto.
 */
export function verificationLine(siteKey: string): string {
  return `vibewarden-site-verification=${createHash('sha256').update(siteKey).digest('hex')}`;
}

export interface InitResult {
  keyFile: string;
  created: boolean;
  line: string;
  publishedFiles: string[];
  gitignoreUpdated: boolean;
}

export function initSite(dir: string, force: boolean): InitResult {
  const keyDir = path.join(dir, KEY_DIR);
  const keyFile = path.join(keyDir, KEY_FILE);
  let key = force ? null : loadSiteKey(dir);
  const created = key === null;
  if (key === null) {
    key = randomBytes(32).toString('hex');
    mkdirSync(keyDir, { recursive: true });
    writeFileSync(keyFile, `${key}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      chmodSync(keyFile, 0o600);
    } catch {
      // Su Windows i permessi POSIX non si applicano.
    }
  }

  const line = verificationLine(key);
  const publishedFiles: string[] = [];
  for (const pub of PUBLIC_DIRS) {
    const pubDir = path.join(dir, pub);
    if (!existsSync(pubDir)) continue;
    const target = path.join(pubDir, '.well-known', 'vibewarden.txt');
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, `${line}\n`, 'utf8');
    publishedFiles.push(path.relative(dir, target));
  }

  return { keyFile, created, line, publishedFiles, gitignoreUpdated: ensureIgnored(dir) };
}

export function loadSiteKey(dir: string): string | null {
  const keyFile = path.join(dir, KEY_DIR, KEY_FILE);
  if (!existsSync(keyFile)) return null;
  const key = readFileSync(keyFile, 'utf8').trim();
  return KEY_FORMAT.test(key) ? key : null;
}

/** Aggiunge .vibewarden/ a .gitignore nei progetti git, così il segreto non finisce nel repository. */
function ensureIgnored(dir: string): boolean {
  const gitignore = path.join(dir, '.gitignore');
  if (!existsSync(path.join(dir, '.git')) && !existsSync(gitignore)) return false;
  const current = existsSync(gitignore) ? readFileSync(gitignore, 'utf8') : '';
  if (/^\/?\.vibewarden\/?\s*$/m.test(current)) return false;
  const prefix = current.length === 0 ? '' : current.endsWith('\n') ? '\n' : '\n\n';
  appendFileSync(gitignore, `${prefix}${tr('# local vibewarden key: do not publish it', '# chiave locale di vibewarden: non pubblicarla')}\n.vibewarden/\n`, 'utf8');
  return true;
}
