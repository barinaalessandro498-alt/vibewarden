import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BudgetExceededError, isBlockedAddress, NetworkPolicyError, SafeClient } from '../src/net/safe-fetch.ts';
import { runUrlScan, SiteVerificationError } from '../src/pro/scan-url/index.ts';
import { initSite, loadSiteKey, verificationLine } from '../src/pro/scan-url/site-key.ts';
import { fake, tempProject } from './helpers.ts';

describe('protezione SSRF', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '0:0:0:0:0:ffff:a9fe:a9fe',
    '64:ff9b::a9fe:a9fe', '2002:7f00:1::1', 'non-un-ip',
  ])('%s bloccato', (address) => expect(isBlockedAddress(address)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '151.101.1.69', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('%s consentito', (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });

  const base = { userAgent: 't', maxRequests: 50, minIntervalMs: 0, maxBytes: 1e6, timeoutMs: 3000 };
  const blocked = (host: string, url: string) => new SafeClient({ ...base, host }).get(new URL(url));

  it.each([
    ['localhost', 'https://localhost/'],
    ['127.0.0.1', 'https://127.0.0.1/'],
    ['169.254.169.254', 'https://169.254.169.254/latest/meta-data/'],
    ['[::1]', 'https://[::1]/'],
    ['example.com', 'https://evil.example/'],
    ['example.com', 'https://example.com:8443/'],
    ['example.com', 'https://user:pass@example.com/'],
    ['example.com', 'http://example.com/'],
  ])('%s → %s rifiutato prima di connettersi', async (host, url) => {
    await expect(blocked(host, url)).rejects.toBeInstanceOf(NetworkPolicyError);
  });
});

interface Site {
  port: number;
  hits: string[];
  close: () => void;
}

async function site(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<Site> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.url} ${req.headers['user-agent']}`);
    handler(req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { port: (server.address() as AddressInfo).port, hits, close: () => server.close() };
}

const siteKey = randomBytes(32).toString('hex');
const local = { allowPrivateNetwork: true, allowHttp: true, allowAnyPort: true, minIntervalMs: 0 };
const HOME = '<!doctype html><html><head><script type="module" src="/app.js"></script><script src="https://cdn.other.example/lib.js"></script><link href="/chunk.js" rel="modulepreload"></head><body></body></html>';

describe('scan-url su un sito di prova locale', () => {
  it('senza la prova di proprietà: errore dopo UNA sola richiesta', async () => {
    const s = await site((_req, res) => res.end('vibewarden-site-verification=000'));
    await expect(runUrlScan({ url: `http://127.0.0.1:${s.port}/`, siteKey, userAgent: 't', testOverrides: local })).rejects.toBeInstanceOf(SiteVerificationError);
    expect(s.hits).toHaveLength(1);
    s.close();
  });

  it('sito verificato: trova i problemi senza mai riportare i valori', async () => {
    const anthropic = fake.anthropic();
    const stripe = fake.stripeLive();
    const s = await site((req, res) => {
      const routes: Record<string, () => void> = {
        '/.well-known/vibewarden.txt': () => res.end(`${verificationLine(siteKey)}\n`),
        '/': () => {
          res.setHeader('set-cookie', ['session_id=VALORE_SEGRETO; Path=/', '_ga=GA1.2; Path=/']);
          res.end(HOME);
        },
        '/.env': () => res.end('DB_PASSWORD=supersegreta\nAPI_KEY=abc\n'),
        '/.git/config': () => res.end('[core]\n\trepositoryformatversion = 0\n'),
        '/config.json': () => res.end(JSON.stringify({ app: { name: 'x', stripeSecret: stripe } })),
        '/app.js': () => res.end(`${'var a=1;'.repeat(3000)}const k="${anthropic}";${'var b=2;'.repeat(3000)}\n//# sourceMappingURL=app.js.map`),
        '/app.js.map': () => res.end('{"version":3,"mappings":"AAAA"}'),
        '/chunk.js': () => res.end('console.log(1)'),
      };
      (routes[req.url ?? ''] ?? (() => { res.statusCode = 404; res.end(); }))();
    });
    const r = await runUrlScan({ url: `http://127.0.0.1:${s.port}/`, siteKey, userAgent: 'VibeWardenBot/test (+https://vibewarden.pages.dev/bot)', testOverrides: local });
    s.close();
    const ids = r.findings.map((f) => f.ruleId).sort();
    expect(ids).toEqual(['WEB001', 'WEB002', 'WEB003', 'WEB004', 'WEB005', 'WEB010', 'WEB012', 'WEB013', 'WEB014', 'WEB020']);
    expect(r.findings.find((f) => f.ruleId === 'WEB004')?.secret?.masked.startsWith('sk-ant-…')).toBe(true);
    const out = JSON.stringify(r);
    for (const secret of ['VALORE_SEGRETO', 'supersegreta', anthropic, stripe]) expect(out).not.toContain(secret);
    expect(s.hits.every((h) => h.startsWith('/') && h.includes('VibeWardenBot/'))).toBe(true);
    expect(s.hits.some((h) => h.includes('lib.js'))).toBe(false); // CDN di terzi: mai toccata
    expect(r.filesScanned).toBe(s.hits.length);
    expect(r.filesScanned).toBeLessThanOrEqual(50);
  });

  it('SPA che risponde 200 con la home a qualsiasi indirizzo: nessun falso WEB001-003', async () => {
    const s = await site((req, res) => res.end(req.url === '/.well-known/vibewarden.txt' ? verificationLine(siteKey) : HOME));
    const r = await runUrlScan({ url: `http://127.0.0.1:${s.port}/`, siteKey, userAgent: 't', testOverrides: local });
    s.close();
    expect(r.findings.filter((f) => /^WEB00[123]$/.test(f.ruleId))).toEqual([]);
  });

  it('redirect verso un altro dominio non viene seguito', async () => {
    const s = await site((req, res) => {
      if (req.url === '/.well-known/vibewarden.txt') return res.end(verificationLine(siteKey));
      res.statusCode = 302;
      res.setHeader('location', 'https://altro-dominio.example/');
      res.end();
    });
    const r = await runUrlScan({ url: `http://127.0.0.1:${s.port}/`, siteKey, userAgent: 't', testOverrides: local });
    s.close();
    expect(r.warnings.some((w) => w.code === 'off-host-redirect')).toBe(true);
  });

  it('una richiesta al secondo e mai oltre il budget', async () => {
    const s = await site((_req, res) => res.end('ok'));
    const client = new SafeClient({ ...local, userAgent: 't', maxRequests: 3, minIntervalMs: 1000, maxBytes: 1e6, timeoutMs: 3000, host: '127.0.0.1' });
    const start = Date.now();
    for (let i = 0; i < 3; i++) await client.get(new URL(`http://127.0.0.1:${s.port}/`));
    expect(Date.now() - start).toBeGreaterThanOrEqual(1990);
    await expect(client.get(new URL(`http://127.0.0.1:${s.port}/`))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(s.hits).toHaveLength(3);
    s.close();
  });

  it('risposte troppo grandi vengono troncate', async () => {
    const s = await site((_req, res) => res.end('x'.repeat(50_000)));
    const client = new SafeClient({ userAgent: 't', maxRequests: 5, minIntervalMs: 0, maxBytes: 1000, timeoutMs: 3000, ...local, host: '127.0.0.1' });
    const res = await client.get(new URL(`http://127.0.0.1:${s.port}/`));
    expect(res.truncated).toBe(true);
    expect(res.body.length).toBe(1000);
    s.close();
  });
});

