#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { maskSecret } from './core/mask.ts';
import { SEVERITY_RANK, type Finding, type Severity } from './core/types.ts';
import { HOMEPAGE } from './core/util.ts';
import { HookError, installHook, uninstallHook } from './hook.ts';
import { LEMON_SQUEEZY } from './pro/config.ts';
import { renderHtmlReport, writeHtmlReport } from './pro/html-report.ts';
import {
  activateLicense,
  deactivateLicense,
  getLicenseState,
  LicenseError,
  readStored,
  type LicenseState,
} from './pro/license.ts';
import { postPrComment, renderPrComment } from './pro/pr-comment.ts';
import { buildSarif, writeSarif } from './pro/sarif.ts';
import { runUrlScan, SiteVerificationError } from './pro/scan-url/index.ts';
import { initSite, loadSiteKey, WELL_KNOWN_PATH } from './pro/scan-url/site-key.ts';
import { renderFixPrompts, writeFixPrompts } from './report/fix-prompts.ts';
import { buildJsonReport, writeJsonReport } from './report/json.ts';
import { renderTerminal } from './report/terminal.ts';
import { runScan } from './scan.ts';
import { runStagedScan } from './staged.ts';

class UsageError extends Error {}

const EXIT_BLOCK_COMMIT = 3;

const VERSION = readVersion();

const HELP = `vibewarden: trova i problemi di sicurezza nelle app create con l'AI.
Tutto gira in locale: il tuo codice non lascia mai il tuo computer.

Uso:
  npx vibewarden scan [cartella] [opzioni]

Opzioni di scan:
  --fail-on <gravità>   critica | alta | media | bassa | nessuna (default: alta).
                        Esce con codice 1 se trova problemi di questa gravità o superiore.
  --no-history          Non analizzare gli ultimi 20 commit.
  --offline             Nessuna chiamata di rete (salta il controllo delle dipendenze su OSV.dev).
  --report <file>       Dove salvare il report JSON (default: <cartella>/vibewarden-report.json).
  --no-report           Non salvare il report JSON.
  --prompts <file>      Dove salvare i prompt di correzione (default: <cartella>/fix-prompts.md).
  --no-prompts          Non generare fix-prompts.md.
  --json                Stampa il report JSON invece di quello leggibile.
  --no-color            Disattiva i colori.
  --staged              Controlla solo i file in stage (segreti e .env), senza rete né file
                        scritti. È quello che usa l'hook pre-commit.

Funzioni Pro (richiedono una licenza):
  --html                Report HTML (<cartella>/vibewarden-report.html).
  --html-file <file>    Report HTML in un percorso a scelta.
  --sarif               File SARIF per GitHub Code Scanning (<cartella>/vibewarden.sarif).
  --sarif-file <file>   File SARIF in un percorso a scelta.
  --pr-comment          Dentro GitHub Actions: commento riassuntivo sulla pull request.
  Le regole avanzate Supabase/Firebase si attivano da sole con la licenza.

Controllo passivo del tuo sito (Pro):
  npx vibewarden init [cartella]     Crea la chiave del sito e il file di verifica da pubblicare
                                     in https://<tuo-sito>${WELL_KNOWN_PATH}
  npx vibewarden scan-url <url>      Solo richieste GET, al massimo 50 e una al secondo, e solo
                                     se il sito espone il file di verifica di questo computer.
    --key-dir <cartella>             Cartella in cui hai eseguito init (default: quella corrente).
    --html                           Anche il report HTML.
    --fail-on, --json, --no-report, --no-color   Come per scan.

Licenza:
  npx vibewarden activate <chiave>   Attiva Pro su questo computer.
  npx vibewarden license             Mostra lo stato della licenza.
  npx vibewarden deactivate          Libera l'attivazione (per usarla su un altro computer).
  In CI: imposta la variabile VIBEWARDEN_LICENSE (come secret).

Hook pre-commit:
  npx vibewarden install-hook [cartella]     Blocca i commit che contengono segreti o file .env.
  npx vibewarden uninstall-hook [cartella]   Toglie l'hook (il resto di un hook esistente resta).

Altro:
  --version             Mostra la versione.
  help                  Mostra questo aiuto.

Codici di uscita: 0 = ok, 1 = problemi sopra la soglia, 2 = errore,
3 = commit da bloccare (solo con --staged).
`;

