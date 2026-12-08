/**
 * Logique métier du bac à sable L2 (PRD V3 §5) sur PostgreSQL. Aucune requête sortante.
 * Toutes les commandes : authentification → droits/tenant → clé d'idempotence → schéma → révision.
 * Codes : 401 jeton absent/invalide · 403 autre tenant · 404 absent · 409 conflit d'état/révision ·
 * 410 lien révoqué/expiré · 413 quota · 415 type de fichier · 422 données invalides.
 */
import type { Issue, ProjectContent, ProjectOrigin, ProjectStatus } from '@kitchenos/domain';
import { canonicalJson, contentChecksum, migrateContent, parseProjectContent, sha256Hex, stampPreferenceRevisions } from '@kitchenos/domain';
import { buildJsonExport, buildReentrySheet, buildSnapshot, reentryCsv, renderPassportPdf } from '@kitchenos/passport';
import type { PassportExport, PassportSnapshot } from '@kitchenos/passport';
import { evaluateProject, summarize } from '@kitchenos/rules';
import type { Quotas } from './config';
import { SHARE_POLICY } from './config';
import { newId, OWNER_PREFIX, SHARE_PREFIX, tokenHash } from './crypto';
import { createHmac } from 'node:crypto';
import type { Db, Queryable } from './db';
import { sniffMime, stripMetadata } from './files';
import type { Logger } from './log';
import type { MailAdapter } from './mail';
import { SANDBOX_LABEL } from './mail';

export interface Clock {
  now(): Date;
}

export interface Deps {
  readonly db: Db;
  readonly clock: Clock;
  readonly serverKey: Uint8Array;
  readonly mail: MailAdapter;
  readonly logger: Logger;
  readonly quotas: Quotas;
  /** Base des liens envoyés (ex. http://127.0.0.1:3100). */
  readonly publicBaseUrl: string;
}

export type Fail = {
  readonly ok: false;
  readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 422;
  readonly error: string;
  readonly issues?: readonly Issue[];
  readonly detail?: Record<string, unknown>;
};
export type Ok<T> = { readonly ok: true; readonly status: 200 | 201 | 202; readonly body: T; readonly replayed: boolean };
export type Outcome<T> = Ok<T> | Fail;

const fail = (status: Fail['status'], error: string, extra: Partial<Pick<Fail, 'issues' | 'detail'>> = {}): Fail => ({ ok: false, status, error, ...extra });
const ok = <T>(status: Ok<T>['status'], body: T): Ok<T> => ({ ok: true, status, body, replayed: false });

/* ------------------------------- Jetons ------------------------------- */

const derive = (deps: Deps, kind: 'owner' | 'share', id: string): string =>
  (kind === 'owner' ? OWNER_PREFIX : SHARE_PREFIX) + createHmac('sha256', deps.serverKey).update(`${kind}|${id}`).digest('base64url');

export const ownerTokenFor = (deps: Deps, credentialId: string) => derive(deps, 'owner', credentialId);
export const shareTokenFor = (deps: Deps, grantId: string) => derive(deps, 'share', grantId);

export interface OwnerAuth {
  readonly credentialId: string;
  readonly tenantId: string;
  readonly projectId: string;
}

/** Résout un jeton propriétaire puis vérifie le droit sur l'objet demandé (PRD SEC-07). */
export async function authorizeOwner(q: Queryable, token: string | null, projectId: string): Promise<OwnerAuth | Fail> {
  if (!token) return fail(401, 'unauthenticated');
  const r = await q.query<{ id: string; tenant_id: string; project_id: string }>(
    'select id, tenant_id, project_id from credentials where token_hash = $1 and revoked_at is null',
    [await tokenHash(token)],
  );
  const c = r.rows[0];
  if (!c) return fail(401, 'unauthenticated');
  if (c.project_id === projectId) return { credentialId: c.id, tenantId: c.tenant_id, projectId };
  const p = await q.query<{ tenant_id: string }>('select tenant_id from projects where id = $1', [projectId]);
  if (!p.rows[0]) return fail(404, 'not_found');
  return fail(403, 'forbidden');
}

export const isFail = (x: unknown): x is Fail => typeof x === 'object' && x !== null && (x as Fail).ok === false;

/* ------------------------------- Idempotence ------------------------------- */

/**
 * Exécute `run` au plus une fois par (portée, clé) : réservation de la clé puis exécution dans la même
 * transaction. Rejeu = même réponse ; même clé avec une autre charge = 422 (PRD API-14, SEC-04).
 */
export async function idempotent<T>(
  deps: Deps,
  scope: string,
  key: string | null,
  payload: unknown,
  run: (tx: Queryable) => Promise<Outcome<T>>,
): Promise<Outcome<T>> {
  if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) return fail(422, 'idempotency_key_required');
  const fingerprint = `sha256:${await sha256Hex(canonicalJson(payload))}`;
  return deps.db.transaction(async (tx) => {
    const claim = await tx.query(
      `insert into idempotency_keys (scope, key, fingerprint, status, response, created_at)
       values ($1,$2,$3,0,'{}'::jsonb,$4) on conflict do nothing returning key`,
      [scope, key, fingerprint, deps.clock.now().toISOString()],
    );
    if (claim.rows.length === 0) {
      const prev = (
        await tx.query<{ fingerprint: string; status: number; response: T }>('select fingerprint, status, response from idempotency_keys where scope=$1 and key=$2', [scope, key])
      ).rows[0]!;
      if (prev.fingerprint !== fingerprint) return fail(422, 'idempotency_key_reuse');
      if (prev.status === 0) return fail(409, 'request_in_progress');
      return { ok: true, status: prev.status as Ok<T>['status'], body: prev.response, replayed: true };
    }
    const out = await run(tx);
    if (out.ok) {
      await tx.query('update idempotency_keys set status=$3, response=$4 where scope=$1 and key=$2', [scope, key, out.status, JSON.stringify(out.body)]);
    } else {
      await tx.query('delete from idempotency_keys where scope=$1 and key=$2', [scope, key]);
    }
    return out;
  });
}

