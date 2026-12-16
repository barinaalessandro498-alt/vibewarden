/**
 * Banco di prova dell'accuratezza dei segreti.
 *
 * Ogni caso è un file di un progetto finto, con le regole SEC che DEVONO comparire in quel file.
 * I casi "trappola" (expect: []) sono situazioni reali in cui un rilevatore ingenuo darebbe un falso allarme.
 * I segreti sono generati a ogni esecuzione (vedi test/helpers.ts): nel repository non c'è nessun valore riconoscibile.
 */
import { fake, PEM_HEADER, rand } from '../helpers.ts';

export interface BenchCase {
  /** Descrizione breve, mostrata nel report del banco di prova. */
  name: string;
  file: string;
  content: string;
  /** Regole SEC attese in questo file (una per riga attesa). Vuoto = nessun segreto. */
  expect: string[];
  /** Il file va escluso da git con .gitignore (un .env locale). */
  ignored?: boolean;
}

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function buildCorpus(): BenchCase[] {
  const awsSecret = rand(40, `${ALNUM}/+`);
  const pemBody = fake.pemBody().split('\n').join('\\n');
  return [
    // ── Segreti che VibeWarden riconosceva già (non devono peggiorare) ──
    { name: 'Anthropic nel codice', file: 'src/lib/claude.ts', content: `const client = new Anthropic({ apiKey: '${fake.anthropic()}' });`, expect: ['SEC001'] },
    { name: 'OpenAI in uno script Python', file: 'scripts/summarize.py', content: `openai.api_key = "${fake.openai()}"`, expect: ['SEC002'] },
    { name: 'Stripe live nel server', file: 'server/payments.js', content: `const stripe = require('stripe')('${fake.stripeLive()}');`, expect: ['SEC003'] },
    { name: 'Stripe test nel seed', file: 'scripts/seed.js', content: `const stripe = new Stripe("${fake.stripeTest()}");`, expect: ['SEC004'] },
    { name: 'Supabase service_role', file: 'src/lib/supabase-admin.ts', content: `export const admin = createClient(url, '${fake.serviceRole()}');`, expect: ['SEC005'] },
    {
      name: 'Credenziali AWS',
      file: 'config/aws.js',
      content: `module.exports = {\n  accessKeyId: '${fake.awsId()}',\n  secretAccessKey: '${awsSecret}',\n};`,
      expect: ['SEC006'],
    },
    { name: 'Token GitHub in uno script', file: 'deploy.sh', content: `git clone https://${fake.github()}@github.com/acme/app.git`, expect: ['SEC007'] },
    { name: 'Chiave privata PEM', file: 'keys/server.pem', content: `${PEM_HEADER}\n${fake.pemBody()}`, expect: ['SEC008'] },
    {
      name: 'Service account Firebase',
      file: 'firebase-adminsdk.json',
      content: `{\n  "type": "service_account",\n  "private_key": "${PEM_HEADER}\\n${pemBody}\\n"\n}`,
      expect: ['SEC008'],
    },
    { name: 'Segreto in variabile pubblica', file: '.env.production', content: `NEXT_PUBLIC_OPENAI_KEY=${fake.openai()}`, expect: ['SEC010'] },

    // ── Servizi esterni (nuovi nella 0.2.0) ──
    { name: 'Google Gemini', file: 'src/lib/gemini.ts', content: `const genAI = new GoogleGenerativeAI("${fake.gemini()}");`, expect: ['SEC009'] },
    { name: 'Gemini in .env tracciato', file: 'config/app.env.production', content: `GEMINI_API_KEY=${fake.gemini()}`, expect: ['SEC009'] },
    { name: 'Groq', file: 'src/lib/groq.ts', content: `const groq = new Groq({ apiKey: "${fake.groq()}" });`, expect: ['SEC009'] },
    { name: 'OpenRouter', file: 'src/lib/router.ts', content: `const key = '${fake.openrouter()}';`, expect: ['SEC009'] },
    { name: 'xAI', file: 'src/lib/grok.ts', content: `const XAI = "${fake.xai()}";`, expect: ['SEC009'] },
    { name: 'Hugging Face', file: 'worker/embed.py', content: `login(token="${fake.huggingface()}")`, expect: ['SEC009'] },
    { name: 'Replicate', file: 'src/lib/images.ts', content: `const replicate = new Replicate({ auth: '${fake.replicate()}' });`, expect: ['SEC009'] },
    { name: 'Slack bot', file: 'src/notify/slack.ts', content: `const slack = new WebClient('${fake.slackBot()}');`, expect: ['SEC009'] },
    { name: 'Slack webhook', file: 'src/notify/hook.ts', content: `await fetch('${fake.slackWebhook()}', { method: 'POST' });`, expect: ['SEC009'] },
    { name: 'Bot Discord', file: 'bot/index.js', content: `client.login('${fake.discordBot()}');`, expect: ['SEC009'] },
    { name: 'Webhook Discord', file: 'bot/alerts.py', content: `WEBHOOK = "${fake.discordWebhook()}"`, expect: ['SEC009'] },
    { name: 'Bot Telegram', file: 'bot/telegram.py', content: `bot = telebot.TeleBot("${fake.telegram()}")`, expect: ['SEC009'] },
    { name: 'SendGrid', file: 'src/mail/sendgrid.ts', content: `sgMail.setApiKey('${fake.sendgrid()}');`, expect: ['SEC009'] },
    { name: 'Resend', file: 'src/mail/resend.ts', content: `const resend = new Resend('${fake.resend()}');`, expect: ['SEC009'] },
    { name: 'Mailgun', file: 'src/mail/mailgun.js', content: `const mg = mailgun.client({ username: 'api', key: '${fake.mailgun()}' });`, expect: ['SEC009'] },
    { name: 'Twilio API key', file: 'src/sms.ts', content: `const client = twilio('${fake.twilioKey()}', secret, { accountSid });`, expect: ['SEC009'] },
    { name: 'Stripe webhook secret', file: 'app/api/webhooks/route.ts', content: `const endpointSecret = "${fake.stripeWebhook()}";`, expect: ['SEC009'] },
    { name: 'Clerk (non Stripe)', file: 'src/lib/clerk.ts', content: `const clerk = createClerkClient({ secretKey: '${fake.clerkSecret()}' });`, expect: ['SEC009'] },
    { name: 'Supabase access token', file: 'scripts/migrate.sh', content: `SUPABASE_ACCESS_TOKEN=${fake.supabaseAccess()} supabase db push`, expect: ['SEC009'] },
    { name: 'Token npm in .npmrc', file: '.npmrc', content: `//registry.npmjs.org/:_authToken=${fake.npm()}`, expect: ['SEC009'] },
    { name: 'Shopify', file: 'src/shop.ts', content: `const shopify = shopifyApi({ adminApiAccessToken: '${fake.shopify()}' });`, expect: ['SEC009'] },
    { name: 'Mapbox segreto', file: 'scripts/tiles.js', content: `const token = '${fake.mapboxSecret()}';`, expect: ['SEC009'] },
    { name: 'DigitalOcean', file: 'infra/do.sh', content: `export DIGITALOCEAN_TOKEN=${fake.digitalocean()}`, expect: ['SEC009'] },
    { name: 'Linear', file: 'scripts/issues.ts', content: `const linear = new LinearClient({ apiKey: "${fake.linear()}" });`, expect: ['SEC009'] },
    { name: 'Notion', file: 'src/cms/notion.ts', content: `const notion = new Client({ auth: '${fake.notion()}' });`, expect: ['SEC009'] },

    // ── Password dentro gli indirizzi dei database (nuove) ──
    {
      name: 'Postgres Supabase con password',
      file: 'src/db.ts',
      content: `const pool = new Pool({ connectionString: 'postgresql://postgres.abcdefghijkl:${fake.dbPassword()}@aws-0-eu-central-1.pooler.supabase.com:6543/postgres' });`,
      expect: ['SEC011'],
    },
    { name: 'MongoDB Atlas', file: 'api/db.py', content: `client = MongoClient("mongodb+srv://admin:${fake.dbPassword()}@cluster0.ab1cd.mongodb.net/app")`, expect: ['SEC011'] },
    { name: 'Redis remoto', file: 'worker/queue.js', content: `const redis = new Redis('rediss://default:${fake.dbPassword()}@eu1-fine-cat-12345.upstash.io:6379');`, expect: ['SEC011'] },
    { name: 'MySQL in .env tracciato', file: 'deploy/prod.env', content: `DATABASE_URL=mysql://app:${fake.dbPassword()}@db.prod-host.net:3306/shop`, expect: ['SEC011'] },

    // ── Segreti senza prefisso riconoscibile, dal nome della variabile (nuovi, "da verificare") ──
    { name: 'JWT secret scritto nel codice', file: 'src/auth/jwt.ts', content: `const JWT_SECRET = "${rand(48)}";`, expect: ['SEC015'] },
    { name: 'Chiave di firma in config', file: 'src/config.ts', content: `export const config = {\n  webhookSigningKey: '${rand(32)}',\n};`, expect: ['SEC015'] },
    { name: 'Token in uno script Python', file: 'scripts/sync.py', content: `API_TOKEN = '${rand(40)}'`, expect: ['SEC015'] },
    { name: 'Chiave sconosciuta in .env tracciato', file: 'deploy/staging.env', content: `PARTNER_API_KEY=${rand(40)}`, expect: ['SEC015'] },
    { name: 'Password di un servizio', file: 'src/mail/smtp.ts', content: `const transporter = nodemailer.createTransport({ auth: { user: 'noreply', password: '${rand(20)}' } });`, expect: ['SEC015'] },

    // ── Trappole: NON sono segreti esposti ──
    {
      name: 'Configurazione Firebase pubblica',
      file: 'src/firebase.ts',
      content: `const firebaseConfig = {\n  apiKey: "${fake.gemini()}",\n  authDomain: "app.firebaseapp.com",\n  projectId: "app-123",\n};`,
      expect: [],
    },
    { name: 'Chiave Google Maps nel browser', file: 'public/index.html', content: `<script src="https://maps.googleapis.com/maps/api/js?key=${fake.gemini()}&callback=initMap"></script>`, expect: [] },
    { name: 'Anon key di Supabase', file: 'src/lib/supabase.ts', content: `export const supabase = createClient(url, '${fake.anon()}');`, expect: [] },
    { name: 'Chiave pubblicabile Stripe', file: 'src/checkout.ts', content: `const stripe = await loadStripe('pk_live_${rand(24)}');`, expect: [] },
    { name: 'Chiave pubblica PostHog', file: 'src/analytics.ts', content: `posthog.init('phc_${rand(43)}', { api_host: 'https://eu.posthog.com' });`, expect: [] },
    { name: 'Token pubblico Mapbox', file: 'src/map.ts', content: `mapboxgl.accessToken = 'pk.eyJ${rand(60)}.${rand(22)}';`, expect: [] },
    { name: 'Account SID di Twilio (non segreto)', file: 'src/sms-config.ts', content: `const accountSid = 'AC${rand(32, '0123456789abcdef')}';`, expect: [] },
    {
      name: 'Segnaposto in .env.example',
      file: '.env.example',
      content: [
        'GROQ_API_KEY=gsk_your_key_here',
        'SLACK_BOT_TOKEN=xoxb-your-token',
        'DATABASE_URL=postgresql://postgres:[YOUR-PASSWORD]@db.abcdefghijkl.supabase.co:5432/postgres',
        'JWT_SECRET=change-me',
        'RESEND_API_KEY=re_123456789',
      ].join('\n'),
      expect: [],
    },
    { name: 'Database locale', file: 'docker-compose.yml', content: 'environment:\n  DATABASE_URL: postgres://postgres:postgres@localhost:5432/dev', expect: [] },
    { name: 'Database nel container', file: 'compose.yaml', content: 'environment:\n  - DATABASE_URL=postgres://app:devpassword@db:5432/app', expect: [] },
    { name: 'Indirizzo con variabili', file: 'src/env.ts', content: 'const url = `postgres://${process.env.DB_USER}:${process.env.DB_PASS}@${process.env.DB_HOST}/app`;', expect: [] },
    { name: 'Chiave letta dalle variabili', file: 'src/ai.ts', content: 'const apiKey = process.env.OPENAI_API_KEY;\nconst secret = process.env.JWT_SECRET ?? "";', expect: [] },
    { name: 'Etichette dell\'interfaccia', file: 'src/i18n/it.json', content: '{\n  "password": "Password dimenticata?",\n  "apiKey": "La tua chiave API",\n  "token": "Codice di verifica"\n}', expect: [] },
    { name: 'Hash bcrypt nel seed', file: 'supabase/seed.ts', content: `const user = { email: 'demo@app.it', passwordHash: '$2b$10$${rand(53, `${ALNUM}./`)}' };`, expect: [] },
    { name: 'Scadenza del token', file: 'src/auth/config.ts', content: 'export const TOKEN_EXPIRES_IN = "3600";\nexport const tokenizer = "cl100k_base";\nconst csrfHeaderName = "x-csrf-token";', expect: [] },
    { name: 'Hash del commit', file: 'src/version.ts', content: `export const COMMIT_SHA = "${rand(40, '0123456789abcdef')}";`, expect: [] },
    { name: 'Integrità nel lockfile', file: 'package-lock.json', content: `{\n  "packages": {\n    "node_modules/react": {\n      "integrity": "sha512-${rand(86, `${ALNUM}+/`)}=="\n    }\n  }\n}`, expect: [] },
    { name: 'Immagine in base64', file: 'src/styles.css', content: `.logo { background: url(data:image/png;base64,iVBORw0KGgo${rand(120, `${ALNUM}+/`)}); }`, expect: [] },
    { name: 'Documentazione con esempi', file: 'README.md', content: 'Imposta `SLACK_BOT_TOKEN=xoxb-...` e `OPENROUTER_API_KEY=sk-or-v1-...` nel file .env.', expect: [] },
    { name: 'Identificativi e UUID', file: 'src/ids.ts', content: `const SESSION_ID = "${crypto.randomUUID()}";\nconst requestId = '${rand(32, '0123456789abcdef')}';`, expect: [] },
    { name: 'Chiavi vere in un .env ignorato da git', file: '.env.local', content: `OPENAI_API_KEY=${fake.openai()}\nGROQ_API_KEY=${fake.groq()}\nJWT_SECRET=${rand(48)}`, expect: [], ignored: true },
  ];
}
