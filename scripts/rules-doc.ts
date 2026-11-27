// Genera docs/rules.md dal catalogo delle regole: `npm run docs:rules`.
import { writeFileSync } from 'node:fs';
import { allRules } from '../src/core/catalog.ts';
import { SEVERITY_IT, type Category } from '../src/core/types.ts';

const CATEGORY: Record<Category, string> = {
  secrets: 'Segreti',
  config: 'File .env',
  debug: 'File di debug e dati',
  cors: 'CORS',
  deps: 'Dipendenze',
  supabase: 'Supabase',
  firebase: 'Firebase',
  api: 'API',
  web: 'Sito (`scan-url`)',
};

const rules = allRules();
const out = [
  '# Regole di VibeWarden',
  '',
  '<!-- File generato da `npm run docs:rules`: non modificarlo a mano. -->',
  '',
  `VibeWarden controlla ${rules.length} problemi, ${rules.filter((r) => !r.pro).length} nella versione gratuita e ${rules.filter((r) => r.pro).length} con Pro.`,
  'Le regole "da verificare" sono euristiche: il prompt di correzione chiede prima all\'AI di confermare che il problema esista davvero.',
  '',
  'Gravità: **critica** (da correggere subito), **alta**, **media**, **bassa**. Il punteggio è spiegato in [scoring.md](scoring.md).',
  '',
];
for (const [category, title] of Object.entries(CATEGORY)) {
  const group = rules.filter((r) => r.category === category);
  if (group.length === 0) continue;
  out.push(`## ${title}`, '', '| ID | Problema | Gravità | Piano | Cosa può fare un malintenzionato |', '|---|---|---|---|---|');
  for (const r of group) {
    const title = `${r.title}${r.needsReview ? ' _(da verificare)_' : ''}`;
    out.push(`| ${r.id} | ${title} | ${SEVERITY_IT[r.severity]} | ${r.pro ? 'Pro' : 'Free'} | ${r.risk.replace(/\|/g, '\\|')} |`);
  }
  out.push('');
}
writeFileSync(new URL('../docs/rules.md', import.meta.url), out.join('\n'), 'utf8');
console.log(`docs/rules.md aggiornato (${rules.length} regole).`);
