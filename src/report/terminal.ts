import { styleText } from 'node:util';
import type { Finding, Severity } from '../core/types.ts';
import type { ScanResult } from '../scan.ts';
import { countBySeverity } from './json.ts';

type Style = Parameters<typeof styleText>[0];

interface TerminalOptions {
  color: boolean;
  version: string;
  reportPath?: string;
  promptsPath?: string;
  /** Altri file generati o azioni eseguite (report HTML, SARIF, commento PR). */
  extraOutputs?: string[];
  /** Riga informativa sulle funzioni Pro, mostrata solo senza licenza. */
  proHint?: string;
  /** Modalità hook pre-commit: niente punteggio, output minimo se è tutto a posto. */
  staged?: boolean;
}

const LABEL: Record<Severity, { text: string; style: Style }> = {
  critical: { text: ' CRITICA ', style: ['bgRed', 'white', 'bold'] },
  high: { text: ' ALTA ', style: ['red', 'bold'] },
  medium: { text: ' MEDIA ', style: ['yellow', 'bold'] },
  low: { text: ' BASSA ', style: ['cyan'] },
};

const PLURAL: Record<Severity, [string, string]> = {
  critical: ['critica', 'critiche'],
  high: ['alta', 'alte'],
  medium: ['media', 'medie'],
  low: ['bassa', 'basse'],
};

export function renderTerminal(result: ScanResult, opts: TerminalOptions): string {
  const c = (style: Style, text: string) => (opts.color ? styleText(style, text) : text);
  const out: string[] = [];
  const seconds = (result.durationMs / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 });

  if (opts.staged) {
    if (result.findings.length === 0) {
      const where = result.filesScanned === 1 ? 'nel file in stage' : `nei ${result.filesScanned} file in stage`;
      return `${c('green', `vibewarden: nessun segreto ${where}.`)}\n`;
    }
    out.push('', c('bold', `VibeWarden · controllo pre-commit su ${result.filesScanned} file in stage`), '');
    for (const f of result.findings) out.push(...renderFinding(f, c));
    for (const w of result.warnings) out.push(c('yellow', `Avviso: ${w.message}`));
    return `${out.join('\n')}\n`;
  }

  out.push('');
  const subject = result.target === 'url' ? 'sito' : 'progetto';
  const unit = result.target === 'url' ? 'richieste al sito' : 'file analizzati';
  out.push(
    `${c('bold', `VibeWarden ${opts.version}`)} · ${subject} ${c('bold', `"${result.projectName}"`)} · ` +
      `${result.filesScanned} ${unit} in ${seconds} s`,
  );
  out.push('');
  out.push(`Punteggio: ${scoreText(result.score, c)}`);
  out.push('');

  if (result.findings.length === 0) {
    out.push(c('green', 'Nessun problema trovato dai controlli eseguiti.'));
    out.push(c('dim', '(Non è una garanzia di sicurezza totale: alcuni problemi si vedono solo con altri strumenti.)'));
  }
  for (const f of result.findings) out.push(...renderFinding(f, c));

  const counts = countBySeverity(result.findings);
  const summary = (Object.keys(counts) as Severity[])
    .map((s) => `${counts[s]} ${PLURAL[s][counts[s] === 1 ? 0 : 1]}`)
    .join(' · ');
  out.push(`Riepilogo: ${summary}`);
  if (result.ignored) out.push(c('yellow', `${result.ignored} problemi esclusi con commenti vibewarden-ignore.`));

  for (const w of result.warnings) out.push(c('yellow', `Avviso: ${w.message}`));
  if (opts.reportPath) out.push(c('dim', `Report JSON: ${opts.reportPath}`));
  if (opts.promptsPath && result.findings.length > 0) {
    out.push(c('bold', `Prompt di correzione pronti da incollare in Claude Code o Cursor: ${opts.promptsPath}`));
  }
  for (const line of opts.extraOutputs ?? []) out.push(c('dim', line));
  if (opts.proHint) out.push(c('dim', opts.proHint));
  out.push('');
  return `${out.join('\n')}\n`;
}

function renderFinding(f: Finding, c: (style: Style, text: string) => string): string[] {
  const label = LABEL[f.severity];
  const where = `${f.file}${f.line ? `:${f.line}` : ''}${f.commit ? ` (commit ${f.commit})` : ''}`;
  const lines = [
    `${c(label.style, label.text)} ${c('dim', f.ruleId)} ${c('bold', f.title)}${f.needsReview ? c('yellow', ' [da verificare]') : ''}`,
    `   ${c('underline', where)}`,
  ];
  if (f.secret) lines.push(`   Segreto: ${f.secret.masked} (${f.secret.type})`);
  lines.push(`   ${c('dim', `> ${f.evidence}`)}`);
  lines.push(`   ${f.risk}`);
  lines.push('');
  return lines;
}

function scoreText(score: number, c: (style: Style, text: string) => string): string {
  const filled = Math.round(score / 5);
  const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
  if (score >= 80) return c(['green', 'bold'], `${score}/100 ${bar} buono`);
  if (score >= 50) return c(['yellow', 'bold'], `${score}/100 ${bar} da migliorare`);
  return c(['red', 'bold'], `${score}/100 ${bar} a rischio`);
}
