// Inglese (lingua principale dalla 0.3.0) e italiano; report con il marchio di chi lo consegna (Pro).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allRules, getRule } from '../src/core/catalog.ts';
import { makeFinding } from '../src/core/finding.ts';
import { detectLang, parseLang, setLang } from '../src/core/i18n.ts';
import { loadBrand, renderHtmlReport } from '../src/pro/html-report.ts';
import { renderFixPrompts, renderPrompt, templateNameFor } from '../src/report/fix-prompts.ts';
import { renderTerminal } from '../src/report/terminal.ts';
import type { ScanResult } from '../src/scan.ts';

afterEach(() => setLang('it'));

const result = (findings = [makeFinding('SEC001', { file: 'a.ts', line: 3, evidence: 'x', secret: { type: 'Anthropic API key', masked: 'sk-ant-…a3F9', fingerprint: 'f' } })]): ScanResult => ({
  projectName: 'demo',
  score: 40,
  findings,
  warnings: [],
  filesScanned: 3,
  filesSkipped: 0,
  gitHistoryScanned: false,
  durationMs: 500,
});

describe('scelta della lingua', () => {
  it('riconosce i formati comuni', () => {
    expect(parseLang('it_IT.UTF-8')).toBe('it');
    expect(parseLang('it-IT')).toBe('it');
    expect(parseLang('en_US.UTF-8')).toBe('en');
    expect(parseLang('C.UTF-8')).toBeNull();
    expect(parseLang('')).toBeNull();
  });
  it('--lang vince su tutto, poi VIBEWARDEN_LANG, poi la locale', () => {
    expect(detectLang('en', { LANG: 'it_IT.UTF-8' })).toBe('en');
    expect(detectLang(undefined, { VIBEWARDEN_LANG: 'it', LANG: 'en_US.UTF-8' })).toBe('it');
    expect(detectLang(undefined, { LANG: 'it_IT.UTF-8' })).toBe('it');
    expect(detectLang(undefined, { LC_ALL: 'de_DE.UTF-8', LANG: 'it_IT.UTF-8' })).toBe('en');
  });
});

describe('inglese', () => {
  it('ogni regola ha titolo e spiegazione in inglese, diversi dall\'italiano', () => {
    setLang('it');
    const it = new Map(allRules().map((r) => [r.id, r.title]));
    setLang('en');
    for (const r of allRules()) {
      expect(r.title, r.id).not.toBe(it.get(r.id));
      const sentences = r.risk.split(/[.!?](?:\s|$)/).filter((s) => s.trim()).length;
      expect(sentences, r.id).toBeGreaterThanOrEqual(2);
      expect(sentences, r.id).toBeLessThanOrEqual(3);
    }
    expect(getRule('SEC001').title).toBe('Anthropic API key in the code');
  });

  it('ogni regola ha un modello di prompt inglese, senza segnaposto rimasti', () => {
    setLang('en');
    for (const rule of allRules()) {
      expect(() => readFileSync(new URL(`../templates/fix/en/${templateNameFor(rule.id)}.md`, import.meta.url)), rule.id).not.toThrow();
      const f = makeFinding(rule.id, { file: 'src/a.ts', line: 1, evidence: 'x', secret: { type: 't', masked: 'm…1234', fingerprint: 'x' }, commit: 'abc1234' });
      const prompt = renderPrompt(f);
      expect(prompt, rule.id).not.toMatch(/\{\{\w+\}\}/);
      expect(prompt, rule.id).toContain('Do not print');
      expect(prompt, rule.id).not.toContain('Fai così');
    }
  });

  it('terminale e fix-prompts.md in inglese', () => {
    setLang('en');
    const r = result();
    const text = renderTerminal(r, { color: false, version: '9.9.9', promptsPath: 'fix-prompts.md' });
    expect(text).toContain('Score: 40/100');
    expect(text).toContain(' CRITICAL ');
    expect(text).toContain('Summary: 1 critical');
    expect(text).toContain('Anthropic API key in the code');
    expect(text).not.toMatch(/Punteggio|Riepilogo/);
    expect(renderFixPrompts(r, '9.9.9')).toContain('# Fix prompts: demo');
  });

  it('istruzioni per rigenerare la chiave nella lingua giusta', () => {
    const f = () => makeFinding('SEC009', { file: 'a.ts', evidence: 'x', secret: { type: 'Groq API key', masked: 'gsk_…1', fingerprint: 'f' } });
    setLang('en');
    expect(renderPrompt(f())).toContain('on console.groq.com, under API Keys');
    setLang('it');
    expect(renderPrompt(f())).toContain('su console.groq.com, nella sezione API Keys');
  });
});

describe('aiuto del programma', () => {
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, [path.join(import.meta.dirname, '../src/cli.ts'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, LANG: 'it_IT.UTF-8', LC_ALL: '' },
    });
  it('--lang en e --lang it', () => {
    expect(cli('help', '--lang', 'en')).toContain('finds security problems in apps built with AI');
    expect(cli('--lang=it', 'help')).toContain('trova i problemi di sicurezza');
  });
  it('senza --lang segue la lingua del computer', () => {
    expect(cli('help')).toContain('Opzioni di scan');
  });
});

describe('report con il marchio (Pro)', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('nome, cliente e logo al posto di VibeWarden', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'vw-brand-'));
    const logo = path.join(dir, 'logo.svg');
    writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    setLang('en');
    const brand = loadBrand({ name: 'Rossi Studio', client: 'Pizzeria Mario', logoFile: logo });
    const html = renderHtmlReport(result(), '9.9.9', brand);
    expect(html).toContain('<title>Rossi Studio · demo</title>');
    expect(html).toContain('Prepared for Pizzeria Mario');
    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain("img-src data:");
    expect(html).toContain('Report prepared by Rossi Studio');
    expect(html).not.toContain('https://vibewarden.pages.dev');
  });

  it('senza marchio resta il report standard, in italiano se la lingua è l\'italiano', () => {
    setLang('it');
    const html = renderHtmlReport(result(), '9.9.9');
    expect(html).toContain('<html lang="it">');
    expect(html).toContain('Report di sicurezza: demo');
    expect(html).toContain('vibewarden.pages.dev');
  });

  it('logo: solo immagini e al massimo 200 KB', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'vw-brand-'));
    const big = path.join(dir, 'big.png');
    writeFileSync(big, Buffer.alloc(300 * 1024));
    expect(() => loadBrand({ logoFile: path.join(dir, 'logo.exe') })).toThrow();
    expect(() => loadBrand({ logoFile: big })).toThrow(/200 KB/);
    expect(() => loadBrand({ logoFile: path.join(dir, 'manca.png') })).toThrow();
  });

  it('il nome del marchio viene sempre messo in sicurezza (escape)', () => {
    const html = renderHtmlReport(result(), '9.9.9', loadBrand({ name: '<script>alert(1)</script>' }));
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
