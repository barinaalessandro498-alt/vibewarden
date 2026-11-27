import path from 'node:path';
import { makeFinding } from '../core/finding.ts';
import { LIMITS } from '../core/limits.ts';
import type { Finding, ScanFile } from '../core/types.ts';

const DUMP_EXT = /\.(?:sql|dump)$/i;
const DB_FILE = /\.(?:sqlite3?|db)$/i;
const DUMP_MARKER = /pg_dump|mysqldump|-- Dumped (?:from|by)|-- MySQL dump|PostgreSQL database dump/i;
// Migrazioni e seed contengono SQL per design: non sono dump.
const SCHEMA_PATH = /(?:^|\/)(?:migrations?|seeds?|seeders)\//i;
const SEED_FILE = /(?:^|\/)seed[\w.-]*\.sql$/i;
const INSERT_LINE = /^\s*INSERT INTO\b/gim;
const MIN_INSERTS_FOR_DUMP = 20;
const DEBUG_NAME =
  /^(?:(?:npm|yarn|pnpm|lerna)-(?:debug|error)\.log(?:\.\d+)?|debug\.log|error_log|phpinfo\.php|info\.php)$/i;
const LOG_EXT = /\.log$/i;
const PUBLIC_MAP = /(?:^|\/)(?:public|static|www|wwwroot)\/(?:[^/]+\/)*[^/]+\.map$/i;

/** Controlli basati solo sul nome: funzionano anche su file binari o troppo grandi. */
export function checkDebugByName(file: ScanFile): Finding[] {
  if (!file.exposed) return [];
  const base = path.posix.basename(file.path);
  if (DB_FILE.test(base)) {
    return [makeFinding('DBG001', { file: file.path, evidence: 'File di database nel progetto.' })];
  }
  if (DUMP_EXT.test(base) && file.size > LIMITS.maxFileBytes && !isSchemaFile(file.path)) {
    return [makeFinding('DBG001', { file: file.path, evidence: 'File SQL molto grande (probabile dump).' })];
  }
  if (DEBUG_NAME.test(base) || LOG_EXT.test(base)) {
    return [makeFinding('DBG002', { file: file.path, evidence: 'File di log o di debug.' })];
  }
  if (PUBLIC_MAP.test(file.path)) {
    return [makeFinding('DBG003', { file: file.path, evidence: 'Source map in una cartella servita pubblicamente.' })];
  }
  return [];
}

export function checkDebugContent(file: ScanFile, content: string): Finding[] {
  if (!file.exposed || !DUMP_EXT.test(file.path) || isSchemaFile(file.path)) return [];
  const inserts = content.match(INSERT_LINE)?.length ?? 0;
  if (!DUMP_MARKER.test(content) && inserts < MIN_INSERTS_FOR_DUMP) return [];
  const evidence = inserts === 1 ? 'Dump SQL con 1 riga INSERT.' : `Dump SQL con ${inserts} righe INSERT.`;
  return [makeFinding('DBG001', { file: file.path, evidence })];
}

function isSchemaFile(p: string): boolean {
  return SCHEMA_PATH.test(p) || SEED_FILE.test(p);
}