/* ------------------------------- Projets ------------------------------- */

export interface ProjectView {
  readonly id: string;
  readonly origin: ProjectOrigin;
  readonly originRef: string | null;
  readonly status: ProjectStatus;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Empreinte du contenu STOCKÉ (jamais réécrit) ; `content` est sa lecture au schéma courant. */
  readonly contentChecksum: string;
  readonly content: ProjectContent;
  /** Version de schéma d'origine si le contenu stocké a été migré à la lecture ; null sinon. */
  readonly migratedFromSchema: number | null;
}

const iso = (d: Date | string): string => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

/**
 * Migration à la lecture (ADR-003) : le contenu stocké n'est jamais réécrit ; il est lu au schéma courant.
 * Déterministe : l'horodatage de migration est la date de création de la révision (même révision → même lecture).
 */
function upgradeStored(raw: unknown, revisionCreatedAt: Date | string): { content: ProjectContent; migratedFromSchema: number | null } {
  const m = migrateContent(raw, iso(revisionCreatedAt));
  return { content: m.content as ProjectContent, migratedFromSchema: m.migrated ? m.from : null };
}

async function loadProject(q: Queryable, projectId: string): Promise<ProjectView | null> {
  const r = await q.query<{
    id: string; origin: ProjectOrigin; origin_ref: string | null; status: ProjectStatus; revision: number;
    created_at: Date; updated_at: Date; content: unknown; content_checksum: string; rev_created_at: Date;
  }>(
    `select p.id, p.origin, p.origin_ref, p.status, p.revision, p.created_at, p.updated_at, r.content, r.content_checksum, r.created_at as rev_created_at
     from projects p join revisions r on r.project_id = p.id and r.revision = p.revision where p.id = $1`,
    [projectId],
  );
  const p = r.rows[0];
  if (!p) return null;
  return {
    id: p.id, origin: p.origin, originRef: p.origin_ref, status: p.status, revision: p.revision,
    createdAt: iso(p.created_at), updatedAt: iso(p.updated_at), contentChecksum: p.content_checksum,
    ...upgradeStored(p.content, p.rev_created_at),
  };
}

/** Vérifie que chaque fichier référencé existe dans le projet avec la même empreinte, taille et type. */
async function checkFileRefs(q: Queryable, projectId: string, c: ProjectContent): Promise<Issue[]> {
  const issues: Issue[] = [];
  if (c.sources.files.length === 0) return issues;
  const rows = (
    await q.query<{ id: string; sha256: string; size_bytes: number; mime: string }>('select id, sha256, size_bytes, mime from files where project_id = $1', [projectId])
  ).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  c.sources.files.forEach((f, i) => {
    const r = byId.get(f.fileId);
    if (!r) issues.push({ path: `$.sources.files[${i}].fileId`, code: 'dangling_file', message: 'fichier inexistant dans ce projet' });
    else if (r.sha256 !== f.sha256 || r.size_bytes !== f.sizeBytes || r.mime !== f.mime) {
      issues.push({ path: `$.sources.files[${i}]`, code: 'file_mismatch', message: 'empreinte, taille ou type différent du fichier stocké' });
    }
  });
  return issues;
}

const ORIGINS: readonly ProjectOrigin[] = ['kitchenos_acquisition', 'partner_link', 'unknown'];

export async function createProject(
  deps: Deps,
  input: { content?: unknown; origin?: unknown; originRef?: unknown },
  idemKey: string | null,
): Promise<Outcome<{ project: ProjectView; credentialId: string }>> {
  const origin = (input.origin ?? 'kitchenos_acquisition') as ProjectOrigin;
  if (!ORIGINS.includes(origin)) return fail(422, 'invalid_origin');
  const originRef = input.originRef ?? null;
  if (originRef !== null && (typeof originRef !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(originRef))) return fail(422, 'invalid_origin_ref');
  // Portée anonyme : création sans compte (PRD P-01, V2 §3 A). La clé est choisie par le client.
  return idempotent(deps, 'anonymous:create_project', idemKey, input, async (tx) => {
    const parsed = parseProjectContent(input.content);
    if (!parsed.ok) return fail(422, 'invalid_content', { issues: parsed.issues });
    if (parsed.value.sources.files.length > 0) {
      return fail(422, 'invalid_content', { issues: [{ path: '$.sources.files', code: 'dangling_file', message: 'téléverser les fichiers après création du projet' }] });
    }
    const now = deps.clock.now().toISOString();
    const tenantId = newId('ten');
    const projectId = newId('prj');
    const credentialId = newId('cred');
    const content = stampPreferenceRevisions(null, parsed.value, 1);
    await tx.query('insert into tenants (id, kind, created_at) values ($1, $2, $3)', [tenantId, 'personal', now]);
    await tx.query(
      `insert into projects (id, tenant_id, origin, origin_ref, status, revision, created_at, updated_at) values ($1,$2,$3,$4,'draft',1,$5,$5)`,
      [projectId, tenantId, origin, originRef, now],
    );
    await tx.query(
      'insert into revisions (project_id, revision, schema_version, content, content_checksum, created_at) values ($1,1,$2,$3,$4,$5)',
      [projectId, content.schemaVersion, JSON.stringify(content), await contentChecksum(content), now],
    );
    await tx.query('insert into credentials (id, tenant_id, project_id, role, token_hash, created_at) values ($1,$2,$3,$4,$5,$6)', [
      credentialId, tenantId, projectId, 'owner', await tokenHash(ownerTokenFor(deps, credentialId)), now,
    ]);
    return ok(201, { project: (await loadProject(tx, projectId))!, credentialId });
  });
}