const OPENSSL = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'].find((bin) => spawnSync(bin, ['version']).status === 0);

describe.skipIf(!OPENSSL)('TLS', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vibewarden-tls-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  // Certificato di prova generato al volo, valido 10 giorni, solo per localhost.
  spawnSync(OPENSSL!, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', '10', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost']);

  const tlsSite = async () => {
    const server = https.createServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, (req, res) =>
      res.end(req.url === '/.well-known/vibewarden.txt' ? verificationLine(siteKey) : '<html></html>'),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    return { port: (server.address() as AddressInfo).port, close: () => server.close() };
  };
  const tlsOverrides = { allowPrivateNetwork: true, allowAnyPort: true, minIntervalMs: 0 };

  it('certificato autofirmato: WEB030 e scansione interrotta', async () => {
    const s = await tlsSite();
    const r = await runUrlScan({ url: `https://localhost:${s.port}/`, siteKey, userAgent: 't', testOverrides: tlsOverrides });
    s.close();
    expect(r.findings.map((f) => f.ruleId)).toEqual(['WEB030']);
    expect(r.findings[0]?.details?.tlsProblem).toContain('autofirmato');
  });

  it('certificato valido in scadenza tra 10 giorni: WEB031 alta; senza HSTS: WEB011', async () => {
    const s = await tlsSite();
    const r = await runUrlScan({ url: `https://localhost:${s.port}/`, siteKey, userAgent: 't', testOverrides: { ...tlsOverrides, ca: readFileSync(certFile, 'utf8') } });
    s.close();
    expect(r.findings.find((f) => f.ruleId === 'WEB031')?.severity).toBe('high');
    expect(r.findings.some((f) => f.ruleId === 'WEB011')).toBe(true);
  });
});

describe('vibewarden init', () => {
  it('chiave locale, file pubblico con solo l\'hash, .gitignore aggiornato', () => {
    const p = tempProject({ 'public/index.html': '' }, { git: true });
    const r = initSite(p.dir, false);
    const key = loadSiteKey(p.dir);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    const published = readFileSync(path.join(p.dir, 'public', '.well-known', 'vibewarden.txt'), 'utf8');
    expect(published.trim()).toBe(verificationLine(key!));
    expect(published).not.toContain(key!);
    expect(readFileSync(path.join(p.dir, '.gitignore'), 'utf8')).toMatch(/^\.vibewarden\/$/m);
    expect(initSite(p.dir, false).created).toBe(false); // la seconda volta riusa la chiave
    expect(initSite(p.dir, false).gitignoreUpdated).toBe(false); // e non duplica la riga
    expect(r.created).toBe(true);
    p.cleanup();
  });
  it('senza git né .gitignore non crea .gitignore', () => {
    const p = tempProject({});
    initSite(p.dir, false);
    expect(existsSync(path.join(p.dir, '.gitignore'))).toBe(false);
    p.cleanup();
  });
});
