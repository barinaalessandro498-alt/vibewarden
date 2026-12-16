// Controlli aggiunti nella 0.2.0: servizi esterni (SEC009), password nei database (SEC011), segreti dal nome (SEC015).
import { describe, expect, it } from 'vitest';
import { evidenceFor, findNamedSecretsInLine, findSecretsInLine, redact } from '../src/rules/secrets/detect.ts';
import { checkSecrets } from '../src/rules/secrets/index.ts';
import { buildCorpus } from './bench/corpus.ts';
import { evaluate, formatReport } from './bench/evaluate.ts';
import { fake, PEM_HEADER, rand, scanFile } from './helpers.ts';

const ids = (fs: Array<{ ruleId: string }>) => fs.map((f) => f.ruleId);

describe('SEC009: chiavi di servizi esterni', () => {
  const cases: Array<[string, () => string]> = [
    ['Groq', fake.groq],
    ['OpenRouter', fake.openrouter],
    ['xAI', fake.xai],
    ['Hugging Face', fake.huggingface],
    ['Replicate', fake.replicate],
    ['Slack bot', fake.slackBot],
    ['Slack webhook', fake.slackWebhook],
    ['Discord bot', fake.discordBot],
    ['Discord webhook', fake.discordWebhook],
    ['Telegram', fake.telegram],
    ['SendGrid', fake.sendgrid],
    ['Resend', fake.resend],
    ['Mailgun', fake.mailgun],
    ['Twilio API key', fake.twilioKey],
    ['Stripe webhook secret', fake.stripeWebhook],
    ['Supabase access token', fake.supabaseAccess],
    ['npm', fake.npm],
    ['Shopify', fake.shopify],
    ['Mapbox segreto', fake.mapboxSecret],
    ['DigitalOcean', fake.digitalocean],
    ['Linear', fake.linear],
    ['Notion', fake.notion],
  ];

  it.each(cases)('%s', (_name, make) => {
    const value = make();
    const hits = findSecretsInLine(`const key = "${value}";`);
    expect(ids(hits)).toEqual(['SEC009']);
    expect(JSON.stringify(hits)).not.toContain(value);
    expect(redact(`x = '${value}'`)).not.toContain(value);
  });

  it('Gemini solo quando il contesto lo indica: la stessa forma è la apiKey pubblica di Firebase e Maps', () => {
    expect(ids(findSecretsInLine(`const genAI = new GoogleGenerativeAI("${fake.gemini()}");`))).toEqual(['SEC009']);
    expect(ids(findSecretsInLine(`GEMINI_API_KEY=${fake.gemini()}`))).toEqual(['SEC009']);
    expect(findSecretsInLine(`  apiKey: "${fake.gemini()}",`)).toEqual([]);
    expect(findSecretsInLine(`<script src="https://maps.googleapis.com/maps/api/js?key=${fake.gemini()}"></script>`)).toEqual([]);
  });

  it('Clerk usa il formato di Stripe: riconosciuto dal contesto', () => {
    const clerk = findSecretsInLine(`CLERK_SECRET_KEY=${fake.clerkSecret()}`);
    expect(ids(clerk)).toEqual(['SEC009']);
    expect(clerk[0]?.type).toBe('Clerk secret key');
    expect(ids(findSecretsInLine(`const stripe = new Stripe('${fake.stripeLive()}');`))).toEqual(['SEC003']);
  });

  it('chiave privata di un service account Firebase: tipo specifico', () => {
    const json = `"private_key": "${PEM_HEADER}\\n${fake.pemBody().replace(/\n/g, '\\n')}"`;
    expect(findSecretsInLine(json)[0]?.type).toContain('service account');
  });

  it('segnaposto e chiavi pubbliche non vengono segnalati', () => {
    for (const line of [
      'GROQ_API_KEY=gsk_your_key_here',
      'SLACK_BOT_TOKEN=xoxb-your-token',
      'RESEND_API_KEY=re_123456789',
      `posthog.init('phc_${rand(43)}')`,
      `mapboxgl.accessToken = 'pk.eyJ${rand(60)}.${rand(22)}'`,
      `const accountSid = 'AC${rand(32, '0123456789abcdef')}'`,
      `const groq = 'gsk_${'ab'.repeat(26)}'`,
    ]) {
      expect(findSecretsInLine(line), line).toEqual([]);
    }
  });
});