export async function getProject(deps: Deps, token: string | null, projectId: string): Promise<Outcome<{ project: ProjectView }>> {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const project = await loadProject(deps.db, projectId);
  return project ? ok(200, { project }) : fail(404, 'not_found');
}

export async function listRevisions(deps: Deps, token: string | null, projectId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const rows = (
    await deps.db.query<{ revision: number; created_at: Date; content_checksum: string }>(
      'select revision, created_at, content_checksum from revisions where project_id = $1 order by revision',
      [projectId],
    )
  ).rows;
  return ok(200, { revisions: rows.map((r) => ({ revision: r.revision, createdAt: iso(r.created_at), contentChecksum: r.content_checksum })) });
}

export async function getRevision(deps: Deps, token: string | null, projectId: string, revision: number) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const r = (
    await deps.db.query<{ content: unknown; content_checksum: string; created_at: Date }>(
      'select content, content_checksum, created_at from revisions where project_id = $1 and revision = $2',
      [projectId, revision],
    )
  ).rows[0];
  return r ? ok(200, { revision, createdAt: iso(r.created_at), contentChecksum: r.content_checksum, ...upgradeStored(r.content, r.created_at) }) : fail(404, 'not_found');
}

export async function commitRevision(
  deps: Deps,
  token: string | null,
  projectId: string,
  input: { expectedRevision?: unknown; content?: unknown },
  idemKey: string | null,
): Promise<Outcome<{ project: ProjectView }>> {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const expected = input.expectedRevision;
  if (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 1) return fail(422, 'invalid_expected_revision');
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'commit', ...input }, async (tx) => {
    const parsed = parseProjectContent(input.content);
    if (!parsed.ok) return fail(422, 'invalid_content', { issues: parsed.issues });
    const fileIssues = await checkFileRefs(tx, projectId, parsed.value);
    if (fileIssues.length) return fail(422, 'invalid_content', { issues: fileIssues });
    const prevRow = (await tx.query<{ content: unknown; created_at: Date }>('select content, created_at from revisions where project_id=$1 and revision=$2', [projectId, expected])).rows[0];
    const prev = prevRow ? upgradeStored(prevRow.content, prevRow.created_at) : null;
    const now = deps.clock.now().toISOString();
    const bumped = await tx.query<{ revision: number }>(
      'update projects set revision = revision + 1, updated_at = $3 where id = $1 and revision = $2 returning revision',
      [projectId, expected, now],
    );
    if (bumped.rows.length === 0) {
      const cur = (await tx.query<{ revision: number }>('select revision from projects where id=$1', [projectId])).rows[0];
      return fail(409, 'stale_revision', { detail: { currentRevision: cur?.revision ?? null } });
    }
    const next = bumped.rows[0]!.revision;
    const content = stampPreferenceRevisions(prev?.content ?? null, parsed.value, next);
    await tx.query(
      'insert into revisions (project_id, revision, schema_version, content, content_checksum, created_at) values ($1,$2,$3,$4,$5,$6)',
      [projectId, next, content.schemaVersion, JSON.stringify(content), await contentChecksum(content), now],
    );
    return ok(200, { project: (await loadProject(tx, projectId))! });
  });
}

/** Contrôles locaux sur une révision ou un brouillon non enregistré. Requête pure, sans effet de bord. */
export async function validateProject(deps: Deps, token: string | null, projectId: string, input: { revision?: unknown; content?: unknown }) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  let content: ProjectContent;
  let revision: number | null = null;
  if (input.content !== undefined) {
    const parsed = parseProjectContent(input.content);
    if (!parsed.ok) return fail(422, 'invalid_content', { issues: parsed.issues });
    content = parsed.value;
  } else {
    const r = await getRevision(deps, token, projectId, typeof input.revision === 'number' ? input.revision : (await loadProject(deps.db, projectId))!.revision);
    if (!r.ok) return r;
    content = r.body.content;
    revision = r.body.revision;
  }
  // Pièce (L1) + implantation (L3), catalogue générique ; jamais de verdict global.
  const evaluation = evaluateProject(content);
  const summary = summarize(evaluation.results);
  return ok(200, {
    revision, rulesetId: evaluation.rulesetId, rulesetVersion: evaluation.rulesetVersion, rulesets: evaluation.rulesets,
    catalog: evaluation.catalog, counts: summary.counts, results: evaluation.results,
  });
}

