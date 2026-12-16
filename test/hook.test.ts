import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { installHook, uninstallHook } from '../src/hook.ts';
import { runStagedScan } from '../src/staged.ts';
import { fake, tempProject, type TempProject } from './helpers.ts';

let p: TempProject | undefined;
afterEach(() => p?.cleanup());

describe('scan --staged', () => {
  it('controlla il contenuto IN STAGE, non quello su disco', async () => {
    p = tempProject({ 'a.ts': `const k = "${fake.anthropic()}";\n` }, { git: true });
    p.git('add', 'a.ts');
    writeFileSync(path.join(p.dir, 'a.ts'), 'const k = process.env.KEY;\n'); // corretto su disco, non in stage
    const r = await runStagedScan(p.dir);
    expect(r.findings.map((f) => f.ruleId)).toEqual(['SEC001']);
  });

  it('un file .env in stage viene segnalato, .env.example no', async () => {
    p = tempProject({ '.env': 'X=1\n', '.env.example': 'X=\n' }, { git: true });
    p.git('add', '-f', '.env', '.env.example');
    const r = await runStagedScan(p.dir);
    expect(r.findings.map((f) => `${f.ruleId} ${f.file}`)).toEqual(['ENV001 .env']);
  });

  it('niente in stage: nessun finding', async () => {
    p = tempProject({ 'a.ts': `const k = "${fake.github()}";` }, { git: true });
    expect((await runStagedScan(p.dir)).findings).toEqual([]);
  });

  it('i file binari in stage vengono ignorati', async () => {
    p = tempProject({}, { git: true });
    writeFileSync(path.join(p.dir, 'img.bin'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(fake.anthropic())]));
    p.git('add', 'img.bin');
    expect((await runStagedScan(p.dir)).findings).toEqual([]);
  });
});

describe('install-hook / uninstall-hook', () => {
  const hookPath = () => path.join(p!.dir, '.git', 'hooks', 'pre-commit');

  it('installa, aggiorna senza duplicare e disinstalla', async () => {
    p = tempProject({}, { git: true });
    expect(await installHook(p.dir, '9.9.9')).toContain('installato');
    expect(await installHook(p.dir, '9.9.9')).toContain('aggiornato');
    const content = readFileSync(hookPath(), 'utf8');
    expect(content.match(/>>> vibewarden/g)).toHaveLength(1);
    expect(content).toContain('vibewarden#v9.9.9');
    expect(content).toContain('-eq 3'); // blocca solo con il codice dedicato
    expect(await uninstallHook(p.dir)).toContain('rimosso');
    expect(existsSync(hookPath())).toBe(false);
  });

  it('un hook esistente resta intatto e viene ripristinato identico', async () => {
    p = tempProject({}, { git: true });
    const original = "#!/bin/sh\necho 'hook del progetto'\n";
    writeFileSync(hookPath(), original);
    expect(await installHook(p.dir, '1.0.0')).toContain('in testa');
    expect(readFileSync(`${hookPath()}.vibewarden-backup`, 'utf8')).toBe(original);
    expect(readFileSync(hookPath(), 'utf8')).toContain("echo 'hook del progetto'");
    await uninstallHook(p.dir);
    expect(readFileSync(hookPath(), 'utf8')).toBe(original);
  });

  it('hook non scritto in shell: nessuna modifica, solo istruzioni', async () => {
    p = tempProject({}, { git: true });
    writeFileSync(hookPath(), '#!/usr/bin/env python3\nprint(1)\n');
    expect(await installHook(p.dir, '1.0.0')).toContain('non modifico nulla');
    expect(readFileSync(hookPath(), 'utf8')).toBe('#!/usr/bin/env python3\nprint(1)\n');
  });

  it('con husky (core.hooksPath): nessuna modifica, solo istruzioni', async () => {
    p = tempProject({}, { git: true });
    p.git('config', 'core.hooksPath', '.husky');
    expect(await installHook(p.dir, '1.0.0')).toContain('.husky/pre-commit');
    expect(existsSync(hookPath())).toBe(false);
  });
});
