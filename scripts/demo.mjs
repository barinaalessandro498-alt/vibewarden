#!/usr/bin/env node
// Genera "BookIt", un'app DEMO volutamente vulnerabile per provare vibewarden.
//
// I segreti sono FINTI e diversi a ogni esecuzione: vengono composti a runtime, quindi nel
// repository non esiste nessuna stringa che sembri una chiave vera (GitHub push protection e gli
// scanner dei provider non li segnalano, e nessuno può scambiarli per chiavi reali).
//
// Uso: node scripts/demo.mjs [cartella]   (default: demo/vulnerable-app, esclusa da git)
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Regole che la demo deve far scattare (scansione offline). Dalla 0.3.0 sono tutte gratuite. */
export const EXPECTED_FREE = [
  'SEC001', 'SEC002', 'SEC003', 'SEC004', 'SEC005', 'SEC006', 'SEC007', 'SEC008', 'SEC009', 'SEC010', 'SEC011', 'SEC015', 'SEC020',
  'ENV001', 'ENV002', 'DBG001', 'DBG002', 'DBG003', 'COR002', 'COR003', 'DEP002',
  'SUP001', 'SUP002', 'SUP003', 'FIR001', 'API001', 'API002',
];
/** I 7 controlli avanzati Supabase/Firebase: erano di Pro fino alla 0.2.0, ora sono per tutti. */
export const EXPECTED_ADVANCED = ['SUP101', 'SUP102', 'SUP103', 'SUP104', 'FIR101', 'FIR102', 'FIR103'];
/** Pro non aggiunge controlli: solo il marchio nel report. */
export const EXPECTED_PRO = [];
/** File scritti apposta in modo corretto: non devono produrre nessun finding (falsi positivi). */
export const SAFE_FILES = [
  '.env.example',
  'src/lib/supabase-browser.ts',
  'docs/esempi-di-configurazione.md',
  'app/api/me/route.ts',
  'app/api/webhooks/stripe/route.ts',
  'supabase/config.toml',
];