/* ------------------------------- Statut du projet ------------------------------- */

/** draft → ready_to_share (un Passport prêt : dossier, PAS faisabilité) → shared (un partage actif). */
export function deriveStatus(hasReadyPassport: boolean, hasActiveGrant: boolean): ProjectStatus {
  return hasActiveGrant ? 'shared' : hasReadyPassport ? 'ready_to_share' : 'draft';
}

async function expireGrants(q: Queryable, projectId: string, now: Date): Promise<void> {
  await q.query(`update share_grants set status='expired' where project_id=$1 and status='active' and expires_at <= $2`, [projectId, now.toISOString()]);
}

export async function refreshStatus(q: Queryable, projectId: string, now: Date): Promise<ProjectStatus> {
  await expireGrants(q, projectId, now);
  const r = (
    await q.query<{ ready: boolean; active: boolean }>(
      `select exists(select 1 from passports where project_id=$1 and status='ready') as ready,
              exists(select 1 from share_grants where project_id=$1 and status='active') as active`,
      [projectId],
    )
  ).rows[0]!;
  const status = deriveStatus(r.ready, r.active);
  await q.query('update projects set status=$2 where id=$1', [projectId, status]);
  return status;
}

/* ------------------------------- Fichiers ------------------------------- */

const FILE_KINDS = ['photo', 'plan_pdf', 'sketch', 'other_document'];

export interface FileView {
  readonly fileId: string;
  readonly kind: string;
  readonly mime: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly metadataStripped: boolean;
  readonly createdAt: string;
}

