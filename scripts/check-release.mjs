#!/usr/bin/env node
// Controlli prima di pubblicare (`npm run check:release`, eseguito anche da `npm publish`):
// versioni allineate ovunque e nessun segnaposto rimasto.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const problems = [];

const version = JSON.parse(read('package.json')).version;
const jsonVersion = (rel) => JSON.parse(read(rel)).version ?? JSON.parse(read(rel)).plugins?.[0]?.version;
for (const rel of ['plugin/.claude-plugin/plugin.json', '.claude-plugin/marketplace.json']) {
  if (jsonVersion(rel) !== version) problems.push(`${rel}: versione ${jsonVersion(rel)} invece di ${version}`);
}
const actionDefault = /version:\n\s+description: [^\n]+\n\s+default: '([^']+)'/.exec(read('action.yml'))?.[1];
if (actionDefault !== version) problems.push(`action.yml: versione di default ${actionDefault} invece di ${version}`);

const DOCS = [
  'plugin/skills/scan/SKILL.md',
  'README.md',
  'README.it.md',
  'plugin/README.md',
  'docs/github-action.md',
  'docs/github-action.it.md',
  'docs/pubblicazione.md',
  'site/public/index.html',
  'site/public/it/index.html',
];
for (const rel of DOCS) {
  for (const m of read(rel).matchAll(/vibewarden[@#]v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/g)) {
    if (m[1] !== version) problems.push(`${rel}: "${m[0]}" invece della versione ${version}`);
  }
}

const PLACEHOLDERS = [
  [/<utente-github>|&lt;utente-github&gt;/, 'utente GitHub non impostato (npm run configure -- --github-user <nome>)'],
  [/__NOME_TITOLARE__|__EMAIL_CONTATTO__/, 'titolare o email della privacy non impostati (--owner-name, --contact-email)'],
];
for (const rel of [...DOCS, 'package.json', 'site/public/bot.html', 'site/public/it/bot.html', 'site/public/privacy.html', 'site/public/it/privacy.html']) {
  for (const [re, message] of PLACEHOLDERS) if (re.test(read(rel))) problems.push(`${rel}: ${message}`);
}
// Lemon Squeezy: tutto o niente. Senza, si lancia con Pro "in arrivo"; a metà, chi compra non potrebbe attivare.
const config = read('src/pro/config.ts');
const index = read('site/public/index.html');
const lemon = {
  'store ID (--store-id)': !/storeId: 0\b/.test(config),
  'product ID (--product-id)': !/productIds: \[\s*\]/.test(config),
  'link di acquisto (--checkout-url)': !/href="#(?:prezzi|pricing)" data-checkout/.test(index),
};
const missing = Object.keys(lemon).filter((k) => !lemon[k]);
const buyVisible = !/data-pro="buy" hidden/.test(index);
const waitlistVisible = !/<form data-pro="waitlist"[^>]*\shidden[\s>]/.test(index);
const warnings = [];
if (missing.length === 0) {
  if (!buyVisible || waitlistVisible) {
    problems.push('site/public/index.html: Lemon Squeezy è configurato ma la landing non mostra "Acquista Pro" (riesegui configure --checkout-url)');
  }
} else if (missing.length === Object.keys(lemon).length) {
  warnings.push('Lemon Squeezy non configurato: Pro non è acquistabile e la landing mostra "Pro in arrivo" con la lista d\'attesa.');
  if (buyVisible || !waitlistVisible) {
    problems.push('site/public/index.html: senza Lemon Squeezy deve essere visibile la lista d\'attesa, non "Acquista Pro"');
  }
} else {
  problems.push(`Lemon Squeezy configurato solo in parte, manca: ${missing.join(', ')}. Chi compra non riuscirebbe ad attivare la licenza.`);
}
for (const w of warnings) console.warn(`Avviso: ${w}`);

if (problems.length > 0) {
  console.error(`Pubblicazione bloccata, ${problems.length} cose da sistemare:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Tutto pronto per pubblicare la versione ${version}.`);
