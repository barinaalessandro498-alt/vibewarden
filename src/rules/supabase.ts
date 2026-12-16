import { tr } from '../core/i18n.ts';
import { makeFinding } from '../core/finding.ts';
import { makeLineLocator } from '../core/text.ts';
import type { Finding, ProjectContext, ScanFile } from '../core/types.ts';
import { readText } from '../core/walker.ts';
import { evidenceFor } from './secrets/detect.ts';

const SQL_FILE = /\.sql$/i;
const IDENT = String.raw`(?:"[^"\n]{1,63}"|[A-Za-z_][\w$]{0,62})`;
export const QUALIFIED = String.raw`${IDENT}(?:\s*\.\s*${IDENT})?`;
const CREATE_TABLE = new RegExp(
  String.raw`\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(${QUALIFIED})`,
  'gi',
);
const RLS_TOGGLE = new RegExp(
  String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${QUALIFIED})\s+(enable|disable)\s+row\s+level\s+security`,
  'gi',
);
const CREATE_POLICY = new RegExp(
  String.raw`\bcreate\s+policy\s+(?:"[^"\n]{1,200}"|[\w$]{1,63})\s+on\s+(${QUALIFIED})([^;]{0,4000})`,
  'gi',
);
const POLICY_COMMAND = /\bfor\s+(all|select|insert|update|delete)\b/i;
const USING_TRUE = /\busing\s*\(\s*true\s*\)/i;
const CHECK_TRUE = /\bwith\s+check\s*\(\s*true\s*\)/i;
const MAX_TABLE_BODY = 20_000;
const COMMAND_IT: Record<string, string> = {
  all: 'qualsiasi operazione',
  insert: 'l\'inserimento',
  update: 'la modifica',
  delete: 'la cancellazione',
};
const COMMAND_EN: Record<string, string> = { all: 'any operation', insert: 'inserts', update: 'updates', delete: 'deletes' };

export interface SupabaseTable {
  created: boolean;
  file: string;
  line: number;
  evidence: string;
  rls: boolean;
  /** Testo (minuscolo) della definizione delle colonne. */
  columns: string;
}

export interface SupabasePolicy {
  table: string;
  command: string;
  body: string;
  file: string;
  line: number;
  evidence: string;
}

export interface SqlSource {
  file: string;
  /** SQL con i commenti sostituiti da spazi (posizioni e righe invariate). */
  sql: string;
  lineOf: (index: number) => number;
  evidenceAt: (line: number) => string;
}

export interface SupabaseModel {
  tables: Map<string, SupabaseTable>;
  policies: SupabasePolicy[];
  sources: SqlSource[];
}

/**
 * Analizza una sola volta tutte le migrazioni, in ordine di nome file (le migrazioni Supabase
 * iniziano con un timestamp), seguendo creazione delle tabelle, stato RLS e policy.
 */
export function buildSupabaseModel(files: ScanFile[], ctx: ProjectContext): SupabaseModel | null {
  if (!ctx.usesSupabase) return null;
  const tables = new Map<string, SupabaseTable>();
  const policies: SupabasePolicy[] = [];
  const sources: SqlSource[] = [];
  const sqlFiles = files.filter((f) => f.exposed && SQL_FILE.test(f.path)).sort((a, b) => a.path.localeCompare(b.path));

  for (const file of sqlFiles) {
    const raw = readText(file.absPath, file.size);
    if (raw === null) continue;
    const sql = stripSqlComments(raw);
    const lineOf = makeLineLocator(sql);
    const rawLines = raw.split(/\r?\n/);
    const evidenceAt = (line: number) => evidenceFor(rawLines[line - 1] ?? '', false);
    sources.push({ file: file.path, sql, lineOf, evidenceAt });
    const events: Array<{ index: number; apply: () => void }> = [];

    for (const m of sql.matchAll(CREATE_TABLE)) {
      const index = m.index ?? 0;
      const name = normalizeTable(m[1] ?? '');
      const line = lineOf(index);
      const columns = tableBody(sql, index + m[0].length).toLowerCase();
      events.push({
        index,
        apply: () => {
          if (!tables.get(name)?.created) {
            tables.set(name, { created: true, file: file.path, line, evidence: evidenceAt(line), rls: false, columns });
          }
        },
      });
    }
    for (const m of sql.matchAll(RLS_TOGGLE)) {
      const name = normalizeTable(m[1] ?? '');
      const enable = (m[2] ?? '').toLowerCase() === 'enable';
      events.push({
        index: m.index ?? 0,
        apply: () => {
          const state = tables.get(name);
          if (state) state.rls = enable;
          else tables.set(name, { created: false, file: file.path, line: 0, evidence: '', rls: enable, columns: '' });
        },
      });
    }
    for (const m of sql.matchAll(CREATE_POLICY)) {
      const body = m[2] ?? '';
      const line = lineOf(m.index ?? 0);
      policies.push({
        table: normalizeTable(m[1] ?? ''),
        command: (POLICY_COMMAND.exec(body)?.[1] ?? 'all').toLowerCase(),
        body,
        file: file.path,
        line,
        evidence: evidenceAt(line),
      });
    }
    events.sort((a, b) => a.index - b.index).forEach((e) => e.apply());
  }
  return { tables, policies, sources };
}

