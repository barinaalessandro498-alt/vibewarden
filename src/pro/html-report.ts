import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { SEVERITY_IT, type Finding, type Severity } from '../core/types.ts';
import { HOMEPAGE } from '../core/util.ts';
import { renderPrompt } from '../report/fix-prompts.ts';
import { countBySeverity } from '../report/json.ts';
import type { ScanResult } from '../scan.ts';

// Script minimo (copia del prompt e filtro per gravità). La CSP permette solo questo script, tramite hash.
const SCRIPT = `document.addEventListener('click', function (e) {
  var copy = e.target.closest('[data-copy]');
  if (copy) {
    var pre = document.getElementById(copy.getAttribute('data-copy'));
    var done = function (label) { copy.textContent = label; setTimeout(function () { copy.textContent = 'Copia prompt'; }, 2500); };
    var select = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); done('Selezionato: premi Ctrl+C'); };
    if (navigator.clipboard) navigator.clipboard.writeText(pre.textContent).then(function () { done('Copiato'); }, select); else select();
  }
  var filter = e.target.closest('[data-filter]');
  if (filter) {
    var sev = filter.getAttribute('data-filter');
    document.querySelectorAll('.finding').forEach(function (el) { el.hidden = sev !== 'all' && el.getAttribute('data-sev') !== sev; });
    document.querySelectorAll('[data-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === filter)); });
  }
});`;

const SCRIPT_HASH = createHash('sha256').update(SCRIPT).digest('base64');

const CSS = `
:root { --bg:#f7f7f5; --card:#fff; --text:#1c1c1a; --muted:#5f5f5a; --border:#e3e2dd; --code:#f1f0ec;
  --critical:#b42318; --high:#c4320a; --medium:#a15c07; --low:#2e6b8a; --ok:#1a7f37; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root { --bg:#151514; --card:#1e1e1c; --text:#ecebe7; --muted:#a3a29c;
  --border:#33332f; --code:#262624; --critical:#f97066; --high:#fb8c5a; --medium:#f3b34c; --low:#7cc3e6; --ok:#4ac26b; color-scheme: dark; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
main { max-width: 920px; margin: 0 auto; padding: 32px 16px 64px; }
header h1 { font-size: 1.6rem; margin: 0 0 4px; }
.meta { color: var(--muted); margin: 0 0 24px; }
.summary { display:flex; flex-wrap:wrap; gap:16px; align-items:center; background:var(--card); border:1px solid var(--border); border-radius:12px; padding:20px; margin-bottom:20px; }
.score { font-size: 2.6rem; font-weight: 700; line-height: 1; }
.score small { font-size: 1rem; color: var(--muted); font-weight: 500; }
.verdict { font-weight: 600; }
.counts { display:flex; flex-wrap:wrap; gap:8px; margin-left:auto; }
.filters { display:flex; flex-wrap:wrap; gap:8px; margin: 0 0 16px; }
button { font: inherit; cursor: pointer; border:1px solid var(--border); background:var(--card); color:var(--text); border-radius:999px; padding:4px 12px; }
button[aria-pressed="true"] { background: var(--text); color: var(--bg); }
.badge { display:inline-block; border-radius:999px; padding:2px 10px; font-size:.8rem; font-weight:700; color:#fff; }
.critical { background: var(--critical); } .high { background: var(--high); } .medium { background: var(--medium); } .low { background: var(--low); }
.finding { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px 18px; margin-bottom:12px; }
.finding h2 { font-size:1.05rem; margin:8px 0 4px; }
.where { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size:.85rem; color:var(--muted); overflow-wrap:anywhere; }
.review { color: var(--medium); font-weight: 600; font-size: .85rem; margin-left: 6px; }
pre, code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .85rem; }
pre { background: var(--code); border-radius: 8px; padding: 10px 12px; overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
details { margin-top: 8px; } summary { cursor: pointer; font-weight: 600; }
.empty { color: var(--ok); font-weight: 600; }
footer { margin-top: 32px; color: var(--muted); font-size: .85rem; }
[hidden] { display: none !important; }
`;

const VERDICT = (score: number) => (score >= 80 ? 'buono' : score >= 50 ? 'da migliorare' : 'a rischio');
const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

export function renderHtmlReport(result: ScanResult, version: string): string {
  const counts = countBySeverity(result.findings);
  const date = new Date().toLocaleString('it-IT');
  const findings = result.findings.map((f, i) => renderFinding(f, i)).join('\n');
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${SCRIPT_HASH}'">
<meta name="referrer" content="no-referrer">
<title>VibeWarden · ${esc(result.projectName)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<h1>Report di sicurezza: ${esc(result.projectName)}</h1>
<p class="meta">VibeWarden ${esc(version)} · ${esc(date)} · ${result.filesScanned} file analizzati</p>
</header>
<section class="summary" aria-label="Riepilogo">
<div class="score">${result.score}<small>/100</small></div>
<div class="verdict">${VERDICT(result.score)}</div>
<div class="counts">${SEVERITIES.map((s) => `<span class="badge ${s}">${counts[s]} ${SEVERITY_IT[s]}</span>`).join('')}</div>
</section>
${result.warnings.map((w) => `<p class="meta">Avviso: ${esc(w.message)}</p>`).join('\n')}
${
  result.findings.length === 0
    ? '<p class="empty">Nessun problema trovato dai controlli eseguiti.</p>'
    : `<div class="filters" role="group" aria-label="Filtra per gravità">
<button type="button" data-filter="all" aria-pressed="true">Tutti (${result.findings.length})</button>
${SEVERITIES.filter((s) => counts[s] > 0).map((s) => `<button type="button" data-filter="${s}" aria-pressed="false">${SEVERITY_IT[s]} (${counts[s]})</button>`).join('\n')}
</div>
${findings}`
}
<footer>I segreti sono mostrati solo in forma mascherata. Questo report è stato generato sul tuo computer: nessun dato è stato inviato a VibeWarden. <a href="${esc(HOMEPAGE)}" rel="noreferrer">${esc(HOMEPAGE)}</a></footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

function renderFinding(f: Finding, index: number): string {
  const id = `prompt-${index + 1}`;
  const where = `${f.file}${f.line ? `:${f.line}` : ''}${f.commit ? ` (commit ${f.commit})` : ''}`;
  return `<article class="finding" data-sev="${f.severity}">
<span class="badge ${f.severity}">${SEVERITY_IT[f.severity]}</span>${f.needsReview ? '<span class="review">da verificare</span>' : ''}
<h2>${index + 1}. ${esc(f.title)} <code>${esc(f.ruleId)}</code></h2>
<div class="where">${esc(where)}</div>
${f.secret ? `<p>Segreto: <code>${esc(f.secret.masked)}</code> (${esc(f.secret.type)})</p>` : ''}
<pre>${esc(f.evidence)}</pre>
<p>${esc(f.risk)}</p>
<details>
<summary>Prompt di correzione per Claude Code o Cursor</summary>
<pre id="${id}">${esc(renderPrompt(f))}</pre>
<button type="button" data-copy="${id}">Copia prompt</button>
</details>
</article>`;
}

/** Tutto il testo dinamico (nomi di file, estratti) viene dal codice analizzato: sempre con escape. */
function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function writeHtmlReport(file: string, html: string): void {
  writeFileSync(file, html, 'utf8');
}