const FAIL_ON: Record<string, Severity | 'none'> = {
  critica: 'critical',
  critical: 'critical',
  alta: 'high',
  high: 'high',
  media: 'medium',
  medium: 'medium',
  bassa: 'low',
  low: 'low',
  nessuna: 'none',
  none: 'none',
};

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === '--version' || command === '-v') {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (command === 'scan') return scanCommand(rest);
  if (command === 'install-hook' || command === 'uninstall-hook') return hookCommand(command, rest);
  if (command === 'activate' || command === 'deactivate' || command === 'license') return licenseCommand(command, rest);
  if (command === 'init') return initCommand(rest);
  if (command === 'scan-url') return scanUrlCommand(rest);
  throw new UsageError(`Comando sconosciuto: ${command}`);
}

async function initCommand(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: { force: { type: 'boolean', default: false } },
  });
  const dir = path.resolve(positionals[0] ?? '.');
  if (!isDirectory(dir)) throw new UsageError(`La cartella "${dir}" non esiste.`);
  const r = initSite(dir, values.force);
  const lines = [
    r.created
      ? `Chiave del sito creata in ${displayPath(r.keyFile)}.`
      : `Chiave del sito già presente in ${displayPath(r.keyFile)} (usa --force per crearne una nuova).`,
    'La chiave resta sul tuo computer: non pubblicarla e non committarla.',
    '',
    `Pubblica questo testo all'indirizzo https://<tuo-sito>${WELL_KNOWN_PATH}:`,
    '',
    `  ${r.line}`,
    '',
  ];
  for (const f of r.publishedFiles) lines.push(`File già creato per te: ${f} (fai il deploy del sito).`);
  if (r.gitignoreUpdated) lines.push('Aggiunto .vibewarden/ a .gitignore.');
  lines.push('Poi esegui: npx vibewarden scan-url https://<tuo-sito>');
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

async function scanUrlCommand(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      'key-dir': { type: 'string' },
      'fail-on': { type: 'string', default: 'alta' },
      json: { type: 'boolean', default: false },
      html: { type: 'boolean', default: false },
      'no-report': { type: 'boolean', default: false },
      'no-color': { type: 'boolean', default: false },
    },
  });
  const url = positionals[0];
  if (!url || positionals.length > 1) throw new UsageError('Uso: vibewarden scan-url <url>');
  const failOn = FAIL_ON[values['fail-on'].toLowerCase()];
  if (!failOn) throw new UsageError(`Valore non valido per --fail-on: ${values['fail-on']}`);

  const license = await getLicenseState({ offline: false });
  if (!license.pro) {
    process.stderr.write(`scan-url è una funzione Pro (${license.reason}).\nAcquista una licenza: ${LEMON_SQUEEZY.buyUrl}\n`);
    return 2;
  }
  const keyDir = path.resolve(values['key-dir'] ?? '.');
  const siteKey = loadSiteKey(keyDir);
  if (!siteKey) {
    throw new UsageError(
      `Nessuna chiave del sito in ${path.join(keyDir, '.vibewarden')}: esegui prima "vibewarden init" nella cartella del progetto e pubblica il file indicato.`,
    );
  }

  let result;
  try {
    result = await runUrlScan({
      url,
      siteKey,
      userAgent: `VibeWardenBot/${VERSION} (+${HOMEPAGE}/bot)`,
      onProgress: (message) => process.stderr.write(`${message}\n`),
    });
  } catch (err) {
    if (err instanceof SiteVerificationError) throw new UsageError(err.message);
    throw err;
  }

  const cwd = process.cwd();
  const report = buildJsonReport(result, VERSION);
  const extraOutputs: string[] = [];
  if (!values['no-report']) {
    writeJsonReport(path.join(cwd, 'vibewarden-url-report.json'), report);
    writeFixPrompts(path.join(cwd, 'fix-prompts-url.md'), renderFixPrompts(result, VERSION));
    extraOutputs.push('Report JSON: vibewarden-url-report.json');
    if (values.html) {
      writeHtmlReport(path.join(cwd, 'vibewarden-url-report.html'), renderHtmlReport(result, VERSION));
      extraOutputs.push('Report HTML: vibewarden-url-report.html');
    }
  }
  const color = !values['no-color'] && process.stdout.isTTY && !('NO_COLOR' in process.env);
  if (values.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(
      renderTerminal(result, {
        color,
        version: VERSION,
        promptsPath: values['no-report'] ? undefined : 'fix-prompts-url.md',
        extraOutputs,
      }),
    );
  }
  if (failOn === 'none') return 0;
  return exceeds(result.findings, failOn) ? 1 : 0;
}

