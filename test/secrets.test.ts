import { describe, expect, it } from 'vitest';
import { fingerprint, maskSecret } from '../src/core/mask.ts';
import { evidenceFor, findSecretsInLine, redact } from '../src/rules/secrets/detect.ts';
import { checkSecrets } from '../src/rules/secrets/index.ts';
import { fake, lines, PEM_HEADER, rand, scanFile } from './helpers.ts';

describe('segreti: veri positivi', () => {
  const cases: Array<[string, () => string, string]> = [
    ['Anthropic', fake.anthropic, 'SEC001'],
    ['OpenAI (progetto)', fake.openai, 'SEC002'],
    ['OpenAI (formato storico)', fake.openaiLegacy, 'SEC002'],
    ['Stripe live', fake.stripeLive, 'SEC003'],
    ['Stripe test', fake.stripeTest, 'SEC004'],
    ['Supabase sb_secret', fake.supabaseSecret, 'SEC005'],
    ['Supabase service_role (JWT)', fake.serviceRole, 'SEC005'],
    ['AWS access key', fake.awsId, 'SEC006'],
    ['GitHub ghp_', fake.github, 'SEC007'],
    ['GitHub fine-grained PAT', fake.githubPat, 'SEC007'],
  ];

  it.each(cases)('%s', (_name, make, ruleId) => {
    const value = make();
    const hits = findSecretsInLine(`const key = "${value}";`);
    expect(hits.map((h) => h.ruleId)).toEqual([ruleId]);
    // Il risultato non contiene mai il valore: solo l'anteprima mascherata.
    expect(JSON.stringify(hits)).not.toContain(value);
    expect(JSON.stringify(hits)).not.toContain(value.slice(10, 30));
  });

  it('chiave privata PEM, anche su una riga JSON con \\n', () => {
    const body = fake.pemBody();
    expect(findSecretsInLine(PEM_HEADER, body.split('\n')[0])[0]?.ruleId).toBe('SEC008');
    const json = `"private_key": "${PEM_HEADER}\\n${body.replace(/\n/g, '\\n')}"`;
    expect(findSecretsInLine(json)[0]?.ruleId).toBe('SEC008');
  });

  it('access key AWS casuale ma con entropia bassa (≈2,66): resta un segreto', () => {
    const hits = findSecretsInLine(`accessKeyId: '${'AKIA'}QZ7KQZ7MQZ7KQM4W',`);
    expect(hits.map((h) => h.ruleId)).toEqual(['SEC006']);
  });

  it('più segreti sulla stessa riga', () => {
    const hits = findSecretsInLine(`a="${fake.anthropic()}" b="${fake.github()}"`);
    expect(hits.map((h) => h.ruleId).sort()).toEqual(['SEC001', 'SEC007']);
  });
});

describe('segreti: falsi positivi', () => {
  const ignored: Array<[string, string]> = [
    ['segnaposto con x', `sk_live_${'x'.repeat(24)}`],
    ['your-key-here', 'ANTHROPIC_API_KEY=your-key-here'],
    ['chiave di esempio AWS', `${'AKIA'}${'IOSFODNN7'}${'EXAMPLE'}`],
    ['valore a bassa entropia', `sk_live_${'ab'.repeat(12)}`],
    ['access key AWS ripetitiva', `${'AKIA'}${'ABCD'.repeat(4)}`],
    ['anon key di Supabase (pubblica per design)', fake.anon()],
    ['intestazione PEM senza corpo', `const tpl = '${PEM_HEADER}' + body;`],
    ['puntini di sospensione', 'sk-ant-api03-...'],
    ['testo normale', 'const skeleton = "sk-ant-is-not-a-key";'],
  ];
  it.each(ignored)('%s', (_name, line) => {
    expect(findSecretsInLine(line)).toEqual([]);
  });

  it('una riga minificata oltre 5.000 caratteri viene saltata', () => {
    expect(findSecretsInLine(`${'a'.repeat(6000)}${fake.anthropic()}`)).toEqual([]);
  });
});