const MARKER = '.vibewarden-demo';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const rand = (n, alphabet = ALNUM) => [...randomBytes(n)].map((b) => alphabet[b % alphabet.length]).join('');
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const jwt = (role) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ iss: 'supabase', role })}.${rand(43)}`;
const PEM = (kind) => `-----${kind} ${['RSA', 'PRIVATE', 'KEY'].join(' ')}-----`;

function fakeSecrets() {
  return {
    anthropic: ['sk', 'ant', 'api03', rand(93)].join('-'),
    openai: ['sk', 'proj', rand(60)].join('-'),
    openaiPublic: ['sk', 'proj', rand(60)].join('-'),
    stripeLive: ['sk', 'live', rand(24)].join('_'),
    stripeTest: ['sk', 'test', rand(24)].join('_'),
    serviceRole: jwt('service_role'),
    anon: jwt('anon'),
    awsId: `AK${'IA'}${rand(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`,
    awsSecret: rand(40, `${ALNUM}/+`),
    github: [`gh${'p'}`, rand(36)].join('_'),
    githubOld: [`gh${'p'}`, rand(36)].join('_'),
    pemBody: Array.from({ length: 4 }, () => rand(64, `${ALNUM}+/`)).join('\n'),
    resend: ['r' + 'e', rand(8), rand(24)].join('_'),
    dbPassword: rand(22),
    jwtSecret: rand(48),
  };
}

function files(s) {
  return {
    'README.md': [
      '# BookIt (DEMO VULNERABILE)',
      '',
      'Questa app è stata creata apposta con errori di sicurezza per provare VibeWarden.',
      'Tutti i segreti sono FINTI e generati a caso: non funzionano da nessuna parte.',
      'Non pubblicarla e non usarla come esempio di codice.',
      '',
      'Prova: `npx github:barinaalessandro498-alt/vibewarden scan .`',
      '',
    ].join('\n'),
    '.gitignore': 'node_modules/\n.next/\n.env.local\n',
    'package.json': JSON.stringify(
      {
        name: 'bookit-demo',
        private: true,
        dependencies: { next: '14.0.0', '@supabase/supabase-js': '2.39.0', lodash: '4.17.15', express: '4.18.2', cors: '2.8.5' },
        devDependencies: { minimist: '1.2.5' },
      },
      null,
      2,
    ),
    'package-lock.json': JSON.stringify(
      {
        name: 'bookit-demo',
        lockfileVersion: 3,
        packages: {
          '': { name: 'bookit-demo' },
          'node_modules/next': { version: '14.0.0' },
          'node_modules/@supabase/supabase-js': { version: '2.39.0' },
          'node_modules/lodash': { version: '4.17.15' },
          'node_modules/express': { version: '4.18.2' },
          'node_modules/cors': { version: '2.8.5' },
          'node_modules/minimist': { version: '1.2.5', dev: true },
        },
      },
      null,
      2,
    ),

    // SEC003 + ENV001: .env salvato nel repository con la chiave Stripe live.
    '.env': `STRIPE_SECRET_KEY=${s.stripeLive}\n`,
    // .env.local è ignorato da git: la chiave Anthropic qui è al posto giusto (nessun finding).
    // SEC010: la chiave OpenAI ha però un prefisso pubblico e finisce nel browser.
    '.env.local': [
      `ANTHROPIC_API_KEY=${s.anthropic}`,
      // vibewarden-ignore SEC010 (errore voluto della demo)
      `NEXT_PUBLIC_OPENAI_API_KEY=${s.openaiPublic}`,
      'NEXT_PUBLIC_SUPABASE_URL=https://bookit-demo.supabase.co',
      `NEXT_PUBLIC_SUPABASE_ANON_KEY=${s.anon}`,
      '',
    ].join('\n'),
    // Sicuro: modello con segnaposto.
    '.env.example': 'ANTHROPIC_API_KEY=your-key-here\nSTRIPE_SECRET_KEY=sk_live_' + 'x'.repeat(24) + '\n',

    // SEC001: chiave Anthropic scritta nel codice.
    'src/lib/ai.ts': `import Anthropic from '@anthropic-ai/sdk';\n\nexport const claude = new Anthropic({ apiKey: "${s.anthropic}" });\n`,
    // SEC002: chiave OpenAI in uno script.
    'scripts/seed.js': `const OpenAI = require('openai');\nconst openai = new OpenAI({ apiKey: '${s.openai}' });\n`,
    // SEC004: chiave Stripe di test.
    'tests/payments.test.js': `const stripe = require('stripe')('${s.stripeTest}');\n`,
    // SEC005: chiave service_role nel codice.
    'src/lib/supabase-admin.ts': `import { createClient } from '@supabase/supabase-js';\n\nexport const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, "${s.serviceRole}");\n`,
    // Sicuro: la anon key è pubblica per design.
    'src/lib/supabase-browser.ts': `import { createClient } from '@supabase/supabase-js';\n\nexport const supabase = createClient('https://bookit-demo.supabase.co', "${s.anon}");\n`,
    // SEC006 (critica): access key ID e secret insieme.
    'config/aws.js': `module.exports = {\n  region: 'eu-south-1',\n  accessKeyId: '${s.awsId}',\n  aws_secret_access_key: '${s.awsSecret}',\n};\n`,
    // SEC007: token GitHub in uno script di rilascio.
    '.github/scripts/release.js': `const token = '${s.github}';\n`,
    // SEC009: chiave di un servizio esterno (Resend, per le email di conferma).
    'src/lib/email.ts': `import { Resend } from 'resend';\n\nexport const resend = new Resend('${s.resend}');\n`,
    // SEC011: password del database nell'indirizzo di connessione.
    'worker/db.py': `import psycopg\n\nconn = psycopg.connect("postgresql://bookit:${s.dbPassword}@db.bookit-prod.net:5432/bookit")\n`,
    // SEC015 (da verificare): chiave per firmare i token, senza formato riconoscibile.
    'src/lib/auth.ts': `export const JWT_SECRET = "${s.jwtSecret}";\n`,
    // SEC008: chiave privata.
    'keys/deploy.pem': `${PEM('BEGIN')}\n${s.pemBody}\n${PEM('END')}\n`,
    // Sicuro: documentazione con valori di esempio.
    'docs/esempi-di-configurazione.md': [
      '# Esempi',
      '',
      '```',
      'STRIPE_SECRET_KEY=sk_live_' + 'x'.repeat(24) + '',
      `AWS_ACCESS_KEY_ID=${'AKIA'}${'IOSFODNN7'}${'EXAMPLE'}`,
      'ANTHROPIC_API_KEY=<la-tua-chiave>',
      '```',
      '',
    ].join('\n'),

    // COR002, COR003, API001 (route Express senza controllo).
    'server/index.js': [
      "const express = require('express');",
      "const cors = require('cors');",
      'const app = express();',
      // vibewarden-ignore COR002 (errori voluti della demo, anche nelle righe sotto)
      'app.use(cors({ origin: true, credentials: true }));',
      // vibewarden-ignore COR003
      "app.use('/public', cors());",
      '',
      "app.get('/api/admin/stats', requireAuth, (req, res) => res.json(stats()));",
      "app.get('/health', (req, res) => res.send('ok'));",
      // vibewarden-ignore API001
      "app.post('/api/bookings', (req, res) => {",
      '  db.bookings.insert(req.body);',
      '  res.sendStatus(201);',
      '});',
      '',
    ].join('\n'),
    // API001 (POST) e API002 (GET) senza controllo di login.
    'app/api/bookings/route.ts': [
      "import { db } from '@/lib/db';",
      '',
      'export async function GET() {',
      '  return Response.json(await db.bookings.all());',
      '}',
      '',
      'export async function POST(req: Request) {',
      '  return Response.json(await db.bookings.create(await req.json()));',
      '}',
      '',
    ].join('\n'),
    // Sicuro: controlla la sessione.
    'app/api/me/route.ts': "import { getServerSession } from 'next-auth';\n\nexport async function GET() {\n  const session = await getServerSession();\n  return Response.json(session?.user ?? null);\n}\n",
    // Sicuro: webhook (va verificata la firma, ma è pubblico per natura).
    'app/api/webhooks/stripe/route.ts': 'export async function POST(req: Request) {\n  return new Response(null, { status: 200 });\n}\n',
    // SUP003: service_role in un componente che gira nel browser.
    'src/components/AdminPanel.tsx': "'use client';\n\nimport { createClient } from '@supabase/supabase-js';\n\nconst admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!);\n",

    // SUP001 (bookings senza RLS), SUP002 (policy di modifica aperta a tutti).
    'supabase/migrations/20240101000000_init.sql': [
      'create table public.profiles (id uuid primary key references auth.users, name text);',
      'alter table public.profiles enable row level security;',
      'create policy "profilo proprio" on profiles for all using (auth.uid() = id);',
      '',
      'create table public.bookings (id uuid primary key, user_id uuid, day date);',
      '',
      'create table public.reviews (id uuid primary key, user_id uuid, body text);',
      'alter table public.reviews enable row level security;',
      'create policy "lettura" on reviews for select using (true);',
      'create policy "chiunque modifica" on reviews for update using (true);',
      '',
      '-- create table public.commentata (id int);',
      'create table private.audit (id bigint);',
      '',
    ].join('\n'),
    // Pro: SUP101, SUP102, SUP103, SUP104 (e i rispettivi casi sicuri).
    'supabase/migrations/20240201000000_extra.sql': [
      'create table public.todos (id uuid primary key, user_id uuid, title text);',
      'alter table public.todos enable row level security;',
      'create policy "tutti i loggati" on todos for select to authenticated using (true);',
      '',
      "insert into storage.buckets (id, name, public) values ('fatture', 'fatture', true);",
      '',
      'create or replace function public.is_admin() returns boolean language sql security definer as $$ select true $$;',
      "create or replace function public.safe_count() returns bigint language sql security definer set search_path = '' as $$ select 1 $$;",
      '',
      'create view public.bookings_per_user as select user_id, count(*) from public.bookings group by user_id;',
      'create view public.public_stats with (security_invoker = on) as select count(*) from public.reviews;',
      '',
    ].join('\n'),
    // Sicuro: bucket privato.
    'supabase/config.toml': '[storage.buckets.avatars]\npublic = false\n',

    // FIR001: regole Firestore aperte a tutti.
    'firestore.rules': [
      "rules_version = '2';",
      'service cloud.firestore {',
      '  match /databases/{database}/documents {',
      '    match /bookings/{id} {',
      '      allow read, write: if true;',
      '    }',
      '    match /users/{uid} {',
      '      allow read, write: if request.auth != null && request.auth.uid == uid;',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),
    // Pro: FIR101 (modalità test), FIR102 (scrittura ricorsiva), FIR103 (solo login).
    'storage.rules': [
      "rules_version = '2';",
      'service firebase.storage {',
      '  match /b/{bucket}/o {',
      '    match /{allPaths=**} {',
      '      allow read, write: if request.time < timestamp.date(2026, 1, 1);',
      '    }',
      '    match /avatars/{uid} {',
      '      allow read: if request.auth != null;',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'),

    // DBG001, DBG002, DBG003.
    'backup.sql': '-- PostgreSQL database dump\n\nINSERT INTO public.bookings VALUES (1, 2, now());\n',
    'npm-debug.log': '0 info it worked if it ends with ok\n',
    'public/static/app.js.map': '{"version":3,"sources":["app.tsx"],"mappings":"AAAA"}\n',
    // DEP002: dipendenze Python senza versione esatta.
    'worker/requirements.txt': 'django==3.2.0\nrequests\ncelery>=5\n',
  };
}

