import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allRules } from '../src/core/catalog.ts';
import { makeFinding } from '../src/core/finding.ts';
import { computeScore } from '../src/core/score.ts';
import type { Finding } from '../src/core/types.ts';
import { renderHtmlReport } from '../src/pro/html-report.ts';
import { buildSarif } from '../src/pro/sarif.ts';
import { renderPrompt, templateNameFor } from '../src/report/fix-prompts.ts';
import type { ScanResult } from '../src/scan.ts';

const f = (ruleId: string, extra: Partial<Finding> = {}): Finding => ({
  ...makeFinding(ruleId, { file: 'src/a.ts', line: 1, evidence: 'x' }),
  ...extra,
});
const result = (findings: Finding[]): ScanResult => ({
  projectName: 'p',
  score: computeScore(findings),
  findings,
  warnings: [],
  filesScanned: 1,
  filesSkipped: 0,
  gitHistoryScanned: false,
  durationMs: 1,
});

describe('punteggio (esempi di docs/scoring.md)', () => {
  it.each([
    [[], 100],
    [[f('DBG002')], 99],
    [[f('ENV002'), f('ENV002', { file: 'b' })], 94],
    [[f('ENV001'), f('ENV002')], 84],
    [[f('SEC001')], 40],
    [[f('SEC001'), f('SEC003'), f('ENV001')], 28],
  ] as Array<[Finding[], number]>)('%#', (findings, expected) => {
    expect(computeScore(findings)).toBe(expected);
  });
  it('i finding "da verificare" pesano la metà', () => {
    expect(computeScore([f('API001')])).toBe(98);
  });
  it('mai sotto zero', () => {
    expect(computeScore(Array.from({ length: 30 }, (_, i) => f('ENV001', { file: String(i) })))).toBe(0);
  });
});

describe('catalogo e template', () => {
  it('ogni regola ha un template di correzione', () => {
    for (const rule of allRules()) {
      expect(() => readFileSync(new URL(`../templates/fix/${templateNameFor(rule.id)}.md`, import.meta.url)), rule.id).not.toThrow();
    }
  });
  it('ID unici, testi di rischio di 2-3 frasi', () => {
    const ids = allRules().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of allRules()) {
      const sentences = r.risk.split(/[.!?](?:\s|$)/).filter((s) => s.trim()).length;
      expect(sentences, r.id).toBeGreaterThanOrEqual(2);
      expect(sentences, r.id).toBeLessThanOrEqual(3);
    }
  });
  it('nessun prompt lascia segnaposto non compilati', () => {
    for (const rule of allRules()) {
      const prompt = renderPrompt(f(rule.id, { secret: { type: 't', masked: 'm…1234', fingerprint: 'x' }, commit: 'abc1234' }));
      expect(prompt, rule.id).not.toMatch(/\{\{\w+\}\}/);
      expect(prompt, rule.id).toContain('Non stampare');
    }
  });
  it('un estratto con ``` non rompe il blocco di codice del prompt', () => {
    const prompt = renderPrompt(f('COR003', { evidence: 'a ``` b' }));
    expect(prompt).toContain('````\na ``` b\n````');
  });
  it('docs/rules.md è aggiornato rispetto al catalogo (npm run docs:rules)', () => {
    const doc = readFileSync(new URL('../docs/rules.md', import.meta.url), 'utf8');
    for (const rule of allRules()) expect(doc, rule.id).toContain(`| ${rule.id} |`);
  });
});

describe('SARIF', () => {
  const sarif = buildSarif(result([f('SEC001'), f('DBG002', { line: undefined }), f('SEC001', { file: 'b.ts' })]), '1.2.3');
  const run = sarif.runs[0]!;
  it('struttura 2.1.0 con regole e indici coerenti', () => {
    expect(sarif.version).toBe('2.1.0');
    expect(run.tool.driver.rules.map((r) => r.id)).toEqual(['DBG002', 'SEC001']);
    for (const res of run.results) expect(run.tool.driver.rules[res.ruleIndex]?.id).toBe(res.ruleId);
  });
  it('livelli e security-severity', () => {
    expect(run.results.map((r) => r.level)).toEqual(['error', 'note', 'error']);
    expect(run.tool.driver.rules.find((r) => r.id === 'SEC001')?.properties['security-severity']).toBe('9.5');
  });
  it('regione solo se c\'è la riga, impronte uniche', () => {
    expect('region' in (run.results[1]!.locations[0]!.physicalLocation as object)).toBe(false);
    expect(new Set(run.results.map((r) => r.partialFingerprints['vibewarden/v1'])).size).toBe(3);
  });
});

describe('report HTML', () => {
  const html = renderHtmlReport(result([f('COR003', { file: 'x<script>.js', evidence: '"<img src=x onerror=alert(1)>"' })]), '1.0.0');
  it('tutto il testo dinamico passa dall\'escape', () => {
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('x<script>.js');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
  it('la CSP autorizza solo lo script incorporato, tramite hash', () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    const hash = /script-src 'sha256-([^']+)'/.exec(html)?.[1];
    expect(createHash('sha256').update(script).digest('base64')).toBe(hash);
    expect(html.match(/<script/g)).toHaveLength(1);
  });
});
