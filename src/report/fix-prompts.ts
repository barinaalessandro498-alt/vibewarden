import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SEVERITY_IT, type Finding } from '../core/types.ts';
import { isEnvFileName } from '../rules/env.ts';
import type { ScanResult } from '../scan.ts';

// Da src/report/ e da dist/report/ la cartella templates/ è due livelli sopra.
const TEMPLATE_DIR = new URL('../../templates/fix/', import.meta.url);

/** Regole che condividono lo stesso template; le altre usano templates/fix/<RULE_ID>.md. */
const SHARED_TEMPLATE: Record<string, string> = {
  SEC001: 'secret-in-code',
  SEC002: 'secret-in-code',
  SEC003: 'secret-in-code',
  SEC004: 'secret-in-code',
  SEC005: 'secret-in-code',
  SEC006: 'secret-in-code',
  SEC007: 'secret-in-code',
  SEC008: 'secret-in-code',
  COR001: 'cors-credentials',
  COR002: 'cors-credentials',
  API001: 'api-no-auth',
  API002: 'api-no-auth',
  WEB010: 'web-headers',
  WEB011: 'web-headers',
  WEB012: 'web-headers',
  WEB013: 'web-headers',
  WEB014: 'web-headers',
  WEB030: 'web-tls',
  WEB031: 'web-tls',
};

const PROVIDERS: Record<string, { envVar: string; rotate: string }> = {
  SEC001: {
    envVar: 'ANTHROPIC_API_KEY',
    rotate: 'su console.anthropic.com, nella sezione API Keys: disattiva la chiave vecchia e creane una nuova',
  },
  SEC002: {
    envVar: 'OPENAI_API_KEY',
    rotate: 'su platform.openai.com, nella sezione API keys: revoca la chiave e creane una nuova',
  },
  SEC003: {
    envVar: 'STRIPE_SECRET_KEY',
    rotate: 'nella Dashboard Stripe, Developers → API keys: usa "Roll key" sulla chiave segreta',
  },
  SEC004: {
    envVar: 'STRIPE_SECRET_KEY',
    rotate: 'nella Dashboard Stripe in modalità test, Developers → API keys: usa "Roll key"',
  },
  SEC005: {
    envVar: 'SUPABASE_SERVICE_ROLE_KEY',
    rotate: 'nella dashboard Supabase, Project Settings → API Keys: rigenera la chiave segreta / service_role',
  },
  SEC006: {
    envVar: 'AWS_ACCESS_KEY_ID e AWS_SECRET_ACCESS_KEY',
    rotate:
      'nella console AWS, IAM → Users → Security credentials: disattiva ed elimina la access key e creane una nuova (meglio ancora, usa ruoli IAM invece di chiavi statiche)',
  },
  SEC007: {
    envVar: 'GITHUB_TOKEN',
    rotate: 'su github.com, Settings → Developer settings → Personal access tokens: revoca il token e creane uno con i permessi minimi',
  },
  SEC008: {
    envVar: 'PRIVATE_KEY (oppure un file fuori dal repository)',
    rotate: 'genera una nuova coppia di chiavi e sostituisci la chiave pubblica ovunque fosse registrata',
  },
};

const ECOSYSTEM_NAME: Record<string, string> = { npm: 'npm', PyPI: 'Python/PyPI' };

const cache = new Map<string, string>();

function loadTemplate(name: string): string {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  let text: string;
  try {
    text = readFileSync(new URL(`${name}.md`, TEMPLATE_DIR), 'utf8');
  } catch {
    text = name === '_default' ? '' : loadTemplate('_default');
  }
  cache.set(name, text);
  return text;
}

export function templateNameFor(ruleId: string, file = ''): string {
  const shared = SHARED_TEMPLATE[ruleId];
  // Un segreto dentro un .env non va "spostato in una variabile d'ambiente": il file va tolto da git.
  if (shared === 'secret-in-code' && isEnvFileName(path.posix.basename(file))) return 'secret-in-env-file';
  return shared ?? ruleId;
}

const DEP_STEPS: Record<string, { update: string; indirect: string }> = {
  npm: {
    update: 'con il gestore di pacchetti del progetto (npm, pnpm o yarn), aggiornando anche il lockfile',
    indirect:
      'Se è una dipendenza indiretta, trova quale pacchetto la richiede (`npm ls <nome>` o l\'equivalente) e aggiorna quello; se non si può, usa `overrides` (npm), `pnpm.overrides` o `resolutions` (yarn).',
  },
  PyPI: {
    update: 'nel file delle dipendenze e nell\'ambiente virtuale (pip)',
    indirect:
      'Se è una dipendenza indiretta, trova quale pacchetto la richiede (`pip show <nome>` o `pipdeptree`) e aggiorna quello.',
  },
};