export async function uploadFile(
  deps: Deps,
  token: string | null,
  projectId: string,
  input: { kind: string | null; declaredType: string | null; bytes: Uint8Array },
  idemKey: string | null,
): Promise<Outcome<{ file: FileView }>> {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  if (!input.kind || !FILE_KINDS.includes(input.kind)) return fail(422, 'invalid_kind');
  if (input.bytes.length === 0) return fail(422, 'empty_file');
  if (input.bytes.length > deps.quotas.maxFileBytes) return fail(413, 'file_too_large', { detail: { maxBytes: deps.quotas.maxFileBytes } });
  const declared = (input.declaredType ?? '').split(';')[0]!.trim().toLowerCase();
  const sniffed = sniffMime(input.bytes);
  if (!sniffed) return fail(415, 'unsupported_type');
  if (declared !== sniffed) return fail(415, 'mime_mismatch', { detail: { declared, detected: sniffed } });
  const digestIn = await sha256Hex(input.bytes);
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'upload', kind: input.kind, sha256: digestIn }, async (tx) => {
    const usage = (
      await tx.query<{ n: number; bytes: string | number | null }>('select count(*)::int as n, coalesce(sum(size_bytes),0)::bigint as bytes from files where project_id=$1', [projectId])
    ).rows[0]!;
    const stripped = stripMetadata(sniffed, input.bytes);
    if (!stripped.ok) return fail(422, 'corrupt_file', { detail: { reason: stripped.reason } });
    if (usage.n + 1 > deps.quotas.maxFilesPerProject || Number(usage.bytes) + stripped.bytes.length > deps.quotas.maxBytesPerProject) {
      return fail(413, 'quota_exceeded', { detail: { maxFiles: deps.quotas.maxFilesPerProject, maxBytes: deps.quotas.maxBytesPerProject } });
    }
    const id = newId('fil');
    const sha = await sha256Hex(stripped.bytes);
    const now = deps.clock.now().toISOString();
    await tx.query(
      `insert into files (id, project_id, tenant_id, kind, mime, size_bytes, sha256, metadata_stripped, bytes, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, projectId, auth.tenantId, input.kind, sniffed, stripped.bytes.length, sha, stripped.stripped, stripped.bytes, now],
    );
    return ok(201, { file: { fileId: id, kind: input.kind!, mime: sniffed, sizeBytes: stripped.bytes.length, sha256: sha, metadataStripped: stripped.stripped, createdAt: now } });
  });
}

export async function listFiles(deps: Deps, token: string | null, projectId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const rows = (
    await deps.db.query<{ id: string; kind: string; mime: string; size_bytes: number; sha256: string; metadata_stripped: boolean; created_at: Date }>(
      'select id, kind, mime, size_bytes, sha256, metadata_stripped, created_at from files where project_id=$1 order by created_at, id',
      [projectId],
    )
  ).rows;
  return ok(200, {
    files: rows.map((r) => ({ fileId: r.id, kind: r.kind, mime: r.mime, sizeBytes: r.size_bytes, sha256: r.sha256, metadataStripped: r.metadata_stripped, createdAt: iso(r.created_at) })),
    quotas: deps.quotas,
  });
}

export async function readFileBytes(q: Queryable, projectId: string, fileId: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const r = (await q.query<{ mime: string; bytes: Uint8Array }>('select mime, bytes from files where project_id=$1 and id=$2', [projectId, fileId])).rows[0];
  return r ?? null;
}

export async function downloadFile(deps: Deps, token: string | null, projectId: string, fileId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const f = await readFileBytes(deps.db, projectId, fileId);
  return f ? ok(200, f) : fail(404, 'not_found');
}

export async function deleteFile(deps: Deps, token: string | null, projectId: string, fileId: string, idemKey: string | null) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'delete_file', fileId }, async (tx) => {
    const cur = await loadProject(tx, projectId);
    if (cur?.content.sources.files.some((f) => f.fileId === fileId)) return fail(409, 'file_referenced');
    const r = await tx.query('delete from files where project_id=$1 and id=$2 returning id', [projectId, fileId]);
    return r.rows.length ? ok(200, { deleted: true, fileId }) : fail(404, 'not_found');
  });
}

/* ------------------------------- Passports ------------------------------- */

export interface PassportView {
  readonly passportId: string;
  readonly revision: number;
  readonly status: 'queued' | 'ready' | 'failed';
  readonly createdAt: string;
  readonly readyAt: string | null;
}

const passportView = (r: { id: string; revision: number; status: PassportView['status']; created_at: Date; ready_at: Date | null }): PassportView => ({
  passportId: r.id, revision: r.revision, status: r.status, createdAt: iso(r.created_at), readyAt: r.ready_at ? iso(r.ready_at) : null,
});

export async function requestPassport(deps: Deps, token: string | null, projectId: string, input: { revision?: unknown }, idemKey: string | null) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'passport', ...input }, async (tx) => {
    const cur = (await tx.query<{ revision: number }>('select revision from projects where id=$1', [projectId])).rows[0]!;
    const revision = input.revision === undefined ? cur.revision : input.revision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 || revision > cur.revision) return fail(422, 'invalid_revision');
    const rev = (await tx.query<{ content_checksum: string }>('select content_checksum from revisions where project_id=$1 and revision=$2', [projectId, revision])).rows[0]!;
    const id = newId('pp');
    const jobId = newId('job');
    const now = deps.clock.now().toISOString();
    await tx.query(
      `insert into passports (id, project_id, tenant_id, revision, status, revision_checksum, created_at) values ($1,$2,$3,$4,'queued',$5,$6)`,
      [id, projectId, auth.tenantId, revision, rev.content_checksum, now],
    );
    await tx.query(
      `insert into jobs (id, kind, project_id, ref_id, status, created_at, updated_at) values ($1,'render_passport',$2,$3,'queued',$4,$4)`,
      [jobId, projectId, id, now],
    );
    return ok(202, { passport: { passportId: id, revision, status: 'queued' as const, createdAt: now, readyAt: null }, job: { jobId, status: 'queued' as const } });
  });
}

async function passportRow(q: Queryable, passportId: string) {
  return (
    await q.query<{ id: string; project_id: string; revision: number; status: PassportView['status']; created_at: Date; ready_at: Date | null; export_json: PassportExport | null; pdf: Uint8Array | null; csv: string | null }>(
      'select id, project_id, revision, status, created_at, ready_at, export_json, pdf, csv from passports where id=$1',
      [passportId],
    )
  ).rows[0];
}

export async function listPassports(deps: Deps, token: string | null, projectId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const rows = (
    await deps.db.query<{ id: string; revision: number; status: PassportView['status']; created_at: Date; ready_at: Date | null }>(
      'select id, revision, status, created_at, ready_at from passports where project_id=$1 order by created_at, id',
      [projectId],
    )
  ).rows;
  return ok(200, { passports: rows.map(passportView) });
}

export async function getPassport(deps: Deps, token: string | null, passportId: string) {
  const row = await passportRow(deps.db, passportId);
  if (!row) return token ? fail(404, 'not_found') : fail(401, 'unauthenticated');
  const auth = await authorizeOwner(deps.db, token, row.project_id);
  if (isFail(auth)) return auth;
  return ok(200, { passport: passportView(row), projectId: row.project_id });
}

export type ExportFormat = 'pdf' | 'json' | 'csv';
export interface ExportFile {
  readonly mime: string;
  readonly filename: string;
  readonly bytes: Uint8Array;
}

function exportFile(row: NonNullable<Awaited<ReturnType<typeof passportRow>>>, format: ExportFormat): ExportFile | Fail {
  if (row.status === 'failed') return fail(409, 'passport_failed');
  if (row.status !== 'ready') return fail(409, 'passport_not_ready');
  const base = `kitchenos-passport-r${row.revision}`;
  if (format === 'pdf') return { mime: 'application/pdf', filename: `${base}.pdf`, bytes: row.pdf! };
  if (format === 'json') return { mime: 'application/json', filename: `${base}.json`, bytes: new TextEncoder().encode(JSON.stringify(row.export_json, null, 2) + '\n') };
  return { mime: 'text/csv; charset=utf-8', filename: `kitchenos-fiche-ressaisie-r${row.revision}.csv`, bytes: new TextEncoder().encode(row.csv!) };
}

export async function exportPassport(deps: Deps, token: string | null, passportId: string, format: ExportFormat) {
  const row = await passportRow(deps.db, passportId);
  if (!row) return token ? fail(404, 'not_found') : fail(401, 'unauthenticated');
  const auth = await authorizeOwner(deps.db, token, row.project_id);
  if (isFail(auth)) return auth;
  const f = exportFile(row, format);
  return isFail(f) ? f : ok(200, f);
}

/** Tâche asynchrone : rend le Passport d'une révision figée (PDF + JSON + fiche CSV). */
export async function renderPassportJob(deps: Deps, passportId: string): Promise<void> {
  const row = (await deps.db.query<{ project_id: string; revision: number }>('select project_id, revision from passports where id=$1', [passportId])).rows[0];
  if (!row) return;
  const revs = (
    await deps.db.query<{ revision: number; created_at: Date; content_checksum: string; content: unknown }>(
      'select revision, created_at, content_checksum, case when revision = $2 then content else null end as content from revisions where project_id=$1 and revision <= $2 order by revision',
      [row.project_id, row.revision],
    )
  ).rows;
  const last = revs[revs.length - 1]!;
  const sourceSchemaVersion = (last.content as { schemaVersion?: unknown }).schemaVersion;
  const { content } = upgradeStored(last.content, last.created_at);
  const generatedAt = deps.clock.now().toISOString();
  const snapshot: PassportSnapshot = await buildSnapshot({
    projectId: row.project_id,
    revision: row.revision,
    content,
    generatedAt,
    ...(typeof sourceSchemaVersion === 'number' ? { sourceSchemaVersion } : {}),
    history: revs.map((r) => ({ revision: r.revision, createdAt: iso(r.created_at), contentChecksum: r.content_checksum })),
  });
  const pdf = await renderPassportPdf(snapshot, content);
  const exp = await buildJsonExport(snapshot, content);
  const csv = reentryCsv(buildReentrySheet(snapshot, content));
  await deps.db.transaction(async (tx) => {
    await tx.query(`update passports set status='ready', snapshot=$2, export_json=$3, pdf=$4, csv=$5, ready_at=$6 where id=$1`, [
      passportId, JSON.stringify(snapshot), JSON.stringify(exp), pdf, csv, generatedAt,
    ]);
    await refreshStatus(tx, row.project_id, deps.clock.now());
  });
}

/* ------------------------------- Partages ------------------------------- */

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export interface GrantView {
  readonly grantId: string;
  readonly passportId: string;
  readonly revision: number;
  readonly recipientEmail: string;
  readonly status: 'active' | 'revoked' | 'expired';
  readonly consentAt: string;
  readonly consentVersion: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly revokedAt: string | null;
}

type GrantRow = {
  id: string; project_id: string; passport_id: string; revision: number; recipient_email: string; status: GrantView['status'];
  consent_at: Date; consent_version: string; consent_statement: string; created_at: Date; expires_at: Date; revoked_at: Date | null;
};

const grantView = (g: GrantRow): GrantView => ({
  grantId: g.id, passportId: g.passport_id, revision: g.revision, recipientEmail: g.recipient_email, status: g.status,
  consentAt: iso(g.consent_at), consentVersion: g.consent_version, createdAt: iso(g.created_at), expiresAt: iso(g.expires_at),
  revokedAt: g.revoked_at ? iso(g.revoked_at) : null,
});

const GRANT_SELECT = `select g.id, g.project_id, g.passport_id, p.revision, g.recipient_email, g.status, g.consent_at, g.consent_version,
  g.consent_statement, g.created_at, g.expires_at, g.revoked_at from share_grants g join passports p on p.id = g.passport_id`;

export async function createShareGrant(
  deps: Deps,
  token: string | null,
  projectId: string,
  input: { passportId?: unknown; recipientEmail?: unknown; consent?: unknown; expiresInDays?: unknown },
  idemKey: string | null,
): Promise<Outcome<{ grant: GrantView }>> {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  // Consentement explicite obligatoire (PRD T19, Atelier 04 M04-03) : sans accord, aucun partage ni envoi.
  const consent = input.consent as { accepted?: unknown; version?: unknown; statement?: unknown } | undefined;
  if (!consent || consent.accepted !== true) return fail(422, 'consent_required');
  if (consent.version !== SHARE_POLICY.consentVersion || consent.statement !== SHARE_POLICY.consentStatement) return fail(422, 'consent_outdated');
  const email = typeof input.recipientEmail === 'string' ? input.recipientEmail.trim() : '';
  if (email.length > 254 || !EMAIL_RE.test(email)) return fail(422, 'invalid_recipient');
  const days = input.expiresInDays ?? SHARE_POLICY.defaultExpiryDays;
  if (typeof days !== 'number' || !Number.isSafeInteger(days) || days < 1 || days > SHARE_POLICY.maxExpiryDays) return fail(422, 'invalid_expiry');
  if (typeof input.passportId !== 'string') return fail(422, 'invalid_passport');
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'share', ...input }, async (tx) => {
    const pp = (await tx.query<{ status: string }>('select status from passports where id=$1 and project_id=$2', [input.passportId, projectId])).rows[0];
    if (!pp) return fail(404, 'passport_not_found');
    if (pp.status !== 'ready') return fail(409, 'passport_not_ready');
    const now = deps.clock.now();
    await expireGrants(tx, projectId, now);
    const active = (await tx.query<{ id: string }>(`select id from share_grants where project_id=$1 and status='active'`, [projectId])).rows[0];
    if (active) return fail(409, 'active_grant_exists', { detail: { grantId: active.id } });
    const grantId = newId('sg');
    const expires = new Date(now.getTime() + (days as number) * 86_400_000);
    await tx.query(
      `insert into share_grants (id, project_id, tenant_id, passport_id, recipient_email, token_hash, status, consent_statement, consent_version, consent_at, created_at, expires_at)
       values ($1,$2,$3,$4,$5,$6,'active',$7,$8,$9,$9,$10)`,
      [grantId, projectId, auth.tenantId, input.passportId, email, await tokenHash(shareTokenFor(deps, grantId)), SHARE_POLICY.consentStatement, SHARE_POLICY.consentVersion, now.toISOString(), expires.toISOString()],
    );
    await tx.query(`insert into jobs (id, kind, project_id, ref_id, status, created_at, updated_at) values ($1,'send_mail',$2,$3,'queued',$4,$4)`, [
      newId('job'), projectId, grantId, now.toISOString(),
    ]);
    await refreshStatus(tx, projectId, now);
    const g = (await tx.query<GrantRow>(`${GRANT_SELECT} where g.id=$1`, [grantId])).rows[0]!;
    return ok(201, { grant: grantView(g) });
  });
}

export async function listShareGrants(deps: Deps, token: string | null, projectId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  await expireGrants(deps.db, projectId, deps.clock.now());
  const rows = (await deps.db.query<GrantRow>(`${GRANT_SELECT} where g.project_id=$1 order by g.created_at, g.id`, [projectId])).rows;
  const logs = (
    await deps.db.query<{ grant_id: string; at: Date; action: string; outcome: string }>(
      'select l.grant_id, l.at, l.action, l.outcome from share_access_log l join share_grants g on g.id = l.grant_id where g.project_id=$1 order by l.id',
      [projectId],
    )
  ).rows;
  return ok(200, {
    grants: rows.map((g) => ({ ...grantView(g), accessLog: logs.filter((l) => l.grant_id === g.id).map((l) => ({ at: iso(l.at), action: l.action, outcome: l.outcome })) })),
  });
}

export async function revokeShareGrant(deps: Deps, token: string | null, grantId: string, idemKey: string | null) {
  const g = (await deps.db.query<{ project_id: string }>('select project_id from share_grants where id=$1', [grantId])).rows[0];
  if (!g) return token ? fail(404, 'not_found') : fail(401, 'unauthenticated');
  const auth = await authorizeOwner(deps.db, token, g.project_id);
  if (isFail(auth)) return auth;
  return idempotent(deps, `project:${g.project_id}`, idemKey, { op: 'revoke', grantId }, async (tx) => {
    const now = deps.clock.now();
    await tx.query(`update share_grants set status='revoked', revoked_at=$2 where id=$1 and status='active'`, [grantId, now.toISOString()]);
    await refreshStatus(tx, g.project_id, now);
    return ok(200, { grant: grantView((await tx.query<GrantRow>(`${GRANT_SELECT} where g.id=$1`, [grantId])).rows[0]!) });
  });
}

export type SharedAction = 'view' | 'download_pdf' | 'download_json' | 'download_csv' | 'download_file';

/** Résout un lien de partage ; journalise l'accès (journal minimal : action, date, issue — ni IP ni navigateur). */
async function resolveShare(deps: Deps, token: string | null, action: SharedAction): Promise<GrantRow | Fail> {
  if (!token) return fail(401, 'unauthenticated');
  const g = (await deps.db.query<GrantRow>(`${GRANT_SELECT} where g.token_hash=$1`, [await tokenHash(token)])).rows[0];
  if (!g) return fail(404, 'invalid_link');
  const now = deps.clock.now();
  let outcome: 'ok' | 'revoked' | 'expired' = g.status === 'revoked' ? 'revoked' : g.status === 'expired' ? 'expired' : 'ok';
  if (outcome === 'ok' && new Date(g.expires_at).getTime() <= now.getTime()) {
    outcome = 'expired';
    await deps.db.transaction(async (tx) => {
      await refreshStatus(tx, g.project_id, now);
    });
  }
  await deps.db.query('insert into share_access_log (grant_id, at, action, outcome) values ($1,$2,$3,$4)', [g.id, now.toISOString(), action, outcome]);
  if (outcome === 'revoked') return fail(410, 'revoked');
  if (outcome === 'expired') return fail(410, 'expired');
  return g;
}

export async function viewShared(deps: Deps, token: string | null) {
  const g = await resolveShare(deps, token, 'view');
  if (isFail(g)) return g;
  const row = (await passportRow(deps.db, g.passport_id))!;
  const exp = row.export_json!;
  return ok(200, {
    grant: { expiresAt: iso(g.expires_at), consentAt: iso(g.consent_at), consentVersion: g.consent_version, consentStatement: g.consent_statement, revision: g.revision },
    passport: { passportId: row.id, revision: row.revision, snapshot: exp.snapshot, content: exp.content },
  });
}

export async function exportShared(deps: Deps, token: string | null, format: ExportFormat) {
  const g = await resolveShare(deps, token, format === 'pdf' ? 'download_pdf' : format === 'json' ? 'download_json' : 'download_csv');
  if (isFail(g)) return g;
  const f = exportFile((await passportRow(deps.db, g.passport_id))!, format);
  return isFail(f) ? f : ok(200, f);
}

/** Fichier partagé : uniquement s'il figure dans le contenu PUBLIÉ du Passport partagé (permission du client). */
export async function downloadSharedFile(deps: Deps, token: string | null, fileId: string) {
  const g = await resolveShare(deps, token, 'download_file');
  if (isFail(g)) return g;
  const exp = (await passportRow(deps.db, g.passport_id))!.export_json!;
  if (!exp.content.sources.files.some((f) => f.fileId === fileId)) return fail(404, 'not_found');
  const f = await readFileBytes(deps.db, g.project_id, fileId);
  return f ? ok(200, f) : fail(404, 'file_deleted');
}

/** Tâche : compose l'e-mail de partage (lien expirant et révocable, AUCUNE pièce jointe) et le dépose dans l'adaptateur. */
export async function sendShareMailJob(deps: Deps, grantId: string): Promise<void> {
  const g = (await deps.db.query<GrantRow>(`${GRANT_SELECT} where g.id=$1`, [grantId])).rows[0];
  if (!g || g.status !== 'active') return;
  const link = `${deps.publicBaseUrl}/partage/#t=${shareTokenFor(deps, grantId)}`;
  const body = [
    'Bonjour,',
    '',
    `Un client vous partage son dossier de préparation de cuisine (révision ${g.revision}), avec son accord enregistré le ${iso(g.consent_at)}.`,
    `Consulter le dossier : ${link}`,
    '',
    `Ce lien expire le ${iso(g.expires_at)} et peut être révoqué à tout moment par le client.`,
    'Aucune pièce jointe : le dossier se consulte et se télécharge uniquement via ce lien.',
    'Ce dossier n’est ni un devis, ni un métré certifié, ni une validation de faisabilité.',
    '',
    'KitchenOS — environnement bac à sable : ce message n’a pas été envoyé.',
  ].join('\n');
  await deps.mail.deliver(deps.db, newId('mail'), { projectId: g.project_id, grantId, to: g.recipient_email, subject: `Dossier cuisine partagé avec vous (révision ${g.revision})`, bodyText: body }, deps.clock.now());
}

/* ------------------------------- Droits des personnes (PRD SEC-10) ------------------------------- */

export async function exportUserData(deps: Deps, token: string | null, projectId: string) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  const q = deps.db;
  const project = await loadProject(q, projectId);
  const revisions = (await q.query<{ revision: number; created_at: Date; content_checksum: string; content: unknown }>('select revision, created_at, content_checksum, content from revisions where project_id=$1 order by revision', [projectId])).rows;
  const files = (await q.query<{ id: string; kind: string; mime: string; size_bytes: number; sha256: string; created_at: Date; bytes: Uint8Array }>('select id, kind, mime, size_bytes, sha256, created_at, bytes from files where project_id=$1 order by created_at, id', [projectId])).rows;
  const passports = (await q.query<{ id: string; revision: number; status: string; created_at: Date; export_json: unknown }>('select id, revision, status, created_at, export_json from passports where project_id=$1 order by created_at, id', [projectId])).rows;
  const grants = await listShareGrants(deps, token, projectId);
  const outbox = (await q.query<{ id: string; to_address: string; subject: string; body_text: string; created_at: Date }>('select id, to_address, subject, body_text, created_at from outbox where project_id=$1 order by created_at, id', [projectId])).rows;
  return ok(200, {
    format: 'kitchenos.data-export/0.1',
    exportedAt: deps.clock.now().toISOString(),
    project,
    revisions: revisions.map((r) => ({ revision: r.revision, createdAt: iso(r.created_at), contentChecksum: r.content_checksum, content: r.content })),
    files: files.map((f) => ({ fileId: f.id, kind: f.kind, mime: f.mime, sizeBytes: f.size_bytes, sha256: f.sha256, createdAt: iso(f.created_at), base64: Buffer.from(f.bytes).toString('base64') })),
    passports: passports.map((p) => ({ passportId: p.id, revision: p.revision, status: p.status, createdAt: iso(p.created_at), export: p.export_json })),
    shareGrants: grants.ok ? grants.body.grants : [],
    sandboxOutbox: outbox.map((m) => ({ id: m.id, to: m.to_address, subject: m.subject, body: m.body_text, createdAt: iso(m.created_at) })),
  });
}

