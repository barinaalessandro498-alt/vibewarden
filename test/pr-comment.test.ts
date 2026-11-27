import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeFinding } from '../src/core/finding.ts';
import { postPrComment, renderPrComment } from '../src/pro/pr-comment.ts';
import type { ScanResult } from '../src/scan.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'vibewarden-pr-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const eventPath = path.join(dir, 'event.json');
writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7 } }));

const result: ScanResult = {
  projectName: 'app',
  score: 40,
  filesScanned: 3,
  filesSkipped: 0,
  gitHistoryScanned: false,
  durationMs: 1,
  warnings: [],
  findings: [
    makeFinding('SEC001', {
      file: 'src/a|b.ts',
      line: 2,
      evidence: 'apiKey: "sk-ant-…a3F9"',
      secret: { type: 'Anthropic API key', masked: 'sk-ant-…a3F9', fingerprint: 'f' },
    }),
  ],
};
const body = renderPrComment(result, '0.1.0');
const env = { GITHUB_ACTIONS: 'true', GITHUB_TOKEN: 'ghs_token_di_test', GITHUB_REPOSITORY: 'me/app', GITHUB_EVENT_PATH: eventPath };

function github(existing: Array<{ id: number; body: string }>) {
  const calls: string[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url.replace('https://api.github.com', '')}`);
    return init?.method ? Response.json({ id: 1 }, { status: init.method === 'POST' ? 201 : 200 }) : Response.json(existing);
  }) as typeof fetch;
  return { calls, fetcher };
}

describe('commento sulla PR', () => {
  it('niente estratti né anteprime dei segreti (il commento può essere pubblico)', () => {
    expect(body).not.toContain('a3F9');
    expect(body).not.toContain('apiKey');
    expect(body).toContain('40/100');
  });
  it('il carattere | nei nomi di file non rompe la tabella', () => {
    expect(body).toContain('src/a\\|b.ts:2');
  });
  it('prima volta crea il commento, poi aggiorna sempre lo stesso', async () => {
    const first = github([]);
    expect(await postPrComment(body, { env, fetcher: first.fetcher })).toContain('pubblicato');
    expect(first.calls.at(-1)).toBe('POST /repos/me/app/issues/7/comments');
    const again = github([{ id: 42, body: 'altro' }, { id: 43, body }]);
    expect(await postPrComment(body, { env, fetcher: again.fetcher })).toContain('aggiornato');
    expect(again.calls.at(-1)).toBe('PATCH /repos/me/app/issues/comments/43');
  });
  it('fuori da Actions o fuori da una PR: nessuna chiamata', async () => {
    const gh = github([]);
    expect(await postPrComment(body, { env: {}, fetcher: gh.fetcher })).toContain('GitHub Actions');
    expect(await postPrComment(body, { env: { ...env, GITHUB_EVENT_PATH: undefined }, fetcher: gh.fetcher })).toContain('Non è una pull request');
    expect(gh.calls).toEqual([]);
  });
  it('403 da fork: errore con suggerimento, senza mai mostrare il token', async () => {
    const forbidden = (async () => new Response('{}', { status: 403 })) as typeof fetch;
    const error = await postPrComment(body, { env, fetcher: forbidden }).catch((e: Error) => e.message);
    expect(error).toContain('pull-requests: write');
    expect(error).not.toContain('ghs_token_di_test');
  });
  it('GITHUB_REPOSITORY malformato rifiutato', async () => {
    await expect(postPrComment(body, { env: { ...env, GITHUB_REPOSITORY: '../../x' }, fetcher: github([]).fetcher })).rejects.toThrow();
  });
});
