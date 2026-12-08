/**
 * Serveur HTTP local du bac à sable : 127.0.0.1 UNIQUEMENT (aucune exposition réseau), sert l'export
 * statique de l'interface et l'API. CSP stricte : scripts limités à l'origine + empreintes des scripts
 * en ligne de l'export Next (calculées à la volée), aucune connexion tierce.
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, constants as zc, gzipSync } from 'node:zlib';
import type { Logger } from './log';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/** Types textuels compressés (br > gzip). Jamais l'API : réponses porteuses de jetons, hors compression (BREACH). */
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.txt', '.svg', '.map']);
const MIN_COMPRESS_BYTES = 1024;

export type Encoding = 'br' | 'gzip' | 'identity';

/** Choix d'encodage depuis Accept-Encoding (q=0 respecté) ; br prioritaire. */
export function negotiateEncoding(accept: string | undefined): Encoding {
  if (!accept) return 'identity';
  const ok = new Set<string>();
  for (const part of accept.split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) ok.add(name);
  }
  if (ok.has('br')) return 'br';
  if (ok.has('gzip')) return 'gzip';
  return 'identity';
}

export function compress(body: Buffer, enc: Exclude<Encoding, 'identity'>): Buffer {
  return enc === 'br'
    ? brotliCompressSync(body, { params: { [zc.BROTLI_PARAM_QUALITY]: 9, [zc.BROTLI_PARAM_SIZE_HINT]: body.length } })
    : gzipSync(body, { level: 9 });
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
});

export function cspFor(scriptHashes: readonly string[]): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.map((h) => `'sha256-${h}'`).join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Empreintes SHA-256 (base64) des scripts en ligne d'un document HTML. O(taille du document). */
export function inlineScriptHashes(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (m[1]!.length > 0) out.push(createHash('sha256').update(m[1]!, 'utf8').digest('base64'));
  }
  return out;
}

export interface ServerOptions {
  readonly host: string;
  readonly port: number;
  readonly staticDir: string | null;
  readonly maxBodyBytes: number;
  readonly api: (req: Request) => Promise<Response>;
  readonly logger: Logger;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

async function readBody(req: IncomingMessage, max: number): Promise<Uint8Array | 'too_large'> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > max) return 'too_large';
    chunks.push(c as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function sendResponse(res: ServerResponse, r: Response): Promise<void> {
  const headers: Record<string, string> = { ...SECURITY_HEADERS };
  r.headers.forEach((v, k) => (headers[k] = v));
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}

export async function startServer(opts: ServerOptions): Promise<{ url: string; close(): Promise<void> }> {
  if (!LOCAL_HOSTS.has(opts.host)) throw new Error('sandbox_local_only: hôte autorisé 127.0.0.1 uniquement');
  const root = opts.staticDir ? path.resolve(opts.staticDir) : null;
  const htmlCache = new Map<string, { mtimeMs: number; body: Buffer; csp: string }>();
  const zCache = new Map<string, { mtimeMs: number; body: Buffer }>();

  const serveStatic = async (urlPath: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!root) return void sendResponse(res, new Response('Not found', { status: 404 }));
    let rel: string;
    try {
      rel = decodeURIComponent(urlPath);
    } catch {
      return void sendResponse(res, new Response('Bad request', { status: 400 }));
    }
    let file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) return void sendResponse(res, new Response('Forbidden', { status: 403 }));
    let st = await stat(file).catch(() => null);
    if (st?.isDirectory()) {
      if (!urlPath.endsWith('/')) {
        res.writeHead(308, { ...SECURITY_HEADERS, location: `${urlPath}/` });
        return void res.end();
      }
      file = path.join(file, 'index.html');
      st = await stat(file).catch(() => null);
    }
    let status = 200;
    if (!st?.isFile()) {
      file = path.join(root, '404.html');
      st = await stat(file).catch(() => null);
      status = 404;
      if (!st) return void sendResponse(res, new Response('Not found', { status: 404 }));
    }
    const ext = path.extname(file);
    const headers: Record<string, string> = { ...SECURITY_HEADERS, 'content-type': TYPES[ext] ?? 'application/octet-stream' };
    let body: Buffer;
    if (ext === '.html') {
      let c = htmlCache.get(file);
      if (!c || c.mtimeMs !== st.mtimeMs) {
        const raw = await readFile(file);
        c = { mtimeMs: st.mtimeMs, body: raw, csp: cspFor(inlineScriptHashes(raw.toString('utf8'))) };
        htmlCache.set(file, c);
      }
      body = c.body;
      headers['content-security-policy'] = c.csp;
      headers['cache-control'] = 'no-cache';
    } else {
      body = await readFile(file);
      headers['cache-control'] = urlPath.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    }
    if (COMPRESSIBLE.has(ext) && body.length >= MIN_COMPRESS_BYTES) {
      headers['vary'] = 'accept-encoding';
      const enc = negotiateEncoding(req.headers['accept-encoding'] as string | undefined);
      if (enc !== 'identity') {
        // Une entrée par fichier et encodage (remplacée si le fichier change) : taille bornée par l'export.
        const k = `${file}|${enc}`;
        let z = zCache.get(k);
        if (!z || z.mtimeMs !== st.mtimeMs) { z = { mtimeMs: st.mtimeMs, body: compress(body, enc) }; zCache.set(k, z); }
        body = z.body;
        headers['content-encoding'] = enc;
      }
    }
    headers['content-length'] = String(body.length);
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  };

  const server = createServer((req, res) => {
    void (async () => {
      const urlPath = (req.url ?? '/').split('?')[0]!;
      try {
        if (urlPath.startsWith('/api/')) {
          const method = req.method ?? 'GET';
          let body: Uint8Array | undefined;
          if (method !== 'GET' && method !== 'HEAD') {
            const b = await readBody(req, opts.maxBodyBytes);
            if (b === 'too_large') {
              return void (await sendResponse(res, new Response(JSON.stringify({ error: 'body_too_large' }), { status: 413, headers: { 'content-type': 'application/json' } })));
            }
            body = b;
          }
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const request = new Request(`http://${opts.host}:${opts.port}${req.url}`, { method, headers, ...(body ? { body: Buffer.from(body) } : {}) });
          await sendResponse(res, await opts.api(request));
        } else if (req.method === 'GET' || req.method === 'HEAD') {
          await serveStatic(urlPath, req, res);
        } else {
          await sendResponse(res, new Response('Method not allowed', { status: 405 }));
        }
      } catch (e) {
        opts.logger.error('http_unhandled', { code: e instanceof Error ? e.name : 'error' });
        if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
        res.end();
      }
    })();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, opts.host, () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port;
  return {
    url: `http://${opts.host}:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
