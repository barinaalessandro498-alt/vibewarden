import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activateLicense, deactivateLicense, getLicenseState, readStored, type LicenseDeps } from '../src/pro/license.ts';

const KEY = 'ABCDEF12-3456-7890-ABCD-EF1234567890';
const product = { storeId: 123, productIds: [456], buyUrl: '' };
const DAY = 86_400_000;

/** Lemon Squeezy simulato, con le risposte nel formato della loro License API. */
function lemonSqueezy() {
  const state = { store: 123, valid: true, down: false, calls: [] as string[] };
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (state.down) throw new Error('getaddrinfo ENOTFOUND api.lemonsqueezy.com');
    const params = Object.fromEntries(new URLSearchParams(String(init?.body)));
    const endpoint = url.split('/').pop() ?? '';
    state.calls.push(endpoint);
    const meta = { store_id: state.store, product_id: 456, product_name: 'VibeWarden Pro' };
    if (params.license_key !== KEY) {
      return new Response(JSON.stringify({ activated: false, valid: false, error: 'license_key not found.' }), { status: 404 });
    }
    if (endpoint === 'activate') {
      return Response.json({ activated: true, error: null, license_key: { status: 'active', expires_at: null }, instance: { id: 'inst-1' }, meta });
    }
    if (endpoint === 'validate') {
      return Response.json({ valid: state.valid, error: state.valid ? null : 'This license key is disabled.', license_key: { expires_at: null }, meta });
    }
    return Response.json({ deactivated: true, error: null, meta });
  }) as typeof fetch;
  return { state, fetcher };
}

let dir: string;
let now: number;
let ls: ReturnType<typeof lemonSqueezy>;
let deps: LicenseDeps;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'vibewarden-license-'));
  now = Date.parse('2026-11-27T10:00:00Z');
  ls = lemonSqueezy();
  deps = { fetcher: ls.fetcher, product, env: { VIBEWARDEN_CONFIG_DIR: dir }, now: () => now };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('attivazione', () => {
  it('chiave valida: salvata con un nome di istanza anonimo', async () => {
    const stored = await activateLicense(KEY, deps);
    expect(stored.instanceId).toBe('inst-1');
    expect(stored.instanceName).toMatch(/^vibewarden-[a-z0-9]+-[0-9a-f]{8}$/);
    expect(stored.instanceName).not.toContain(os.hostname());
    expect(readStored(deps.env)?.key).toBe(KEY);
  });
  it('chiave inesistente rifiutata, niente salvato', async () => {
    await expect(activateLicense('ZZZZZZZZ-0000-0000-0000-000000000000', deps)).rejects.toThrow('not found');
    expect(readStored(deps.env)).toBeNull();
  });
  it('chiave di un ALTRO negozio Lemon Squeezy rifiutata', async () => {
    ls.state.store = 999;
    await expect(activateLicense(KEY, deps)).rejects.toThrow('non è una licenza di VibeWarden');
    expect(readStored(deps.env)).toBeNull();
  });
  it('formato non valido rifiutato senza chiamate di rete', async () => {
    await expect(activateLicense('abc', deps)).rejects.toThrow('formato');
    expect(ls.state.calls).toEqual([]);
  });
  it('negozio non ancora configurato: attivazione disabilitata', async () => {
    await expect(activateLicense(KEY, { ...deps, product: { storeId: 0, productIds: [], buyUrl: '' } })).rejects.toThrow('non sono ancora attive');
  });
});

describe('cache di 30 giorni', () => {
  beforeEach(async () => {
    await activateLicense(KEY, deps);
    ls.state.calls.length = 0;
  });

  it('entro 30 giorni: Pro senza rete', async () => {
    now += 10 * DAY;
    expect((await getLicenseState({ offline: false }, deps)).pro).toBe(true);
    expect(ls.state.calls).toEqual([]);
  });
  it('oltre 30 giorni e --offline: Pro sospeso', async () => {
    now += 31 * DAY;
    expect((await getLicenseState({ offline: true }, deps)).pro).toBe(false);
  });
  it('oltre 30 giorni e rete giù: Pro sospeso, licenza conservata', async () => {
    now += 31 * DAY;
    ls.state.down = true;
    expect((await getLicenseState({ offline: false }, deps)).pro).toBe(false);
    expect(readStored(deps.env)).not.toBeNull();
  });
  it('oltre 30 giorni e online: riconvalida e rinnova la cache', async () => {
    now += 31 * DAY;
    const state = await getLicenseState({ offline: false }, deps);
    expect(state).toMatchObject({ pro: true, source: 'online' });
    expect(readStored(deps.env)?.validatedAt).toBe(new Date(now).toISOString());
  });
  it('licenza revocata: Pro off e file rimosso', async () => {
    now += 31 * DAY;
    ls.state.valid = false;
    expect((await getLicenseState({ offline: false }, deps)).pro).toBe(false);
    expect(readStored(deps.env)).toBeNull();
  });
  it('deactivate libera l\'attivazione e cancella il file', async () => {
    expect(await deactivateLicense(deps)).toContain('disattivata');
    expect(ls.state.calls).toEqual(['deactivate']);
    expect(readStored(deps.env)).toBeNull();
  });
});

describe('CI', () => {
  it('VIBEWARDEN_LICENSE viene solo validata, mai attivata', async () => {
    const state = await getLicenseState({ offline: false }, { ...deps, env: { ...deps.env, VIBEWARDEN_LICENSE: KEY } });
    expect(state).toMatchObject({ pro: true, source: 'env' });
    expect(ls.state.calls).toEqual(['validate']);
  });
  it('nessuna licenza: motivo chiaro', async () => {
    const state = await getLicenseState({ offline: false }, deps);
    expect(state.pro).toBe(false);
    if (!state.pro) expect(state.reason).toContain('activate');
  });
});
