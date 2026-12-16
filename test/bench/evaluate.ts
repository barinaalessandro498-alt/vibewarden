import { runScan } from '../../src/scan.ts';
import { tempProject } from '../helpers.ts';
import type { BenchCase } from './corpus.ts';

export interface RuleStats {
  ruleId: string;
  truePositives: number;
  falseNegatives: number;
  falsePositives: number;
}

export interface BenchReport {
  cases: number;
  precision: number;
  recall: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  rules: RuleStats[];
  /** Casi sbagliati, con cosa mancava e cosa è stato segnalato in più. */
  mistakes: Array<{ name: string; file: string; missed: string[]; extra: string[] }>;
}

/** Scansiona il corpus come un vero progetto git e confronta i segreti trovati con quelli attesi. */
export async function evaluate(corpus: BenchCase[]): Promise<BenchReport> {
  const ignored = corpus.filter((c) => c.ignored).map((c) => c.file);
  const files: Record<string, string> = Object.fromEntries(corpus.map((c) => [c.file, `${c.content}\n`]));
  files['.gitignore'] = ['node_modules/', ...ignored].join('\n');
  const project = tempProject(files, { git: true });
  try {
    project.git('add', '-A');
    project.git('commit', '-q', '-m', 'corpus');
    const result = await runScan({ root: project.dir, history: false, offline: true, userAgent: 'bench', pro: false });
    const found = new Map<string, string[]>();
    for (const f of result.findings) {
      if (!f.ruleId.startsWith('SEC')) continue;
      found.set(f.file, [...(found.get(f.file) ?? []), f.ruleId]);
    }

    const stats = new Map<string, RuleStats>();
    const stat = (ruleId: string) => {
      let s = stats.get(ruleId);
      if (!s) stats.set(ruleId, (s = { ruleId, truePositives: 0, falseNegatives: 0, falsePositives: 0 }));
      return s;
    };
    const mistakes: BenchReport['mistakes'] = [];
    for (const c of corpus) {
      const remaining = [...(found.get(c.file) ?? [])];
      const missed: string[] = [];
      for (const id of c.expect) {
        const i = remaining.indexOf(id);
        if (i === -1) {
          missed.push(id);
          stat(id).falseNegatives++;
        } else {
          remaining.splice(i, 1);
          stat(id).truePositives++;
        }
      }
      for (const id of remaining) stat(id).falsePositives++;
      if (missed.length > 0 || remaining.length > 0) mistakes.push({ name: c.name, file: c.file, missed, extra: remaining });
    }

    const rules = [...stats.values()].sort((a, b) => a.ruleId.localeCompare(b.ruleId));
    const tp = rules.reduce((n, r) => n + r.truePositives, 0);
    const fp = rules.reduce((n, r) => n + r.falsePositives, 0);
    const fn = rules.reduce((n, r) => n + r.falseNegatives, 0);
    return {
      cases: corpus.length,
      precision: tp + fp === 0 ? 1 : tp / (tp + fp),
      recall: tp + fn === 0 ? 1 : tp / (tp + fn),
      truePositives: tp,
      falsePositives: fp,
      falseNegatives: fn,
      rules,
      mistakes,
    };
  } finally {
    project.cleanup();
  }
}

export function formatReport(r: BenchReport): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const out = [
    `Banco di prova dei segreti: ${r.cases} casi`,
    `Precisione ${pct(r.precision)} (falsi allarmi: ${r.falsePositives}) · Richiamo ${pct(r.recall)} (segreti mancati: ${r.falseNegatives})`,
    '',
    'Regola   trovati  mancati  falsi allarmi',
    ...r.rules.map((s) => `${s.ruleId.padEnd(8)} ${String(s.truePositives).padStart(7)}  ${String(s.falseNegatives).padStart(7)}  ${String(s.falsePositives).padStart(13)}`),
  ];
  if (r.mistakes.length > 0) {
    out.push('', 'Errori:');
    for (const m of r.mistakes) {
      const parts = [m.missed.length ? `mancano ${m.missed.join(', ')}` : '', m.extra.length ? `in più ${m.extra.join(', ')}` : ''].filter(Boolean);
      out.push(`- ${m.name} (${m.file}): ${parts.join('; ')}`);
    }
  }
  return out.join('\n');
}