export function checkSupabaseMigrations(model: SupabaseModel | null): Finding[] {
  if (!model) return [];
  const findings: Finding[] = [];
  for (const p of model.policies) {
    if (p.command === 'select' || !(USING_TRUE.test(p.body) || CHECK_TRUE.test(p.body))) continue;
    findings.push(
      makeFinding('SUP002', {
        file: p.file,
        line: p.line,
        evidence: p.evidence,
        details: { table: p.table, command: tr(COMMAND_EN[p.command] ?? p.command, COMMAND_IT[p.command] ?? p.command) },
      }),
    );
  }
  for (const [name, t] of model.tables) {
    // Solo lo schema public è esposto dalle API di Supabase per default.
    if (!t.created || t.rls || !isPublic(name)) continue;
    findings.push(makeFinding('SUP001', { file: t.file, line: t.line, evidence: t.evidence, details: { table: name } }));
  }
  return findings;
}

export function isPublic(qualifiedName: string): boolean {
  return qualifiedName.startsWith('public.');
}

const USE_CLIENT = /^\s*(?:\/\/[^\n]*\n\s*)*['"]use client['"]/;
const CLIENT_EXT = /\.(?:vue|svelte)$/;
const SCRIPT_EXT = /\.[cm]?[jt]sx?$/;
const SERVER_PATH = /(?:^|\/)(?:server|api|functions|supabase|scripts?)\/|\.server\.|(?:^|\/)\+(?:page|layout)\.server\./;
const SERVICE_ROLE_REF = /SERVICE_ROLE|service_role|serviceRole|\bauth\.admin\./;

/** File che finiscono nel browser: 'use client', componenti Vue/Svelte, sorgenti di un progetto Vite. */
export function isClientFile(file: ScanFile, content: string, ctx: ProjectContext): boolean {
  if (SERVER_PATH.test(file.path)) return false;
  if (CLIENT_EXT.test(file.path)) return true;
  if (!SCRIPT_EXT.test(file.path)) return false;
  if (USE_CLIENT.test(content.slice(0, 2000))) return true;
  return ctx.viteProject && file.path.startsWith('src/');
}

export function checkSupabaseClient(file: ScanFile, lines: string[], content: string, ctx: ProjectContext): Finding[] {
  if (!file.exposed || !SERVICE_ROLE_REF.test(content) || !isClientFile(file, content, ctx)) return [];
  const index = lines.findIndex((l) => SERVICE_ROLE_REF.test(l));
  if (index === -1) return [];
  return [makeFinding('SUP003', { file: file.path, line: index + 1, evidence: evidenceFor(lines[index] ?? '', false) })];
}

export function normalizeTable(raw: string): string {
  const parts = raw.split('.').map((p) => {
    const t = p.trim();
    return t.startsWith('"') ? t.slice(1, -1) : t.toLowerCase();
  });
  return parts.length === 1 ? `public.${parts[0]}` : parts.join('.');
}

/** Contenuto tra le parentesi di "create table x ( ... )", con limite di lunghezza. */
function tableBody(sql: string, from: number): string {
  let i = from;
  while (i < sql.length && /\s/.test(sql[i] ?? '')) i++;
  if (sql[i] !== '(') return '';
  let depth = 0;
  const end = Math.min(sql.length, i + MAX_TABLE_BODY);
  for (let j = i; j < end; j++) {
    const ch = sql[j];
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return sql.slice(i + 1, j);
  }
  return sql.slice(i + 1, end);
}

const COMMENT_START = /--|\/\*/g;

/** Sostituisce i commenti con spazi (mantenendo gli a capo), in tempo lineare. */
function stripSqlComments(sql: string): string {
  let out = '';
  let last = 0;
  COMMENT_START.lastIndex = 0;
  for (let m = COMMENT_START.exec(sql); m; m = COMMENT_START.exec(sql)) {
    const start = m.index;
    const isLine = m[0] === '--';
    const end = isLine ? sql.indexOf('\n', start) : sql.indexOf('*/', start + 2);
    const stop = end === -1 ? sql.length : isLine ? end : end + 2;
    out += sql.slice(last, start) + sql.slice(start, stop).replace(/[^\n]/g, ' ');
    last = stop;
    COMMENT_START.lastIndex = stop;
  }
  return out + sql.slice(last);
}
