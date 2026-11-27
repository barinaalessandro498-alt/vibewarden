/** File di test: non finiscono in produzione, quindi alcune euristiche (CORS, API, nomi pubblici) non si applicano. */
export const TEST_FILE = /(?:^|\/)(?:__tests__|tests?|spec|e2e)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** Documentazione: i nomi di variabile citati nel testo non sono codice. Le chiavi vere sì, e restano segnalate. */
export const DOC_FILE = /\.(?:md|mdx|markdown|txt|rst|adoc)$/i;
