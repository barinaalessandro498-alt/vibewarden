export const LIMITS = {
  maxFiles: 20_000,
  maxFileBytes: 1024 * 1024,
  /** I lockfile di progetti grandi superano facilmente 1 MB. */
  maxLockfileBytes: 50 * 1024 * 1024,
  maxDepth: 30,
  /** Righe più lunghe (codice minificato) vengono saltate: niente ReDoS e niente rumore. */
  maxLineLength: 5_000,
  maxEvidenceLength: 160,
  historyCommits: 20,
  historyMaxBytes: 32 * 1024 * 1024,
  gitTimeoutMs: 60_000,
  scanTimeoutMs: 120_000,
} as const;
