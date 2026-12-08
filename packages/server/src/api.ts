/**
 * Routeur de l'API bac à sable (Fetch API : Request → Response). Testable sans socket.
 * - Jetons uniquement dans l'en-tête Authorization (jamais dans l'URL : pas de fuite dans les journaux).
 * - Aucun GET ne déclenche d'envoi ni de tâche (PRD API-15) : les GET reçoivent un adaptateur e-mail qui refuse.
 * - Réponses API non mises en cache, type de contenu strict.
 */
import { bearer, OWNER_PREFIX, SHARE_PREFIX } from './crypto';
import { latestMigration } from './db';
import type { Worker } from './jobs';
import type { MailAdapter } from './mail';
import * as S from './service';
import type { Deps, ExportFile, Fail, Outcome } from './service';

type Handler = (req: Request, p: Record<string, string>, url: URL) => Promise<Response>;

interface Route {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly pattern: string;
  readonly re: RegExp;
  readonly keys: readonly string[];
  readonly handler: Handler;
}

const API_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...API_HEADERS, ...extra } });
}

function fileResponse(f: ExportFile | { mime: string; bytes: Uint8Array }, filename: string): Response {
  const body = new Uint8Array(f.bytes);
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': f.mime,
      'content-disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
      'content-length': String(body.byteLength),
      ...API_HEADERS,
    },
  });
}

const failResponse = (f: Fail): Response =>
  json(f.status, { error: f.error, ...(f.issues ? { issues: f.issues } : {}), ...(f.detail ? { detail: f.detail } : {}) });

const out = <T>(o: Outcome<T>, map: (b: T) => unknown = (b) => b): Response =>
  o.ok ? json(o.status, map(o.body), o.replayed ? { 'idempotent-replayed': 'true' } : {}) : failResponse(o);

async function readJson(req: Request, maxBytes: number): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; res: Response }> {
  const type = (req.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') return { ok: false, res: json(415, { error: 'json_required' }) };
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return { ok: false, res: json(413, { error: 'body_too_large', detail: { maxBytes } }) };
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength > maxBytes) return { ok: false, res: json(413, { error: 'body_too_large', detail: { maxBytes } }) };
  try {
    const v: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf));
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false, res: json(422, { error: 'object_expected' }) };
    return { ok: true, value: v as Record<string, unknown> };
  } catch {
    return { ok: false, res: json(400, { error: 'invalid_json' }) };
  }
}

/** Adaptateur e-mail fourni aux GET : tout envoi lève une erreur (garde-fou API-15). */
const FORBIDDEN_MAIL: MailAdapter = Object.freeze({
  name: 'sandbox_outbox' as const,
  label: 'interdit en lecture',
  deliver: async () => {
    throw new Error('mail_from_get_forbidden');
  },
});

export interface ApiOptions {
  /** Expose la boîte d'envoi bac à sable (lecture). Toujours vrai en L2 : aucun autre mode n'existe. */
  readonly sandbox: true;
}

