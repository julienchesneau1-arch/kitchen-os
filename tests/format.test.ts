import { describe, expect, it } from 'vitest';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = path.resolve('scripts/format-check.mjs');

describe('contrôle de format', () => {
  it('[L2-FMT-01][PRD-ARC-05] le dépôt est conforme (UTF-8, LF, pas d’espace final, saut de ligne final)', () => {
    const r = spawnSync('node', [SCRIPT], { encoding: 'utf8' });
    expect(r.stdout).toContain('0 écart(s)');
    expect(r.status).toBe(0);
  });

  it('[L2-FMT-02][PRD-ARC-05] le contrôle détecte réellement chaque écart (dépôt jetable)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kos-fmt-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    writeFileSync(path.join(dir, 'crlf.ts'), 'a\r\n');
    writeFileSync(path.join(dir, 'espace.md'), 'titre  \n');
    writeFileSync(path.join(dir, 'final.json'), '{}');
    writeFileSync(path.join(dir, 'latin1.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
    writeFileSync(path.join(dir, 'ok.ts'), 'export {};\n');
    const r = spawnSync('node', [SCRIPT], { cwd: dir, encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('crlf.ts: fin de ligne CR/CRLF');
    expect(r.stdout).toContain('espace.md:1: espace en fin de ligne');
    expect(r.stdout).toContain('final.json: pas de saut de ligne final');
    expect(r.stdout).toContain('latin1.txt: UTF-8 invalide');
    expect(r.stdout).not.toContain('ok.ts');
  });
});
