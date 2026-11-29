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

const DOCS = ['plugin/skills/scan/SKILL.md', 'README.md', 'plugin/README.md', 'docs/github-action.md', 'docs/pubblicazione.md', 'site/public/index.html'];
for (const rel of DOCS) {
  for (const m of read(rel).matchAll(/vibewarden@v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/g)) {
    if (m[1] !== version) problems.push(`${rel}: "${m[0]}" invece della versione ${version}`);
  }
}

const PLACEHOLDERS = [
  [/<utente-github>|&lt;utente-github&gt;/, 'utente GitHub non impostato (npm run configure -- --github-user <nome>)'],
  [/__NOME_TITOLARE__|__EMAIL_CONTATTO__/, 'titolare o email della privacy non impostati (--owner-name, --contact-email)'],
];
for (const rel of [...DOCS, 'package.json', 'site/public/bot.html', 'site/public/privacy.html']) {
  for (const [re, message] of PLACEHOLDERS) if (re.test(read(rel))) problems.push(`${rel}: ${message}`);
}
const config = read('src/pro/config.ts');
if (/storeId: 0\b/.test(config) || /productIds: \[\s*\]/.test(config)) {
  problems.push('src/pro/config.ts: store/product ID di Lemon Squeezy non impostati (--store-id, --product-id)');
}
if (/href="#prezzi" data-checkout/.test(read('site/public/index.html'))) {
  problems.push('site/public/index.html: link di acquisto non impostato (--checkout-url)');
}

if (problems.length > 0) {
  console.error(`Pubblicazione bloccata, ${problems.length} cose da sistemare:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Tutto pronto per pubblicare la versione ${version}.`);