export function createApi(deps: Deps, worker: Worker, _opts: ApiOptions = { sandbox: true }): (req: Request) => Promise<Response> {
  const readDeps: Deps = { ...deps, mail: FORBIDDEN_MAIL };
  const maxJson = deps.quotas.maxJsonBodyBytes;
  const owner = (req: Request) => bearer(req, OWNER_PREFIX);
  const share = (req: Request) => bearer(req, SHARE_PREFIX);
  const idem = (req: Request) => req.headers.get('idempotency-key');
  const fmt = (url: URL): S.ExportFormat | null => {
    const f = url.searchParams.get('format') ?? 'pdf';
    return f === 'pdf' || f === 'json' || f === 'csv' ? f : null;
  };
  const withBody = (h: (req: Request, body: Record<string, unknown>, p: Record<string, string>, url: URL) => Promise<Response>): Handler =>
    async (req, p, url) => {
      const b = await readJson(req, maxJson);
      return b.ok ? h(req, b.value, p, url) : b.res;
    };

  const routes: Route[] = [];
  const add = (method: Route['method'], pattern: string, handler: Handler) => {
    const keys: string[] = [];
    const re = new RegExp(
      '^' + pattern.replace(/:([a-zA-Z]+)/g, (_m, k: string) => (keys.push(k), '([A-Za-z0-9_-]{1,80})')) + '$',
    );
    routes.push({ method, pattern, re, keys, handler });
  };

  /* ---- Lecture (GET) : readDeps uniquement ---- */
  add('GET', '/api/health', async () => json(200, { status: 'ok', mode: 'sandbox', schema: latestMigration(), mail: deps.mail.label }));
  add('GET', '/api/projects/:id', async (req, p) => out(await S.getProject(readDeps, owner(req), p.id!)));
  add('GET', '/api/projects/:id/revisions', async (req, p) => out(await S.listRevisions(readDeps, owner(req), p.id!)));
  add('GET', '/api/projects/:id/revisions/:rev', async (req, p) => {
    const rev = Number(p.rev);
    return Number.isSafeInteger(rev) && rev >= 1 ? out(await S.getRevision(readDeps, owner(req), p.id!, rev)) : json(422, { error: 'invalid_revision' });
  });
  add('GET', '/api/projects/:id/files', async (req, p) => out(await S.listFiles(readDeps, owner(req), p.id!)));
  add('GET', '/api/projects/:id/files/:fid', async (req, p) => {
    const r = await S.downloadFile(readDeps, owner(req), p.id!, p.fid!);
    return r.ok ? fileResponse(r.body, p.fid!) : failResponse(r);
  });
  add('GET', '/api/projects/:id/passports', async (req, p) => out(await S.listPassports(readDeps, owner(req), p.id!)));
  add('GET', '/api/projects/:id/share-grants', async (req, p) => out(await S.listShareGrants(readDeps, owner(req), p.id!)));
  add('GET', '/api/projects/:id/data-export', async (req, p) => {
    const r = await S.exportUserData(readDeps, owner(req), p.id!);
    return r.ok ? json(200, r.body, { 'content-disposition': 'attachment; filename="kitchenos-mes-donnees.json"' }) : failResponse(r);
  });
  add('GET', '/api/passports/:pid', async (req, p) => out(await S.getPassport(readDeps, owner(req), p.pid!)));
  add('GET', '/api/passports/:pid/export', async (req, p, url) => {
    const f = fmt(url);
    if (!f) return json(422, { error: 'invalid_format' });
    const r = await S.exportPassport(readDeps, owner(req), p.pid!, f);
    return r.ok ? fileResponse(r.body, r.body.filename) : failResponse(r);
  });
  add('GET', '/api/shared', async (req) => out(await S.viewShared(readDeps, share(req))));
  add('GET', '/api/shared/export', async (req, _p, url) => {
    const f = fmt(url);
    if (!f) return json(422, { error: 'invalid_format' });
    const r = await S.exportShared(readDeps, share(req), f);
    return r.ok ? fileResponse(r.body, r.body.filename) : failResponse(r);
  });
  add('GET', '/api/shared/files/:fid', async (req, p) => {
    const r = await S.downloadSharedFile(readDeps, share(req), p.fid!);
    return r.ok ? fileResponse(r.body, p.fid!) : failResponse(r);
  });
  add('GET', '/api/sandbox/outbox', async () => out(await S.listOutbox(readDeps)));

  /* ---- Commandes ---- */
  add('POST', '/api/projects', withBody(async (req, b) =>
    out(await S.createProject(deps, b, idem(req)), (r) => {
      const ownerToken = S.ownerTokenFor(deps, r.credentialId);
      // Le jeton propriétaire voyage dans le FRAGMENT du lien de reprise : jamais envoyé au serveur par le navigateur.
      return { project: r.project, ownerToken, resumePath: `/reprendre/#k=${r.project.id}.${ownerToken}` };
    }),
  ));
  add('PATCH', '/api/projects/:id/revisions', withBody(async (req, b, p) => out(await S.commitRevision(deps, owner(req), p.id!, b, idem(req)))));
  add('POST', '/api/projects/:id/validate', withBody(async (req, b, p) => out(await S.validateProject(readDeps, owner(req), p.id!, b))));
  add('POST', '/api/projects/:id/files', async (req, p, url) => {
    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > deps.quotas.maxFileBytes) return json(413, { error: 'file_too_large', detail: { maxBytes: deps.quotas.maxFileBytes } });
    const bytes = new Uint8Array(await req.arrayBuffer());
    return out(await S.uploadFile(deps, owner(req), p.id!, { kind: url.searchParams.get('kind'), declaredType: req.headers.get('content-type'), bytes }, idem(req)));
  });
  add('DELETE', '/api/projects/:id/files/:fid', async (req, p) => out(await S.deleteFile(deps, owner(req), p.id!, p.fid!, idem(req))));
  add('POST', '/api/projects/:id/passports', withBody(async (req, b, p) => {
    const r = await S.requestPassport(deps, owner(req), p.id!, b, idem(req));
    if (r.ok) worker.kick();
    return out(r);
  }));
  add('POST', '/api/projects/:id/share-grants', withBody(async (req, b, p) => {
    const r = await S.createShareGrant(deps, owner(req), p.id!, b, idem(req));
    if (r.ok) worker.kick();
    return out(r, (x) => {
      const shareToken = S.shareTokenFor(deps, x.grant.grantId);
      return { grant: x.grant, shareToken, sharePath: `/partage/#t=${shareToken}` };
    });
  }));
  add('DELETE', '/api/share-grants/:gid', async (req, p) => out(await S.revokeShareGrant(deps, owner(req), p.gid!, idem(req))));
  add('DELETE', '/api/projects/:id', withBody(async (req, b, p) => out(await S.deleteProject(deps, owner(req), p.id!, b, idem(req)))));

  return async (req: Request): Promise<Response> => {
    const t0 = performance.now();
    const url = new URL(req.url);
    let route: Route | undefined;
    let params: Record<string, string> = {};
    let methodMismatch = false;
    for (const r of routes) {
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      if (r.method !== req.method) {
        methodMismatch = true;
        continue;
      }
      route = r;
      params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]!]));
      break;
    }
    let res: Response;
    try {
      res = route ? await route.handler(req, params, url) : methodMismatch ? json(405, { error: 'method_not_allowed' }) : json(404, { error: 'no_route' });
    } catch (e) {
      deps.logger.error('unhandled', { route: route?.pattern ?? 'none', code: e instanceof Error ? e.name : 'error' });
      res = json(500, { error: 'internal' });
    }
    deps.logger.info('request', { method: req.method, route: route?.pattern ?? 'none', status: res.status, ms: Math.round(performance.now() - t0) });
    return res;
  };
}

