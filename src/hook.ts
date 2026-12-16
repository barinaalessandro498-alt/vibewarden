import { tr } from './core/i18n.ts';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runGit } from './core/git.ts';

const BEGIN = '# >>> vibewarden pre-commit >>>';
const END = '# <<< vibewarden pre-commit <<<';
const SHELL_SHEBANG = /^#!.*\b(?:sh|bash|dash|zsh)\b/;

export class HookError extends Error {}

function hookBlock(version: string): string {
  return [
    BEGIN,
    tr('# Installed by "vibewarden install-hook". To remove it: "vibewarden uninstall-hook".', '# Installato da "vibewarden install-hook". Per toglierlo: "vibewarden uninstall-hook".'),
    'if command -v vibewarden >/dev/null 2>&1; then',
    '  vibewarden scan --staged',
    'elif [ -f node_modules/.bin/vibewarden ]; then',
    '  node_modules/.bin/vibewarden scan --staged',
    'else',
    `  npx --yes github:barinaalessandro498-alt/vibewarden#v${version} scan --staged`,
    'fi',
    'vibewarden_status=$?',
    tr('# 3 = secrets found: block the commit. Other errors (e.g. npx offline) do not block:', '# 3 = segreti trovati: blocca il commit. Altri errori (es. npx offline) non bloccano:'),
    tr('# better a skipped check than a commit that cannot be made.', '# meglio un controllo saltato che un commit impossibile.'),
    'if [ "$vibewarden_status" -eq 3 ]; then exit 1; fi',
    tr(
      'if [ "$vibewarden_status" -ne 0 ]; then echo "vibewarden: check not run (code $vibewarden_status), commit allowed." >&2; fi',
      'if [ "$vibewarden_status" -ne 0 ]; then echo "vibewarden: controllo non eseguito (codice $vibewarden_status), commit consentito." >&2; fi',
    ),
    END,
  ].join('\n');
}

async function hookFile(cwd: string): Promise<{ file: string } | { managedBy: string }> {
  const custom = await runGit(cwd, ['config', '--get', 'core.hooksPath']);
  if (custom && custom.code === 0 && custom.stdout.trim()) return { managedBy: custom.stdout.trim() };
  const dir = await runGit(cwd, ['rev-parse', '--git-path', 'hooks']);
  if (!dir || dir.code !== 0) throw new HookError(tr('This folder is not a git repository.', 'Questa cartella non è un repository git.'));
  return { file: path.join(path.resolve(cwd, dir.stdout.trim()), 'pre-commit') };
}

function manualInstructions(reason: string, version: string): string {
  return [
    tr(`${reason} To be safe I am not changing anything.`, `${reason} Per sicurezza non modifico nulla.`),
    tr('Add this line to your pre-commit hook (with husky: the .husky/pre-commit file):', 'Aggiungi questa riga al tuo hook pre-commit (con husky: il file .husky/pre-commit):'),
    '',
    `  npx --yes github:barinaalessandro498-alt/vibewarden#v${version} scan --staged`,
    '',
  ].join('\n');
}

export async function installHook(cwd: string, version: string): Promise<string> {
  const target = await hookFile(cwd);
  if ('managedBy' in target) {
    return manualInstructions(
      tr(`The repository uses a hook manager (core.hooksPath = ${target.managedBy}).`, `Il repository usa un gestore di hook (core.hooksPath = ${target.managedBy}).`),
      version,
    );
  }
  const { file } = target;
  const block = hookBlock(version);
  mkdirSync(path.dirname(file), { recursive: true });

  if (!existsSync(file)) {
    writeFileSync(file, `#!/bin/sh\n${block}\n`);
    makeExecutable(file);
    return tr(
      `Pre-commit hook installed: ${file}\nEvery commit will be blocked if it contains secrets or .env files.`,
      `Hook pre-commit installato: ${file}\nOgni commit verrà bloccato se contiene segreti o file .env.`,
    );
  }

  const current = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  if (current.includes(BEGIN)) {
    writeFileSync(file, replaceBlock(current, block));
    return tr(`vibewarden pre-commit hook updated: ${file}`, `Hook pre-commit di vibewarden aggiornato: ${file}`);
  }
  const firstLine = current.split('\n', 1)[0] ?? '';
  if (!SHELL_SHEBANG.test(firstLine)) {
    return manualInstructions(
      tr(`There is already a pre-commit hook not written in shell (${file}).`, `Esiste già un hook pre-commit non scritto in shell (${file}).`),
      version,
    );
  }
  copyFileSync(file, `${file}.vibewarden-backup`);
  writeFileSync(file, `${firstLine}\n${block}\n${current.slice(firstLine.length + 1)}`);
  makeExecutable(file);
  return [
    tr(`vibewarden check added at the top of the existing pre-commit hook: ${file}`, `Controllo di vibewarden aggiunto in testa all'hook pre-commit esistente: ${file}`),
    tr(`Backup of the original: ${file}.vibewarden-backup`, `Copia di sicurezza dell'originale: ${file}.vibewarden-backup`),
  ].join('\n');
}

export async function uninstallHook(cwd: string): Promise<string> {
  const target = await hookFile(cwd);
  if ('managedBy' in target) {
    return tr(
      `The repository uses a hook manager (core.hooksPath = ${target.managedBy}): remove the "vibewarden scan --staged" line by hand.`,
      `Il repository usa un gestore di hook (core.hooksPath = ${target.managedBy}): togli a mano la riga "vibewarden scan --staged".`,
    );
  }
  const { file } = target;
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (!current.includes(BEGIN)) return tr('No vibewarden hook to remove.', 'Nessun hook di vibewarden da rimuovere.');
  const remaining = replaceBlock(current, '').replace(/\n{3,}/g, '\n\n');
  const lines = remaining.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0 || (lines.length === 1 && lines[0]?.startsWith('#!'))) {
    rmSync(file);
    return tr(`Pre-commit hook removed: ${file}`, `Hook pre-commit rimosso: ${file}`);
  }
  writeFileSync(file, remaining);
  return tr(`vibewarden check removed; the rest of the hook was left as it was: ${file}`, `Controllo di vibewarden rimosso; il resto dell'hook è stato lasciato com'era: ${file}`);
}

function replaceBlock(text: string, replacement: string): string {
  const start = text.indexOf(BEGIN);
  const endMarker = text.indexOf(END, start);
  if (start === -1 || endMarker === -1) return text;
  let end = endMarker + END.length;
  if (replacement === '' && text[end] === '\n') end++;
  return text.slice(0, start) + replacement + text.slice(end);
}

function makeExecutable(file: string): void {
  try {
    chmodSync(file, 0o755);
  } catch {
    // Su Windows non serve: Git for Windows esegue l'hook comunque.
  }
}
