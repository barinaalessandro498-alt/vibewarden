import { makeFinding } from '../../core/finding.ts';
import type { Finding, ScanFile } from '../../core/types.ts';
import { readText } from '../../core/walker.ts';
import { evidenceFor } from '../../rules/secrets/detect.ts';
import { isPublic, normalizeTable, QUALIFIED, type SupabaseModel } from '../../rules/supabase.ts';

const OWNER_COLUMN = /\b(user_id|owner_id|author_id|created_by|profile_id)\b/;
const AUTH_CHECK = /\bauth\.uid\s*\(\s*\)|\bauth\.jwt\s*\(\s*\)/i;
const BUCKET_INSERT = /\binsert\s+into\s+storage\.buckets\b([^;]{0,1000})/gi;
const BUCKET_ID = /values\s*\(\s*'([^'\n]{1,100})'/i;
const FUNCTION_START = new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?function\s+(${QUALIFIED})\s*\(`, 'gi');
const NEXT_CREATE = /\bcreate\s/gi;
const SECURITY_DEFINER = /\bsecurity\s+definer\b/i;
const SEARCH_PATH = /\bset\s+search_path\b/i;
const VIEW = new RegExp(
  String.raw`\bcreate\s+(?:or\s+replace\s+)?(materialized\s+)?view\s+(?:if\s+not\s+exists\s+)?(${QUALIFIED})([^;]{0,400}?)\bas\b`,
  'gi',
);
const SECURITY_INVOKER = /security_invoker\s*=\s*(?:true|on|1)\b/i;
const CONFIG_TOML = /(?:^|\/)supabase\/config\.toml$/;
const BUCKET_SECTION = /^\s*\[storage\.buckets\.([\w-]{1,100})\]/;
const TOML_SECTION = /^\s*\[/;
const PUBLIC_TRUE = /^\s*public\s*=\s*true\b/;
const MAX_FUNCTION_SCAN = 8_000;

/** Regole Pro: richiedono il modello delle migrazioni costruito da buildSupabaseModel. */
export function checkSupabaseAdvanced(model: SupabaseModel | null, files: ScanFile[]): Finding[] {
  if (!model) return [];
  return [...ownerPolicies(model), ...publicBuckets(model, files), ...definerFunctions(model), ...rlsBypassViews(model)];
}

/** SUP101: c'è una colonna proprietario, la RLS è attiva, ma nessuna policy usa auth.uid(). */
function ownerPolicies(model: SupabaseModel): Finding[] {
  const findings: Finding[] = [];
  for (const [name, t] of model.tables) {
    const column = OWNER_COLUMN.exec(t.columns)?.[1];
    if (!t.created || !t.rls || !isPublic(name) || !column) continue;
    const policies = model.policies.filter((p) => p.table === name);
    // Nessuna policy = nessun accesso via API: è sicuro, non va segnalato.
    if (policies.length === 0 || policies.some((p) => AUTH_CHECK.test(p.body))) continue;
    findings.push(makeFinding('SUP101', { file: t.file, line: t.line, evidence: t.evidence, details: { table: name, column } }));
  }
  return findings;
}

/** SUP102: bucket di Storage pubblici, da migrazione SQL o da supabase/config.toml. */
function publicBuckets(model: SupabaseModel, files: ScanFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const src of model.sources) {
    for (const m of src.sql.matchAll(BUCKET_INSERT)) {
      const body = m[1] ?? '';
      if (!/\bpublic\b/i.test(body) || !/\btrue\b/i.test(body)) continue;
      const line = src.lineOf(m.index ?? 0);
      findings.push(
        makeFinding('SUP102', {
          file: src.file,
          line,
          evidence: src.evidenceAt(line),
          details: { bucket: BUCKET_ID.exec(body)?.[1] ?? 'indicato' },
        }),
      );
    }
  }
  for (const file of files) {
    if (!file.exposed || !CONFIG_TOML.test(file.path)) continue;
    const lines = (readText(file.absPath, file.size) ?? '').split(/\r?\n/);
    let bucket: string | null = null;
    lines.forEach((line, i) => {
      const section = BUCKET_SECTION.exec(line);
      if (section) bucket = section[1] ?? null;
      else if (TOML_SECTION.test(line)) bucket = null;
      else if (bucket && PUBLIC_TRUE.test(line)) {
        findings.push(
          makeFinding('SUP102', { file: file.path, line: i + 1, evidence: evidenceFor(line, false), details: { bucket } }),
        );
      }
    });
  }
  return findings;
}

/** SUP103: funzioni security definer senza search_path fisso. */
function definerFunctions(model: SupabaseModel): Finding[] {
  const findings: Finding[] = [];
  for (const src of model.sources) {
    for (const m of src.sql.matchAll(FUNCTION_START)) {
      const start = m.index ?? 0;
      NEXT_CREATE.lastIndex = start + 6;
      const next = NEXT_CREATE.exec(src.sql);
      const segment = src.sql.slice(start, Math.min(next?.index ?? src.sql.length, start + MAX_FUNCTION_SCAN));
      if (!SECURITY_DEFINER.test(segment) || SEARCH_PATH.test(segment)) continue;
      const line = src.lineOf(start);
      findings.push(
        makeFinding('SUP103', {
          file: src.file,
          line,
          evidence: src.evidenceAt(line),
          details: { function: normalizeTable(m[1] ?? '') },
        }),
      );
    }
  }
  return findings;
}

/** SUP104: viste nello schema public che leggono con i permessi del proprietario (ignorano la RLS). */
function rlsBypassViews(model: SupabaseModel): Finding[] {
  const findings: Finding[] = [];
  for (const src of model.sources) {
    for (const m of src.sql.matchAll(VIEW)) {
      const name = normalizeTable(m[2] ?? '');
      const materialized = Boolean(m[1]);
      if (!isPublic(name) || (!materialized && SECURITY_INVOKER.test(m[3] ?? ''))) continue;
      const line = src.lineOf(m.index ?? 0);
      findings.push(
        makeFinding('SUP104', {
          file: src.file,
          line,
          evidence: src.evidenceAt(line),
          details: { view: name, kind: materialized ? 'vista materializzata' : 'vista' },
        }),
      );
    }
  }
  return findings;
}