/** Suppression définitive : projet, révisions, fichiers, Passports, partages (liens invalidés), jetons, e-mails bac à sable. */
export async function deleteProject(deps: Deps, token: string | null, projectId: string, input: { confirm?: unknown }, idemKey: string | null) {
  const auth = await authorizeOwner(deps.db, token, projectId);
  if (isFail(auth)) return auth;
  if (input.confirm !== 'SUPPRIMER') return fail(422, 'confirmation_required');
  return idempotent(deps, `project:${projectId}`, idemKey, { op: 'delete_project' }, async (tx) => {
    await tx.query('delete from tenants where id=$1', [auth.tenantId]);
    return ok(200, { deleted: true, projectId });
  });
}

/* ------------------------------- Bac à sable ------------------------------- */

export async function listOutbox(deps: Deps) {
  const rows = (
    await deps.db.query<{ id: string; to_address: string; subject: string; body_text: string; created_at: Date; delivery: string }>(
      'select id, to_address, subject, body_text, created_at, delivery from outbox order by created_at desc, id',
    )
  ).rows;
  return ok(200, {
    label: SANDBOX_LABEL,
    messages: rows.map((m) => ({ id: m.id, to: m.to_address, subject: m.subject, body: m.body_text, createdAt: iso(m.created_at), delivery: m.delivery })),
  });
}
