#!/usr/bin/env node
// Prova il pacchetto COMPILATO (dist/) come lo usa un utente, con un processo Node separato.
// Serve sulle versioni di Node dove Vitest non gira (Vite 8 richiede Node >= 22.12), come la 22.0.0.
// Uso: npm run build && npm run smoke
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPECTED_ADVANCED, EXPECTED_FREE, generateDemo } from './demo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'dist', 'cli.js');
const version = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const fail = (message) => {
  console.error(`SMOKE FALLITO su Node ${process.version}: ${message}`);
  process.exit(1);
};

const v = run(['--version']);
if (v.status !== 0 || v.stdout.trim() !== version) fail(`--version ha risposto "${v.stdout.trim()}" (${v.status}), atteso ${version}\n${v.stderr}`);
if (run(['help']).status !== 0) fail('help non funziona');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'vibewarden-smoke-'));
try {
  const dir = path.join(tmp, 'app');
  generateDemo(dir);
  const res = run(['scan', dir, '--offline', '--json', '--no-report', '--no-prompts']);
  if (res.status !== 1) fail(`scan è uscito con ${res.status}, atteso 1 (problemi trovati)\n${res.stderr}`);
  const report = JSON.parse(res.stdout);
  const found = [...new Set(report.findings.map((f) => f.ruleId))].sort();
  const expected = [...EXPECTED_FREE, ...EXPECTED_ADVANCED].sort();
  if (JSON.stringify(found) !== JSON.stringify(expected)) {
    fail(`regole diverse da quelle attese\n  trovate: ${found.join(' ')}\n  attese:  ${expected.join(' ')}`);
  }
  console.log(`Smoke OK su Node ${process.version}: ${report.findings.length} problemi trovati, tutte le ${expected.length} regole attese.`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