async function scanCommand(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      offline: { type: 'boolean', default: false },
      'no-history': { type: 'boolean', default: false },
      'fail-on': { type: 'string', default: 'alta' },
      report: { type: 'string' },
      'no-report': { type: 'boolean', default: false },
      prompts: { type: 'string' },
      'no-prompts': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      'no-color': { type: 'boolean', default: false },
      staged: { type: 'boolean', default: false },
      html: { type: 'boolean', default: false },
      'html-file': { type: 'string' },
      sarif: { type: 'boolean', default: false },
      'sarif-file': { type: 'string' },
      'pr-comment': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (positionals.length > 1) throw new UsageError('Indica una sola cartella da analizzare.');
  const failOn = FAIL_ON[values['fail-on'].toLowerCase()];
  if (!failOn) throw new UsageError(`Valore non valido per --fail-on: ${values['fail-on']}`);
  const root = path.resolve(positionals[0] ?? '.');
  if (!isDirectory(root)) throw new UsageError(`La cartella "${root}" non esiste.`);
  const color = !values['no-color'] && process.stdout.isTTY && !('NO_COLOR' in process.env);

  if (values.staged) {
    const result = await runStagedScan(root);
    process.stdout.write(renderTerminal(result, { color, version: VERSION, staged: true }));
    const blocked = failOn !== 'none' && exceeds(result.findings, failOn);
    if (blocked) {
      process.stderr.write(
        'Commit bloccato da vibewarden: togli i segreti dai file qui sopra (o il file .env dallo stage con\n' +
          '"git restore --staged <file>"). Se sei sicuro che sia un falso allarme: git commit --no-verify\n',
      );
    }
    // Codice dedicato: l'hook deve distinguere "segreti trovati" da un npx fallito (che esce con 1).
    return blocked ? EXIT_BLOCK_COMMIT : 0;
  }

  const wantsHtml = values.html || values['html-file'] !== undefined;
  const wantsSarif = values.sarif || values['sarif-file'] !== undefined;
  const license = await getLicenseState({ offline: values.offline });
  if (!license.pro && (wantsHtml || wantsSarif || values['pr-comment'])) {
    process.stderr.write(
      `Report HTML, SARIF e commento sulla PR sono funzioni Pro: non generati (${license.reason}).\n` +
        `Acquista una licenza: ${LEMON_SQUEEZY.buyUrl}\n`,
    );
  }

  const result = await runScan({
    root,
    history: !values['no-history'],
    offline: values.offline,
    userAgent: `vibewarden/${VERSION} (+${HOMEPAGE})`,
    pro: license.pro,
  });
  const report = buildJsonReport(result, VERSION);

  let reportPath: string | undefined;
  if (!values['no-report']) {
    reportPath = values.report ? path.resolve(values.report) : path.join(root, 'vibewarden-report.json');
    writeJsonReport(reportPath, report);
  }
  let promptsPath: string | undefined;
  if (!values['no-prompts']) {
    promptsPath = values.prompts ? path.resolve(values.prompts) : path.join(root, 'fix-prompts.md');
    writeFixPrompts(promptsPath, renderFixPrompts(result, VERSION));
  }

  const extraOutputs: string[] = [];
  if (license.pro && wantsHtml) {
    const file = values['html-file'] ? path.resolve(values['html-file']) : path.join(root, 'vibewarden-report.html');
    writeHtmlReport(file, renderHtmlReport(result, VERSION));
    extraOutputs.push(`Report HTML: ${displayPath(file)}`);
  }
  if (license.pro && wantsSarif) {
    const file = values['sarif-file'] ? path.resolve(values['sarif-file']) : path.join(root, 'vibewarden.sarif');
    writeSarif(file, buildSarif(result, VERSION));
    extraOutputs.push(`SARIF: ${displayPath(file)}`);
  }
  if (license.pro && values['pr-comment']) {
    try {
      extraOutputs.push(await postPrComment(renderPrComment(result, VERSION)));
    } catch (err) {
      process.stderr.write(`Commento sulla PR non pubblicato: ${err instanceof Error ? err.message : String(err)}\n`);
    }
  }

  if (values.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(
      renderTerminal(result, {
        color,
        version: VERSION,
        reportPath: reportPath ? displayPath(reportPath) : undefined,
        promptsPath: promptsPath ? displayPath(promptsPath) : undefined,
        extraOutputs,
        proHint: license.pro
          ? undefined
          : `Con VibeWarden Pro: report HTML, SARIF per GitHub, commento sulle PR e 7 controlli avanzati Supabase/Firebase. ${LEMON_SQUEEZY.buyUrl}`,
      }),
    );
  }

  if (failOn === 'none') return 0;
  return exceeds(result.findings, failOn) ? 1 : 0;
}

