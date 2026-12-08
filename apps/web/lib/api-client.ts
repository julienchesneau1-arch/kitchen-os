/**
 * Client de l'API bac à sable — SEUL module du front autorisé à appeler `fetch` (test d'architecture L1-ARCH-03).
 * - Même origine uniquement : chemins `/api/…` ; toute autre cible lève une erreur.
 * - Jetons dans l'en-tête Authorization, jamais dans l'URL.
 * - Commandes : clé d'idempotence fournie par l'appelant (conservée pour réessayer à l'identique).
 * - Erreur réseau : `{ ok:false, status:0, error:'network' }` (jamais d'exception vers l'UI).
 */
import type { Issue, ProjectContent, ProjectOrigin, ProjectStatus } from '@kitchenos/domain';

export interface ApiOk<T> {
  readonly ok: true;
  readonly status: number;
  readonly body: T;
  readonly replayed: boolean;
}
export interface ApiErr {
  readonly ok: false;
  /** 0 = réseau indisponible (hors ligne, serveur arrêté). */
  readonly status: number;
  readonly error: string;
  readonly detail?: Record<string, unknown>;
  readonly issues?: readonly Issue[];
}
export type ApiResult<T> = ApiOk<T> | ApiErr;

/* ---- Vues renvoyées par le serveur (contrat : docs/API_L2.md, test de contrat côté serveur) ---- */
export interface ProjectView {
  readonly id: string;
  readonly origin: ProjectOrigin;
  readonly originRef: string | null;
  readonly status: ProjectStatus;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly contentChecksum: string;
  readonly content: ProjectContent;
}
export interface FileView {
  readonly fileId: string;
  readonly kind: string;
  readonly mime: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly metadataStripped: boolean;
  readonly createdAt: string;
}
export interface PassportView {
  readonly passportId: string;
  readonly revision: number;
  readonly status: 'queued' | 'ready' | 'failed';
  readonly createdAt: string;
  readonly readyAt: string | null;
}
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
  readonly accessLog?: readonly { at: string; action: string; outcome: string }[];
}
export interface SharedView {
  readonly grant: { expiresAt: string; consentAt: string; consentVersion: string; consentStatement: string; revision: number };
  readonly passport: { passportId: string; revision: number; snapshot: unknown; content: ProjectContent };
}
export interface OutboxMessage {
  readonly id: string;
  readonly to: string;
  readonly subject: string;
  readonly body: string;
  readonly createdAt: string;
  readonly delivery: string;
}
export interface Download {
  readonly blob: Blob;
  readonly filename: string;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

function assertSameOrigin(path: string): void {
  if (!/^\/api\/[A-Za-z0-9/_.?=&-]*$/.test(path)) throw new Error(`api_path_refused: ${path}`);
}

async function request(
  method: Method,
  path: string,
  opts: { token?: string | null; json?: unknown; bytes?: { data: Blob; type: string }; idem?: string } = {},
): Promise<Response | null> {
  assertSameOrigin(path);
  const headers: Record<string, string> = {};
  if (opts.token) headers['authorization'] = `Bearer ${opts.token}`;
  if (opts.idem) headers['idempotency-key'] = opts.idem;
  let body: BodyInit | null = null;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.bytes) {
    headers['content-type'] = opts.bytes.type;
    body = opts.bytes.data;
  }
  try {
    return await fetch(path, { method, headers, body, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
  } catch {
    return null;
  }
}

async function toResult<T>(res: Response | null): Promise<ApiResult<T>> {
  if (!res) return { ok: false, status: 0, error: 'network' };
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.ok) return { ok: true, status: res.status, body: data as T, replayed: res.headers.get('idempotent-replayed') === 'true' };
  const d = (data ?? {}) as { error?: string; detail?: Record<string, unknown>; issues?: Issue[] };
  return { ok: false, status: res.status, error: d.error ?? `http_${res.status}`, ...(d.detail ? { detail: d.detail } : {}), ...(d.issues ? { issues: d.issues } : {}) };
}

async function toDownload(res: Response | null, fallbackName: string): Promise<ApiResult<Download>> {
  if (!res) return { ok: false, status: 0, error: 'network' };
  if (!res.ok) return toResult<Download>(res);
  const cd = res.headers.get('content-disposition') ?? '';
  const m = /filename="([^"]+)"/.exec(cd);
  return { ok: true, status: res.status, body: { blob: await res.blob(), filename: m?.[1] ?? fallbackName }, replayed: false };
}

const call = async <T>(method: Method, path: string, opts?: Parameters<typeof request>[2]) => toResult<T>(await request(method, path, opts));

