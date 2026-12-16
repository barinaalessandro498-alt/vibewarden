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
  SEC009: 'secret-in-code',
  SEC011: 'secret-in-code',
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
  SEC011: {
    envVar: 'DATABASE_URL',
    rotate:
      'nel pannello del database cambia la password di quell\'utente (Supabase: Project Settings → Database → Reset database password; Neon, Railway, MongoDB Atlas e Upstash hanno una voce simile) e aggiorna DATABASE_URL dove lo usi',
  },
};

/** SEC009 copre molti servizi: variabile e istruzioni dipendono dal tipo di chiave trovata. */
const SERVICE_PROVIDERS: Record<string, { envVar: string; rotate: string }> = {
  'Google Gemini API key': { envVar: 'GEMINI_API_KEY', rotate: 'su aistudio.google.com, nella sezione API keys: elimina la chiave e creane una nuova (meglio se limitata alla sola API Gemini)' },
  'Groq API key': { envVar: 'GROQ_API_KEY', rotate: 'su console.groq.com, nella sezione API Keys: revoca la chiave e creane una nuova' },
  'OpenRouter API key': { envVar: 'OPENROUTER_API_KEY', rotate: 'su openrouter.ai, nella pagina Keys: disattiva la chiave e creane una nuova, magari con un limite di spesa' },
  'xAI API key': { envVar: 'XAI_API_KEY', rotate: 'su console.x.ai, nella sezione API Keys: elimina la chiave e creane una nuova' },
  'Hugging Face token': { envVar: 'HF_TOKEN', rotate: 'su huggingface.co, Settings → Access Tokens: invalida il token e creane uno con i permessi minimi' },
  'Replicate API token': { envVar: 'REPLICATE_API_TOKEN', rotate: 'su replicate.com, Account settings → API tokens: disattiva il token e creane uno nuovo' },
  'Slack token': { envVar: 'SLACK_BOT_TOKEN', rotate: 'su api.slack.com/apps, nell\'app → OAuth & Permissions: revoca il token e reinstalla l\'app per averne uno nuovo' },
  'Slack webhook': { envVar: 'SLACK_WEBHOOK_URL', rotate: 'su api.slack.com/apps, nell\'app → Incoming Webhooks: elimina il webhook e creane uno nuovo' },
  'Discord bot token': { envVar: 'DISCORD_TOKEN', rotate: 'nel Developer Portal di Discord, nella tua applicazione → Bot: usa "Reset Token"' },
  'Discord webhook': { envVar: 'DISCORD_WEBHOOK_URL', rotate: 'nelle impostazioni del canale Discord → Integrazioni → Webhook: elimina il webhook e creane uno nuovo' },
  'Telegram bot token': { envVar: 'TELEGRAM_BOT_TOKEN', rotate: 'su Telegram scrivi a @BotFather il comando /revoke e scegli il bot: ti darà un token nuovo' },
  'SendGrid API key': { envVar: 'SENDGRID_API_KEY', rotate: 'su app.sendgrid.com, Settings → API Keys: elimina la chiave e creane una con i permessi minimi' },
  'Resend API key': { envVar: 'RESEND_API_KEY', rotate: 'su resend.com, nella sezione API Keys: elimina la chiave e creane una nuova' },
  'Mailgun API key': { envVar: 'MAILGUN_API_KEY', rotate: 'su app.mailgun.com, nella sezione API Security: rigenera la chiave' },
  'Twilio API key': { envVar: 'TWILIO_API_KEY e TWILIO_API_SECRET', rotate: 'nella Console Twilio, Account → API keys & tokens: elimina la chiave e creane una nuova' },
  'Stripe webhook secret': { envVar: 'STRIPE_WEBHOOK_SECRET', rotate: 'nella Dashboard Stripe, Developers → Webhooks: apri l\'endpoint e usa "Roll secret"' },
  'Clerk secret key': { envVar: 'CLERK_SECRET_KEY', rotate: 'nella dashboard Clerk, Configure → API Keys: crea una nuova chiave segreta ed elimina la vecchia' },
  'Supabase access token': { envVar: 'SUPABASE_ACCESS_TOKEN', rotate: 'su supabase.com, Account → Access Tokens: revoca il token' },
  'npm token': { envVar: 'NPM_TOKEN', rotate: 'su npmjs.com, Access Tokens: elimina il token e creane uno granulare con i permessi minimi' },
  'Shopify access token': { envVar: 'SHOPIFY_ACCESS_TOKEN', rotate: 'nell\'admin di Shopify, nell\'app personalizzata: disinstallala e reinstallala per avere un token nuovo' },
  'Mapbox secret token': { envVar: 'MAPBOX_SECRET_TOKEN', rotate: 'su account.mapbox.com, nella sezione Access tokens: elimina il token segreto e creane uno nuovo' },
  'DigitalOcean token': { envVar: 'DIGITALOCEAN_TOKEN', rotate: 'su cloud.digitalocean.com, API → Tokens: elimina il token e creane uno con i permessi minimi' },
  'Linear API key': { envVar: 'LINEAR_API_KEY', rotate: 'su linear.app, Settings → API: revoca la chiave e creane una nuova' },
  'Notion token': { envVar: 'NOTION_TOKEN', rotate: 'su notion.so/my-integrations, nella tua integrazione: rigenera il secret' },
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
  const provider = (f.ruleId === 'SEC009' ? SERVICE_PROVIDERS[f.secret?.type ?? ''] : undefined) ?? PROVIDERS[f.ruleId];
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