function exceeds(findings: Finding[], threshold: Severity): boolean {
  return findings.some((f) => SEVERITY_RANK[f.severity] <= SEVERITY_RANK[threshold]);
}

async function hookCommand(command: 'install-hook' | 'uninstall-hook', args: string[]): Promise<number> {
  const { positionals } = parseArgs({ args, allowPositionals: true, strict: true, options: {} });
  const cwd = path.resolve(positionals[0] ?? '.');
  if (!isDirectory(cwd)) throw new UsageError(`La cartella "${cwd}" non esiste.`);
  try {
    const message = command === 'install-hook' ? await installHook(cwd, VERSION) : await uninstallHook(cwd);
    process.stdout.write(`${message}\n`);
    return 0;
  } catch (err) {
    if (err instanceof HookError) throw new UsageError(err.message);
    throw err;
  }
}

async function licenseCommand(command: 'activate' | 'deactivate' | 'license', args: string[]): Promise<number> {
  const { positionals } = parseArgs({ args, allowPositionals: true, strict: true, options: {} });
  try {
    if (command === 'activate') {
      const key = positionals[0];
      if (!key || positionals.length > 1) throw new UsageError('Uso: vibewarden activate <chiave>');
      const stored = await activateLicense(key);
      process.stdout.write(`${stored.productName} attivato su questo computer (chiave ${maskSecret(stored.key)}).\n`);
      return 0;
    }
    if (command === 'deactivate') {
      process.stdout.write(`${await deactivateLicense()}\n`);
      return 0;
    }
    process.stdout.write(`${describeLicense(await getLicenseState({ offline: false }))}\n`);
    return 0;
  } catch (err) {
    if (err instanceof LicenseError) throw new UsageError(err.message);
    throw err;
  }
}

function describeLicense(state: LicenseState): string {
  if (!state.pro) return `Pro non attivo: ${state.reason}.\nAcquista una licenza: ${LEMON_SQUEEZY.buyUrl}`;
  const stored = readStored();
  const parts = [`${state.productName} attivo`];
  if (stored && state.source !== 'env') parts.push(`chiave ${maskSecret(stored.key)}`, `verificata il ${stored.validatedAt.slice(0, 10)}`);
  if (state.source === 'env') parts.push('chiave da VIBEWARDEN_LICENSE');
  parts.push(state.expiresAt ? `scade il ${state.expiresAt.slice(0, 10)}` : 'senza scadenza');
  return `${parts.join(' · ')}.`;
}

/** Percorso relativo se sta sotto la cartella corrente, altrimenti assoluto. */
function displayPath(p: string): string {
  const rel = path.relative(process.cwd(), p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : p;
}

function isDirectory(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readVersion(): string {
  // Funziona sia da src/ (sviluppo) sia da dist/ (pacchetto pubblicato): package.json è un livello sopra.
  const pkg: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return pkg !== null && typeof pkg === 'object' && 'version' in pkg && typeof pkg.version === 'string'
    ? pkg.version
    : '0.0.0';
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Errore: ${message}\n`);
    if (err instanceof UsageError || (err instanceof TypeError && 'code' in err)) {
      process.stderr.write('Usa "vibewarden help" per vedere le opzioni.\n');
    }
    process.exitCode = 2;
  },
);
