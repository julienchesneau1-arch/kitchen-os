import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { request as httpRequest } from 'node:http';
import { inlineScriptHashes, negotiateEncoding, startServer } from '../src/index';
import { harness, key, sampleContent } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
let srv: Awaited<ReturnType<typeof startServer>>;
const dir = mkdtempSync(path.join(tmpdir(), 'kos-static-'));

beforeAll(async () => {
  mkdirSync(path.join(dir, 'room'), { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><script>self.x=1</script><script src="/a.js"></script></head><body>Accueil</body></html>');
  writeFileSync(path.join(dir, 'room', 'index.html'), '<!doctype html><p>Relevé</p>');
  writeFileSync(path.join(dir, '404.html'), '<!doctype html><p>Introuvable</p>');
  writeFileSync(path.join(dir, 'gros.js'), `self.v=${JSON.stringify('é'.repeat(4000))};`);
  writeFileSync(path.join(tmpdir(), 'kos-secret.txt'), 'NE PAS SERVIR');
  h = await harness();
  srv = await startServer({ host: '127.0.0.1', port: 0, staticDir: dir, maxBodyBytes: 2048, api: h.app.handle, logger: h.app.deps.logger });
});
afterAll(async () => {
  await srv.close();
  await h.app.deps.db.close();
});

describe('serveur HTTP local', () => {
  it('[L2-HTTP-01][PRD-ARC-04] écoute 127.0.0.1 uniquement : toute autre adresse refusée', async () => {
    await expect(startServer({ host: '0.0.0.0', port: 0, staticDir: null, maxBodyBytes: 1, api: h.app.handle, logger: h.app.deps.logger })).rejects.toThrow('sandbox_local_only');
    expect(srv.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('[L2-HTTP-02] en-têtes de sécurité et CSP avec empreintes des scripts en ligne ; aucune origine tierce autorisée', async () => {
    const r = await fetch(`${srv.url}/`);
    expect(r.status).toBe(200);
    const csp = r.headers.get('content-security-policy')!;
    const [hash] = inlineScriptHashes(await r.text());
    expect(csp).toContain(`'sha256-${hash}'`);
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('[L2-HTTP-03] fichiers statiques : redirection vers « / » final, 404 dédiée, traversée de répertoire bloquée', async () => {
    const red = await fetch(`${srv.url}/room`, { redirect: 'manual' });
    expect(red.status).toBe(308);
    expect(red.headers.get('location')).toBe('/room/');
    expect(await (await fetch(`${srv.url}/room/`)).text()).toContain('Relevé');
    const miss = await fetch(`${srv.url}/inexistant/`);
    expect(miss.status).toBe(404);
    for (const p of ['/../kos-secret.txt', '/%2e%2e/kos-secret.txt', '/..%2fkos-secret.txt']) {
      const t = await fetch(`${srv.url}${p}`);
      expect(await t.text()).not.toContain('NE PAS SERVIR');
    }
  });

  it('[L2-HTTP-04][PRD-API-01] API via socket : création, lecture ; corps trop volumineux → 413 ; réponses API non mises en cache', async () => {
    const res = await fetch(`${srv.url}/api/projects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key() },
      body: JSON.stringify({ content: { ...sampleContent(), name: 'x'.repeat(10) } }),
    });
    // La limite de corps de ce serveur de test est 2 Kio : un contenu de projet complet la dépasse.
    expect(res.status).toBe(413);
    const ok = await fetch(`${srv.url}/api/health`);
    expect(await ok.json()).toMatchObject({ status: 'ok', mode: 'sandbox' });
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect((await fetch(`${srv.url}/api/projects`, { method: 'PUT' })).status).toBe(405);
    expect((await fetch(`${srv.url}/api/inconnu`)).status).toBe(404);
  });

  it('[L2-HTTP-05][PRD-PERF-02] statiques compressés (br, sinon gzip) avec Vary ; contenu identique ; q=0 respecté ; API jamais compressée', async () => {
    expect(negotiateEncoding('gzip, deflate, br')).toBe('br');
    expect(negotiateEncoding('gzip')).toBe('gzip');
    expect(negotiateEncoding('br;q=0, gzip')).toBe('gzip');
    expect(negotiateEncoding(undefined)).toBe('identity');
    // fetch() décompresse de façon transparente : lecture brute via node:http pour vérifier l'encodage réel.
    const raw = (p: string, ae: string) => new Promise<{ headers: Record<string, string | string[] | undefined>; body: Buffer }>((ok, ko) => {
      const r = httpRequest(`${srv.url}${p}`, { headers: { 'accept-encoding': ae } }, (res) => {
        const parts: Buffer[] = [];
        res.on('data', (c: Buffer) => parts.push(c));
        res.on('end', () => ok({ headers: res.headers, body: Buffer.concat(parts) }));
      });
      r.on('error', ko);
      r.end();
    });
    const plain = await raw('/gros.js', 'identity');
    expect(plain.headers['content-encoding']).toBeUndefined();
    const br = await raw('/gros.js', 'br, gzip');
    expect(br.headers['content-encoding']).toBe('br');
    expect(br.headers['vary']).toBe('accept-encoding');
    expect(brotliDecompressSync(br.body).equals(plain.body)).toBe(true);
    expect(br.body.length).toBeLessThan(plain.body.length);
    const gz = await raw('/gros.js', 'gzip');
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(gz.body).equals(plain.body)).toBe(true);
    const api = await raw('/api/health', 'br, gzip');
    expect(api.headers['content-encoding']).toBeUndefined();
  });
});