export const api = {
  health: () => call<{ status: string; mode: string; schema: string; mail: string }>('GET', '/api/health'),

  createProject: (content: ProjectContent, origin: { origin: ProjectOrigin; originRef: string | null }, idem: string) =>
    call<{ project: ProjectView; ownerToken: string; resumePath: string }>('POST', '/api/projects', { json: { content, ...origin }, idem }),
  getProject: (token: string, id: string) => call<{ project: ProjectView }>('GET', `/api/projects/${id}`, { token }),
  listRevisions: (token: string, id: string) =>
    call<{ revisions: { revision: number; createdAt: string; contentChecksum: string }[] }>('GET', `/api/projects/${id}/revisions`, { token }),
  getRevision: (token: string, id: string, revision: number) =>
    call<{ revision: number; createdAt: string; contentChecksum: string; content: ProjectContent }>('GET', `/api/projects/${id}/revisions/${revision}`, { token }),
  commitRevision: (token: string, id: string, expectedRevision: number, content: ProjectContent, idem: string) =>
    call<{ project: ProjectView }>('PATCH', `/api/projects/${id}/revisions`, { token, json: { expectedRevision, content }, idem }),

  uploadFile: (token: string, id: string, kind: string, file: Blob, type: string, idem: string) =>
    call<{ file: FileView }>('POST', `/api/projects/${id}/files?kind=${encodeURIComponent(kind)}`, { token, bytes: { data: file, type }, idem }),
  listFiles: (token: string, id: string) => call<{ files: FileView[] }>('GET', `/api/projects/${id}/files`, { token }),
  downloadFile: async (token: string, id: string, fileId: string) => toDownload(await request('GET', `/api/projects/${id}/files/${fileId}`, { token }), fileId),
  deleteFile: (token: string, id: string, fileId: string, idem: string) => call<{ deleted: boolean }>('DELETE', `/api/projects/${id}/files/${fileId}`, { token, idem }),

  requestPassport: (token: string, id: string, revision: number, idem: string) =>
    call<{ passport: PassportView }>('POST', `/api/projects/${id}/passports`, { token, json: { revision }, idem }),
  listPassports: (token: string, id: string) => call<{ passports: PassportView[] }>('GET', `/api/projects/${id}/passports`, { token }),
  exportPassport: async (token: string, passportId: string, format: 'pdf' | 'json' | 'csv') =>
    toDownload(await request('GET', `/api/passports/${passportId}/export?format=${format}`, { token }), `passport.${format}`),

  createShare: (
    token: string,
    id: string,
    input: { passportId: string; recipientEmail: string; expiresInDays: number; consent: { accepted: true; version: string; statement: string } },
    idem: string,
  ) => call<{ grant: GrantView; shareToken: string; sharePath: string }>('POST', `/api/projects/${id}/share-grants`, { token, json: input, idem }),
  listShares: (token: string, id: string) => call<{ grants: GrantView[] }>('GET', `/api/projects/${id}/share-grants`, { token }),
  revokeShare: (token: string, grantId: string, idem: string) => call<{ grant: GrantView }>('DELETE', `/api/share-grants/${grantId}`, { token, idem }),

  viewShared: (shareToken: string) => call<SharedView>('GET', '/api/shared', { token: shareToken }),
  exportShared: async (shareToken: string, format: 'pdf' | 'json' | 'csv') =>
    toDownload(await request('GET', `/api/shared/export?format=${format}`, { token: shareToken }), `dossier.${format}`),
  sharedFile: async (shareToken: string, fileId: string) => toDownload(await request('GET', `/api/shared/files/${fileId}`, { token: shareToken }), fileId),

  dataExport: async (token: string, id: string) => toDownload(await request('GET', `/api/projects/${id}/data-export`, { token }), 'kitchenos-mes-donnees.json'),
  deleteProject: (token: string, id: string, idem: string) =>
    call<{ deleted: boolean; projectId: string }>('DELETE', `/api/projects/${id}`, { token, json: { confirm: 'SUPPRIMER' }, idem }),

  outbox: () => call<{ label: string; messages: OutboxMessage[] }>('GET', '/api/sandbox/outbox'),
};

export type Api = typeof api;

/** Messages d'erreur lisibles (PRD UX : erreurs explicites, jamais de code brut seul). */
export function errorText(e: ApiErr): string {
  const map: Record<string, string> = {
    network: 'Serveur injoignable (hors ligne ?). Rien n’est perdu : votre brouillon reste dans ce navigateur.',
    unauthenticated: 'Lien de reprise absent ou invalide.',
    forbidden: 'Ce projet n’appartient pas à ce lien de reprise.',
    not_found: 'Élément introuvable (supprimé ?).',
    stale_revision: 'Une révision plus récente existe sur le serveur.',
    invalid_content: 'Contenu refusé par la validation.',
    file_too_large: 'Fichier trop volumineux.',
    quota_exceeded: 'Quota du projet atteint.',
    unsupported_type: 'Type de fichier non accepté (JPEG, PNG, WebP ou PDF uniquement).',
    mime_mismatch: 'Le contenu du fichier ne correspond pas à son extension.',
    corrupt_file: 'Fichier illisible ou endommagé.',
    empty_file: 'Fichier vide.',
    invalid_kind: 'Catégorie de fichier inconnue.',
    file_referenced: 'Fichier encore utilisé par une révision : retirez-le du dossier puis synchronisez.',
    consent_required: 'Consentement requis pour partager.',
    consent_outdated: 'Le texte de consentement a changé : relisez-le.',
    invalid_recipient: 'Adresse du destinataire invalide.',
    invalid_expiry: 'Durée de validité invalide.',
    passport_not_ready: 'Le Passport n’est pas encore prêt.',
    active_grant_exists: 'Un partage est déjà actif : révoquez-le d’abord.',
    revoked: 'Ce lien a été révoqué par le client.',
    expired: 'Ce lien a expiré.',
    invalid_link: 'Lien de partage invalide.',
    confirmation_required: 'Confirmation requise.',
    idempotency_key_reuse: 'Requête incohérente : rechargez la page.',
    request_in_progress: 'Requête déjà en cours.',
  };
  const base = map[e.error] ?? `Erreur ${e.status} (${e.error}).`;
  const first = e.issues?.[0];
  return first ? `${base} Ex. ${first.path} — ${first.message}` : base;
}
