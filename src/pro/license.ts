import { tr } from '../core/i18n.ts';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isObject } from '../core/util.ts';
import { LEMON_SQUEEZY, type ProductConfig } from './config.ts';

// License API pubblica di Lemon Squeezy: non richiede chiavi nostre, nessun server di VibeWarden.
const API = 'https://api.lemonsqueezy.com/v1/licenses';
const CACHE_DAYS = 30;
const DAY_MS = 86_400_000;
const TIMEOUT_MS = 15_000;
const KEY_FORMAT = /^[A-Za-z0-9-]{16,64}$/;

export class LicenseError extends Error {}
class LicenseNetworkError extends Error {}

export interface StoredLicense {
  key: string;
  instanceId: string;
  instanceName: string;
  productName: string;
  validatedAt: string;
  expiresAt: string | null;
}

export type LicenseState =
  | { pro: true; source: 'cache' | 'online' | 'env'; productName: string; expiresAt: string | null }
  | { pro: false; reason: string };

export interface LicenseDeps {
  fetcher?: typeof fetch;
  product?: ProductConfig;
  now?: () => number;
  env?: NodeJS.ProcessEnv;
}

export function licenseFile(env: NodeJS.ProcessEnv = process.env): string {
  if (env.VIBEWARDEN_CONFIG_DIR) return path.join(env.VIBEWARDEN_CONFIG_DIR, 'license.json');
  const base =
    process.platform === 'win32'
      ? (env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'))
      : (env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'));
  return path.join(base, 'vibewarden', 'license.json');
}

export async function activateLicense(key: string, deps: LicenseDeps = {}): Promise<StoredLicense> {
  const product = deps.product ?? LEMON_SQUEEZY;
  assertConfigured(product);
  const trimmed = key.trim();
  if (!KEY_FORMAT.test(trimmed)) throw new LicenseError(tr('The key is not in a valid format: copy it from the purchase email.', 'La chiave non ha un formato valido: copiala dall\'email di acquisto.'));

  // Nome anonimo: a Lemon Squeezy non inviamo nome del computer né dell'utente.
  const instanceName = `vibewarden-${process.platform}-${randomBytes(4).toString('hex')}`;
  const json = await callApi('activate', { license_key: trimmed, instance_name: instanceName }, deps);
  if (json.activated !== true) throw new LicenseError(apiError(json, tr('Activation refused.', 'Attivazione rifiutata.')));
  if (!belongsToProduct(json, product)) throw new LicenseError(tr('This key is not a VibeWarden licence.', 'Questa chiave non è una licenza di VibeWarden.'));

  const instance = isObject(json.instance) ? json.instance : {};
  const stored: StoredLicense = {
    key: trimmed,
    instanceId: typeof instance.id === 'string' ? instance.id : String(instance.id ?? ''),
    instanceName,
    productName: productName(json),
    validatedAt: new Date(nowOf(deps)).toISOString(),
    expiresAt: expiresAt(json),
  };
  writeStored(stored, deps.env);
  return stored;
}

export async function deactivateLicense(deps: LicenseDeps = {}): Promise<string> {
  const stored = readStored(deps.env);
  if (!stored) return tr('No active licence on this computer.', 'Nessuna licenza attiva su questo computer.');
  const json = await callApi('deactivate', { license_key: stored.key, instance_id: stored.instanceId }, deps);
  if (json.deactivated !== true) throw new LicenseError(apiError(json, tr('Deactivation refused.', 'Disattivazione rifiutata.')));
  rmSync(licenseFile(deps.env), { force: true });
  return tr('Licence deactivated on this computer: you can activate it on another one.', 'Licenza disattivata su questo computer: puoi attivarla su un altro.');
}

/**
 * Stato Pro. In CI la chiave arriva da VIBEWARDEN_LICENSE e viene solo validata (non attivata,
 * per non consumare attivazioni a ogni esecuzione). In locale vale la cache per 30 giorni.
 */
export async function getLicenseState(options: { offline: boolean }, deps: LicenseDeps = {}): Promise<LicenseState> {
  const env = deps.env ?? process.env;
  const product = deps.product ?? LEMON_SQUEEZY;
  const envKey = env.VIBEWARDEN_LICENSE?.trim();

  if (envKey) {
    if (options.offline) return { pro: false, reason: tr('the licence in VIBEWARDEN_LICENSE must be validated online (--offline is on)', 'la licenza in VIBEWARDEN_LICENSE va validata online (--offline attivo)') };
    if (!isConfigured(product)) return { pro: false, reason: tr('Pro licences are not active yet in this version', 'le licenze Pro non sono ancora attive in questa versione') };
    try {
      const json = await callApi('validate', { license_key: envKey }, deps);
      if (json.valid === true && belongsToProduct(json, product)) {
        return { pro: true, source: 'env', productName: productName(json), expiresAt: expiresAt(json) };
      }
      return { pro: false, reason: apiError(json, tr('invalid licence', 'licenza non valida')) };
    } catch (err) {
      return { pro: false, reason: tr(`could not validate the licence (${errorText(err)})`, `impossibile validare la licenza (${errorText(err)})`) };
    }
  }

  const stored = readStored(env);
  if (!stored) return { pro: false, reason: tr('no active licence (use "vibewarden activate <key>")', 'nessuna licenza attiva (usa "vibewarden activate <chiave>")') };
  const now = nowOf(deps);
  if (stored.expiresAt && Date.parse(stored.expiresAt) <= now) {
    return { pro: false, reason: tr('the licence has expired', 'la licenza è scaduta') };
  }
  const age = now - Date.parse(stored.validatedAt);
  if (age >= 0 && age < CACHE_DAYS * DAY_MS) {
    return { pro: true, source: 'cache', productName: stored.productName, expiresAt: stored.expiresAt };
  }
  if (options.offline) return { pro: false, reason: tr('the licence must be revalidated online (once every 30 days)', 'la licenza va riconvalidata online (una volta ogni 30 giorni)') };

  try {
    const json = await callApi('validate', { license_key: stored.key, instance_id: stored.instanceId }, deps);
    if (json.valid === true && belongsToProduct(json, product)) {
      writeStored({ ...stored, validatedAt: new Date(now).toISOString(), expiresAt: expiresAt(json) }, env);
      return { pro: true, source: 'online', productName: stored.productName, expiresAt: expiresAt(json) };
    }
    rmSync(licenseFile(env), { force: true });
    return { pro: false, reason: apiError(json, tr('the licence is no longer valid', 'la licenza non è più valida')) };
  } catch (err) {
    return { pro: false, reason: tr(`could not revalidate the licence (${errorText(err)}); try again when you are online`, `impossibile riconvalidare la licenza (${errorText(err)}); riprova quando sei online`) };
  }
}

export function readStored(env: NodeJS.ProcessEnv = process.env): StoredLicense | null {
  const file = licenseFile(env);
  if (!existsSync(file)) return null;
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (
      isObject(data) &&
      typeof data.key === 'string' &&
      typeof data.instanceId === 'string' &&
      typeof data.validatedAt === 'string'
    ) {
      return {
        key: data.key,
        instanceId: data.instanceId,
        instanceName: typeof data.instanceName === 'string' ? data.instanceName : '',
        productName: typeof data.productName === 'string' ? data.productName : 'VibeWarden Pro',
        validatedAt: data.validatedAt,
        expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
      };
    }
  } catch {
    // file danneggiato: come se non ci fosse
  }
  return null;
}

function writeStored(stored: StoredLicense, env: NodeJS.ProcessEnv = process.env): void {
  const file = licenseFile(env);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(stored, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // Su Windows i permessi POSIX non si applicano: il file è nella cartella del profilo utente.
  }
}

async function callApi(
  endpoint: 'activate' | 'validate' | 'deactivate',
  params: Record<string, string>,
  deps: LicenseDeps,
): Promise<Record<string, unknown>> {
  const fetcher = deps.fetcher ?? fetch;
  let res: Response;
  try {
    res = await fetcher(`${API}/${endpoint}`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new LicenseNetworkError(errorText(err));
  }
  // Lemon Squeezy risponde JSON anche agli errori (es. 404 per chiave inesistente).
  const json: unknown = await res.json().catch(() => null);
  if (!isObject(json)) throw new LicenseNetworkError(tr(`invalid response (HTTP ${res.status})`, `risposta non valida (HTTP ${res.status})`));
  return json;
}

function belongsToProduct(json: Record<string, unknown>, product: ProductConfig): boolean {
  const meta = isObject(json.meta) ? json.meta : {};
  return meta.store_id === product.storeId && typeof meta.product_id === 'number' && product.productIds.includes(meta.product_id);
}

function isConfigured(product: ProductConfig): boolean {
  return product.storeId > 0 && product.productIds.length > 0;
}

function assertConfigured(product: ProductConfig): void {
  if (!isConfigured(product)) throw new LicenseError(tr('Pro licences are not active yet in this version.', 'Le licenze Pro non sono ancora attive in questa versione.'));
}

function productName(json: Record<string, unknown>): string {
  const meta = isObject(json.meta) ? json.meta : {};
  return typeof meta.product_name === 'string' ? meta.product_name : 'VibeWarden Pro';
}

function expiresAt(json: Record<string, unknown>): string | null {
  const key = isObject(json.license_key) ? json.license_key : {};
  return typeof key.expires_at === 'string' ? key.expires_at : null;
}

function apiError(json: Record<string, unknown>, fallback: string): string {
  return typeof json.error === 'string' && json.error ? json.error : fallback;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : tr('unknown error', 'errore sconosciuto');
}

function nowOf(deps: LicenseDeps): number {
  return deps.now ? deps.now() : Date.now();
}
