import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSarif } from '../src/pro/sarif.ts';
import { renderHtmlReport } from '../src/pro/html-report.ts';
import { renderFixPrompts } from '../src/report/fix-prompts.ts';
import { buildJsonReport } from '../src/report/json.ts';
import { runScan, type ScanResult } from '../src/scan.ts';
// @ts-expect-error: modulo JavaScript senza tipi
import { EXPECTED_ADVANCED, EXPECTED_FREE, generateDemo, SAFE_FILES } from '../scripts/demo.mjs';

let dir: string;
let secrets: Record<string, string>;
let free: ScanResult;

beforeAll(async () => {
  dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'vibewarden-demo-')), 'app');
  secrets = generateDemo(dir);
  free = await runScan({ root: dir, history: true, offline: true, userAgent: 't' });
});
afterAll(() => rmSync(path.dirname(dir), { recursive: true, force: true }));

const ruleSet = (r: ScanResult) => [...new Set(r.findings.map((f) => f.ruleId))].sort();

describe('demo vulnerabile, end to end', () => {
  it('senza licenza scattano tutte le regole attese, comprese le 7 avanzate', () => {
    expect(ruleSet(free)).toEqual([...EXPECTED_FREE, ...EXPECTED_ADVANCED].sort());
  });

  it('i file scritti correttamente non producono finding', () => {
    const noisy = free.findings.filter((f) => SAFE_FILES.includes(f.file));
    expect(noisy).toEqual([]);
  });

  it('la chiave nel .env.local ignorato non viene segnalata, la variabile pubblica sì', () => {
    const local = free.findings.filter((f) => f.file === '.env.local').map((f) => f.ruleId);
    expect(local).toEqual(['SEC010']);
  });

  it('il token rimosso viene trovato nella cronologia, con il commit', () => {
    const history = free.findings.find((f) => f.ruleId === 'SEC020');
    expect(history?.file).toBe('src/old-config.ts');
    expect(history?.commit).toMatch(/^[0-9a-f]{7,}$/);
    expect(free.gitHistoryScanned).toBe(true);
  });

  it('punteggio a rischio (ci sono critici)', () => {
    expect(free.score).toBeLessThanOrEqual(40);
  });

  it('nessun segreto in chiaro in JSON, fix-prompts, SARIF e HTML', () => {
    const outputs = [
      JSON.stringify(buildJsonReport(free, '0.0.0')),
      renderFixPrompts(free, '0.0.0'),
      JSON.stringify(buildSarif(free, '0.0.0')),
      renderHtmlReport(free, '0.0.0'),
    ].join('\n');
    for (const [name, value] of Object.entries(secrets)) {
      if (name === 'anon') continue; // pubblica per design, non è nei finding comunque
      for (const piece of value.split('\n')) {
        expect(outputs.includes(piece.slice(8, 28)), `${name} trapelato`).toBe(false);
      }
    }
  });

  it('fix-prompts: un prompt per finding, numerati come nel report', () => {
    const text = renderFixPrompts(free, '0.0.0');
    const sections = text.match(/^## \d+\./gm) ?? [];
    expect(sections).toHaveLength(free.findings.length);
    expect(text).toContain('## 1. [CRITICA]');
    expect(text).not.toMatch(/\{\{\w+\}\}/); // nessun segnaposto rimasto
  });
});