/** Sostituisce {{nome}}; i segnaposto senza valore diventano stringa vuota. */
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '').trim();
}

function location(f: Finding): string {
  return `${f.file}${f.line ? `:${f.line}` : ''}`;
}

function varsFor(f: Finding): Record<string, string> {
  const d = f.details ?? {};
  const provider = PROVIDERS[f.ruleId];
  const fixed = d.fixed;
  const depSteps = DEP_STEPS[d.ecosystem ?? 'npm'] ?? DEP_STEPS.npm;
  return {
    ...d,
    title: f.title,
    ruleId: f.ruleId,
    severity: SEVERITY_IT[f.severity],
    file: f.file,
    line: f.line ? String(f.line) : '',
    location: location(f),
    commit: f.commit ?? '',
    secretType: f.secret?.type ?? 'segreto',
    masked: f.secret?.masked ?? 'non disponibile',
    secretDesc: f.secret ? `${f.secret.type}, anteprima ${f.secret.masked}` : 'il nome della variabile indica un dato sensibile',
    envVar: provider?.envVar ?? 'un nome descrittivo',
    rotateWhere: provider?.rotate ?? 'dal pannello del servizio che l\'ha emessa',
    ecosystemName: ECOSYSTEM_NAME[d.ecosystem ?? ''] ?? d.ecosystem ?? '',
    fixedSentence: fixed
      ? ` La prima versione che le corregge tutte è ${fixed}.`
      : ' OSV non indica una versione che le corregga tutte: controlla gli advisory.',
    fixedTarget: fixed ? `almeno alla versione ${fixed}` : 'all\'ultima versione disponibile',
    routeDesc: d.method && d.route ? `${d.method} ${d.route}` : 'indicata',
    updateHow: depSteps?.update ?? '',
    indirectStep: (depSteps?.indirect ?? '').replace('<nome>', d.package ?? ''),
  };
}

function longestBacktickRun(text: string): number {
  let longest = 0;
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  return longest;
}

function fence(text: string, info = ''): string {
  const ticks = '`'.repeat(Math.max(3, longestBacktickRun(text) + 1));
  return `${ticks}${info}\n${text}\n${ticks}`;
}

export function renderPrompt(f: Finding): string {
  const vars = varsFor(f);
  return [
    fill(loadTemplate('_header'), { ...vars, evidenceBlock: fence(f.evidence) }),
    fill(loadTemplate(templateNameFor(f.ruleId, f.file)), vars),
    fill(loadTemplate('_footer'), vars),
  ].join('\n\n');
}

export function renderFixPrompts(result: ScanResult, version: string): string {
  const date = new Date().toLocaleDateString('it-IT');
  const out: string[] = [
    `# Prompt di correzione: ${result.projectName}`,
    '',
    `Generati da VibeWarden ${version} il ${date} · punteggio ${result.score}/100 · ${result.findings.length} problemi.`,
    '',
    'Come usarli:',
    '',
    '1. Apri il progetto in Claude Code o Cursor.',
    '2. Copia un prompt alla volta (il contenuto del riquadro) e incollalo nella chat.',
    '3. Controlla le modifiche proposte prima di accettarle, poi esegui di nuovo `npx github:barinaalessandro498-alt/vibewarden scan`.',
    '',
    '> Nessun prompt contiene i tuoi segreti: compaiono solo anteprime mascherate.',
    '',
  ];
  if (result.findings.length === 0) {
    out.push('Nessun problema trovato: non c\'è nulla da correggere.', '');
  }
  result.findings.forEach((f, i) => {
    const where = location(f).replace(/`/g, '');
    out.push(
      `## ${i + 1}. [${SEVERITY_IT[f.severity].toUpperCase()}] ${f.title}${f.needsReview ? ' (da verificare)' : ''}`,
      '',
      `\`${f.ruleId}\` · \`${where}\``,
      '',
      fence(renderPrompt(f), 'text'),
      '',
    );
  });
  return out.join('\n');
}

export function writeFixPrompts(file: string, text: string): void {
  writeFileSync(file, text, 'utf8');
}
