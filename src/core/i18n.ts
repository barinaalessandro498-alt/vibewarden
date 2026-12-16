// Lingua dei messaggi: inglese di default, italiano se il computer è in italiano (o con --lang it).
// I testi stanno accanto al codice che li usa, nelle due lingue: tr('English', 'Italiano').

export type Lang = 'en' | 'it';

export const LANGS: readonly Lang[] = ['en', 'it'];

let current: Lang = 'en';

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

/** Il testo nella lingua attiva. */
export function tr(en: string, it: string): string {
  return current === 'it' ? it : en;
}

/** Riconosce "it", "it_IT.UTF-8", "it-IT", "en-US"…; null per "C", "POSIX" o valori vuoti. */
export function parseLang(value: string | undefined): Lang | null {
  const v = (value ?? '').trim().toLowerCase();
  if (/^it(?:[_-]|\b|$)/.test(v)) return 'it';
  if (/^en(?:[_-]|\b|$)/.test(v)) return 'en';
  return null;
}

/**
 * Ordine: --lang, VIBEWARDEN_LANG, variabili di locale (LC_ALL, LC_MESSAGES, LANG), lingua del sistema
 * (su Windows le variabili di solito mancano). Una lingua diversa da italiano e inglese porta all'inglese.
 */
export function detectLang(flag?: string, env: NodeJS.ProcessEnv = process.env): Lang {
  const explicit = parseLang(flag) ?? parseLang(env.VIBEWARDEN_LANG);
  if (explicit) return explicit;
  for (const name of ['LC_ALL', 'LC_MESSAGES', 'LANG'] as const) {
    const value = env[name];
    if (value && !/^(?:c|posix)(?:\.|$)/i.test(value)) return parseLang(value) ?? 'en';
  }
  let system: string | undefined;
  try {
    system = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    system = undefined;
  }
  return parseLang(system) ?? 'en';
}

/** Numero con la virgola o il punto, secondo la lingua: 0,5 / 0.5. */
export function formatNumber(n: number, digits = 1): string {
  const s = n.toFixed(digits);
  return current === 'it' ? s.replace('.', ',') : s;
}