function git(dir, ...args) {
  execFileSync('git', ['-c', 'user.email=demo@example.invalid', '-c', 'user.name=VibeWarden demo', '-c', 'core.autocrlf=false', ...args], {
    cwd: dir,
    stdio: 'ignore',
  });
}

/** Crea la demo in `dir` e restituisce i segreti finti usati (servono ai test). */
export function generateDemo(dir) {
  if (existsSync(dir) && readdirSync(dir).length > 0) {
    // Per sicurezza cancella solo cartelle create da questo script.
    if (!existsSync(path.join(dir, MARKER))) throw new Error(`${dir} non è vuota e non è una demo di vibewarden: non la tocco.`);
    rmSync(dir, { recursive: true, force: true });
  }
  mkdirSync(dir, { recursive: true });
  const secrets = fakeSecrets();
  const write = (rel, content) => {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };

  git(dir, 'init', '-q', '-b', 'main');
  // SEC020: un token GitHub committato e poi rimosso resta nella cronologia.
  write('src/old-config.ts', `export const GITHUB_TOKEN = "${secrets.githubOld}";\n`);
  write('.gitignore', 'node_modules/\n.env.local\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'primo commit');
  rmSync(path.join(dir, 'src', 'old-config.ts'));

  for (const [rel, content] of Object.entries(files(secrets))) write(rel, content);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'BookIt: prima versione');

  // ENV002: file .env creato dopo, né tracciato né ignorato.
  write('.env.production', 'DATABASE_HOST=db.internal\n');
  write(MARKER, 'Cartella generata da scripts/demo.mjs: può essere cancellata e rigenerata.\n');
  return secrets;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? 'demo/vulnerable-app');
  generateDemo(dir);
  console.log(`Demo vulnerabile creata in ${dir}`);
  console.log(`Provala con: node dist/cli.js scan "${dir}"`);
}