describe('SEC011: password nell\'indirizzo del database', () => {
  it('database remoti con password vera', () => {
    for (const url of [
      `postgresql://postgres.abcdefghijkl:${fake.dbPassword()}@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`,
      `mongodb+srv://admin:${fake.dbPassword()}@cluster0.ab1cd.mongodb.net/app`,
      `rediss://default:${fake.dbPassword()}@eu1-fine-cat-12345.upstash.io:6379`,
      `mysql://app:${'shortpw1'}@db.prod-host.net:3306/shop`, // composto a runtime: nel sorgente non c'è un indirizzo con password
    ]) {
      expect(ids(findSecretsInLine(`const url = '${url}';`)), url).toEqual(['SEC011']);
    }
  });

  it('l\'anteprima nasconde solo la password', () => {
    const password = fake.dbPassword();
    const hit = findSecretsInLine(`DATABASE_URL=postgres://app:${password}@db.acme-prod.net:5432/app`)[0];
    expect(hit?.masked).toBe('postgres://app:****@db.acme-prod.net');
    expect(evidenceFor(`url = "postgres://app:${password}@db.acme-prod.net/app"`, false)).not.toContain(password);
  });

  it('sviluppo locale, variabili e segnaposto: nessun problema', () => {
    for (const url of [
      'postgres://postgres:postgres@localhost:5432/dev',
      'postgres://app:devpassword@db:5432/app',
      'postgresql://postgres:[YOUR-PASSWORD]@db.abcdefghijkl.supabase.co:5432/postgres',
      'postgres://${DB_USER}:${DB_PASS}@${DB_HOST}/app',
      'mongodb://user:password@cluster.mongodb.net/app',
      'postgres://someuser:somepassword@somehost:381/somedatabase',
      'redis://:$REDIS_PASSWORD@redis.internal:6379',
    ]) {
      expect(findSecretsInLine(url), url).toEqual([]);
    }
  });

  it('nella documentazione gli indirizzi sono esempi', () => {
    const line = `DATABASE_URL=postgres://app:${fake.dbPassword()}@db.prod-host.net/app`;
    expect(checkSecrets(scanFile('docs/setup.md'), [line])).toEqual([]);
    expect(ids(checkSecrets(scanFile('src/db.ts'), [line]))).toEqual(['SEC011']);
  });
});

describe('SEC015: segreti senza formato noto, dal nome della variabile', () => {
  it('valori casuali assegnati a nomi sensibili', () => {
    expect(ids(findNamedSecretsInLine(`const JWT_SECRET = "${rand(48)}";`, false))).toEqual(['SEC015']);
    expect(ids(findNamedSecretsInLine(`  webhookSigningKey: '${rand(32)}',`, false))).toEqual(['SEC015']);
    expect(ids(findNamedSecretsInLine(`API_TOKEN = '${rand(40)}'`, false))).toEqual(['SEC015']);
    expect(ids(findNamedSecretsInLine(`PARTNER_API_KEY=${rand(40)}`, true))).toEqual(['SEC015']);
  });

  it('è un\'euristica: media e "da verificare"', () => {
    const [finding] = checkSecrets(scanFile('src/auth.ts'), [`const JWT_SECRET = "${rand(48)}";`]);
    expect(finding?.ruleId).toBe('SEC015');
    expect(finding?.severity).toBe('medium');
    expect(finding?.needsReview).toBe(true);
  });

  it('valori che non sono segreti', () => {
    for (const line of [
      'const apiKey = process.env.OPENAI_API_KEY;',
      'export const TOKEN_EXPIRES_IN = "36000000000000000";',
      '"password": "Password dimenticata?",',
      `passwordHash: '$2b$10$${rand(53)}'`,
      `publishableKey: 'pk_live_${rand(24)}'`,
      `SUPABASE_ANON_KEY: '${fake.anon()}'`,
      `apiKey: "${fake.gemini()}"`,
      "const X509_SUBJECT_TOKEN = 'urn:openai:params:oauth:token-type:x509';",
      `const tokenizer = "${rand(30)}";`,
      'const secret = `${prefix}-${id}`;',
      `const SESSION_ID = "${crypto.randomUUID()}";`,
      'jwtSecret: "change-me-in-production-please"',
      `secret: 'aaaaaaaaaaaaaaaaaaaaaaaa'`,
    ]) {
      expect(findNamedSecretsInLine(line, false), line).toEqual([]);
    }
  });

  it('non nei test, non nella documentazione, non in un .env ignorato da git', () => {
    const line = `const JWT_SECRET = "${rand(48)}";`;
    expect(checkSecrets(scanFile('src/auth.test.ts'), [line])).toEqual([]);
    expect(checkSecrets(scanFile('README.md'), [line])).toEqual([]);
    expect(checkSecrets(scanFile('.env.local', { exposed: false, tracked: false }), [`JWT_SECRET=${rand(48)}`])).toEqual([]);
  });

  it('la secret key AWS accanto all\'ID non viene contata due volte', () => {
    const findings = checkSecrets(scanFile('config/aws.js'), [`accessKeyId: '${fake.awsId()}',`, `secretAccessKey: '${fake.awsSecret()}',`]);
    expect(ids(findings)).toEqual(['SEC006']);
    expect(findings[0]?.severity).toBe('critical');
  });
});

describe('ReDoS sui nuovi controlli', () => {
  const hostile = [
    `postgres://${'a'.repeat(100)}:${'b:'.repeat(1200)}`,
    `mongodb://${'u'.repeat(90)}:${'p'.repeat(190)}@${'h'.repeat(4000)}`,
    `M${'a'.repeat(26)}.${'b'.repeat(6)}.${'c-'.repeat(2400)}`,
    `${'secretKey: "'.repeat(300)}`,
    `${'a'.repeat(80)}${'= "x'.repeat(1200)}`,
    `xoxb-${'-'.repeat(4900)}`,
  ];
  it.each(hostile.map((h, i) => [i, h] as const))('input ostile %i in meno di 50 ms', (_i, line) => {
    const start = performance.now();
    findSecretsInLine(line);
    findNamedSecretsInLine(line, false);
    findNamedSecretsInLine(line, true);
    redact(line);
    expect(performance.now() - start).toBeLessThan(50);
  });
});

describe('banco di prova', () => {
  it('trova tutti i segreti del corpus senza falsi allarmi', async () => {
    const report = await evaluate(buildCorpus());
    expect(report.mistakes, formatReport(report)).toEqual([]);
    expect(report.precision).toBe(1);
    expect(report.recall).toBe(1);
  });
});