/** Table des routes (documentation générée et test de contrat). */
export const ROUTE_TABLE: readonly { method: string; pattern: string; auth: string; idempotencyKey: boolean }[] = Object.freeze([
  { method: 'GET', pattern: '/api/health', auth: 'aucune', idempotencyKey: false },
  { method: 'POST', pattern: '/api/projects', auth: 'aucune (création sans compte)', idempotencyKey: true },
  { method: 'GET', pattern: '/api/projects/:id', auth: 'propriétaire', idempotencyKey: false },
  { method: 'GET', pattern: '/api/projects/:id/revisions', auth: 'propriétaire', idempotencyKey: false },
  { method: 'GET', pattern: '/api/projects/:id/revisions/:rev', auth: 'propriétaire', idempotencyKey: false },
  { method: 'PATCH', pattern: '/api/projects/:id/revisions', auth: 'propriétaire', idempotencyKey: true },
  { method: 'POST', pattern: '/api/projects/:id/validate', auth: 'propriétaire', idempotencyKey: false },
  { method: 'POST', pattern: '/api/projects/:id/files', auth: 'propriétaire', idempotencyKey: true },
  { method: 'GET', pattern: '/api/projects/:id/files', auth: 'propriétaire', idempotencyKey: false },
  { method: 'GET', pattern: '/api/projects/:id/files/:fid', auth: 'propriétaire', idempotencyKey: false },
  { method: 'DELETE', pattern: '/api/projects/:id/files/:fid', auth: 'propriétaire', idempotencyKey: true },
  { method: 'POST', pattern: '/api/projects/:id/passports', auth: 'propriétaire', idempotencyKey: true },
  { method: 'GET', pattern: '/api/projects/:id/passports', auth: 'propriétaire', idempotencyKey: false },
  { method: 'GET', pattern: '/api/passports/:pid', auth: 'propriétaire', idempotencyKey: false },
  { method: 'GET', pattern: '/api/passports/:pid/export', auth: 'propriétaire', idempotencyKey: false },
  { method: 'POST', pattern: '/api/projects/:id/share-grants', auth: 'propriétaire + consentement', idempotencyKey: true },
  { method: 'GET', pattern: '/api/projects/:id/share-grants', auth: 'propriétaire', idempotencyKey: false },
  { method: 'DELETE', pattern: '/api/share-grants/:gid', auth: 'propriétaire', idempotencyKey: true },
  { method: 'GET', pattern: '/api/shared', auth: 'lien de partage', idempotencyKey: false },
  { method: 'GET', pattern: '/api/shared/export', auth: 'lien de partage', idempotencyKey: false },
  { method: 'GET', pattern: '/api/shared/files/:fid', auth: 'lien de partage', idempotencyKey: false },
  { method: 'GET', pattern: '/api/projects/:id/data-export', auth: 'propriétaire', idempotencyKey: false },
  { method: 'DELETE', pattern: '/api/projects/:id', auth: 'propriétaire + confirmation', idempotencyKey: true },
  { method: 'GET', pattern: '/api/sandbox/outbox', auth: 'bac à sable local', idempotencyKey: false },
]);