describe('mascheramento e redazione', () => {
  it('anteprima nel formato sk-ant-…XXXX', () => {
    const value = `sk-ant-api03-${rand(40)}a3F9`;
    expect(maskSecret(value)).toBe('sk-ant-…a3F9');
    expect(maskSecret('corto')).toBe('****');
  });

  it('impronta stabile, diversa dal valore', () => {
    const value = fake.github();
    expect(fingerprint(value)).toBe(fingerprint(value));
    expect(fingerprint(value)).toHaveLength(16);
    expect(fingerprint(value)).not.toContain(value.slice(4, 12));
  });

  it('redact maschera segreti noti e stringhe casuali lunghe', () => {
    const key = fake.anthropic();
    const random = `${rand(20)}9Ab${rand(10)}`;
    const out = redact(`x("${key}", '${random}')`);
    expect(out).not.toContain(key);
    expect(out).not.toContain(random);
    expect(out).toContain('sk-ant-…');
  });

  it('nei file .env il valore viene sempre mascherato', () => {
    expect(evidenceFor('DB_PASSWORD=hunter2hunter2', true)).toBe('DB_PASSWORD=****');
  });
});

describe('checkSecrets', () => {
  it('segreto in variabile NEXT_PUBLIC_ = SEC010', () => {
    const findings = checkSecrets(scanFile('.env.local', { exposed: false }), [`NEXT_PUBLIC_OPENAI_API_KEY=${fake.openai()}`]);
    expect(findings.map((f) => f.ruleId)).toEqual(['SEC010']);
  });

  it('segreto sulla stessa riga di una variabile pubblica ma NON assegnato a lei: regola normale', () => {
    const line = `createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, "${fake.serviceRole()}")`;
    expect(checkSecrets(scanFile('src/admin.ts'), [line]).map((f) => f.ruleId)).toEqual(['SEC005']);
  });

  it('segreto assegnato a una variabile pubblica nel codice = SEC010', () => {
    const line = `const config = { NEXT_PUBLIC_OPENAI_KEY: '${fake.openai()}' };`;
    expect(checkSecrets(scanFile('src/config.ts'), [line]).map((f) => f.ruleId)).toEqual(['SEC010']);
  });

  it('nome sensibile con prefisso pubblico nel codice = SEC010 anche senza valore', () => {
    const findings = checkSecrets(scanFile('src/main.ts'), ['const k = import.meta.env.VITE_STRIPE_SECRET_KEY;']);
    expect(findings.map((f) => f.ruleId)).toEqual(['SEC010']);
  });

  it('nomi pubblici citati in documentazione o test: non sono codice del browser', () => {
    expect(checkSecrets(scanFile('README.md'), ['Rinomina NEXT_PUBLIC_OPENAI_API_KEY in OPENAI_API_KEY'])).toEqual([]);
    expect(checkSecrets(scanFile('src/env.test.ts'), ['process.env.NEXT_PUBLIC_STRIPE_SECRET'])).toEqual([]);
  });

  it('una chiave VERA incollata nel README resta segnalata', () => {
    expect(checkSecrets(scanFile('README.md'), [`export ANTHROPIC_API_KEY=${fake.anthropic()}`]).map((f) => f.ruleId)).toEqual(['SEC001']);
  });

  it('chiave in un .env ignorato da git: posto giusto, nessun problema', () => {
    const findings = checkSecrets(scanFile('.env.local', { exposed: false, tracked: false }), [`ANTHROPIC_API_KEY=${fake.anthropic()}`]);
    expect(findings).toEqual([]);
  });

  it('variabili pubbliche innocue non vengono segnalate', () => {
    const file = scanFile('.env.local', { exposed: false });
    const text = `NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${fake.anon()}\nNEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_${rand(24)}`;
    expect(checkSecrets(file, lines(text))).toEqual([]);
  });

  it('AWS: alta con il solo ID, critica con la secret key vicina', () => {
    const id = fake.awsId();
    expect(checkSecrets(scanFile('a.js'), [`id: '${id}'`])[0]?.severity).toBe('high');
    const both = checkSecrets(scanFile('b.js'), [`id: '${id}',`, `aws_secret_access_key: '${fake.awsSecret()}'`]);
    expect(both[0]?.severity).toBe('critical');
  });
});

describe('ReDoS', () => {
  const hostile = [
    `eyJ${'a'.repeat(2500)}.eyJ${'b'.repeat(2400)}`,
    `eyJ${'a.'.repeat(2490)}`,
    `sk-ant-api03-${'-'.repeat(4980)}`,
    `"${'aA1'.repeat(1600)}'`,
    `${PEM_HEADER}${' '.repeat(4900)}`,
    `ghp_${'A_'.repeat(2490)}`,
  ];
  it.each(hostile.map((h, i) => [i, h] as const))('input ostile %i in meno di 50 ms', (_i, line) => {
    const start = performance.now();
    findSecretsInLine(line);
    redact(line);
    evidenceFor(line, false);
    expect(performance.now() - start).toBeLessThan(50);
  });
});
