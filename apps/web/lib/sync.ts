/**
 * Synchronisation brouillon local → serveur bac à sable (PRD SEC-03, UX-01, API-03).
 * Règles :
 *  - la clé d'idempotence et le contenu exact sont enregistrés AVANT l'appel (opération en attente) ;
 *  - hors ligne / réponse perdue : l'opération reste en attente et sera rejouée à l'identique ;
 *  - 409 : conflit signalé, JAMAIS d'écrasement automatique — l'utilisateur choisit ;
 *  - aucune fusion silencieuse ; aucune donnée locale supprimée.
 */
import type { ProjectContent } from '@kitchenos/domain';
import { canonicalJson } from '@kitchenos/domain';
import type { Api, ApiErr, ProjectView } from './api-client';
import type { AcquisitionOrigin, PendingOp, Session } from './session';
import { loadSession, saveSession } from './session';
import type { KeyValueStorage } from './workspace';

export interface SyncDeps {
  readonly api: Pick<Api, 'createProject' | 'commitRevision' | 'getProject'>;
  readonly storage: KeyValueStorage;
  readonly now: () => string;
  readonly newKey: () => string;
}

export type SyncOutcome =
  | {
      readonly kind: 'synced'; readonly session: Session; readonly project: ProjectView; readonly sent: ProjectContent; readonly created: boolean;
      /** Révision de base de l'opération envoyée (null = création). */
      readonly basedOn: number | null;
    }
  | { readonly kind: 'unchanged'; readonly session: Session }
  | { readonly kind: 'offline'; readonly session: Session }
  | { readonly kind: 'conflict'; readonly session: Session; readonly currentRevision: number | null }
  | { readonly kind: 'rejected'; readonly session: Session | null; readonly error: ApiErr }
  | { readonly kind: 'foreign_project'; readonly session: Session };

export const sameContent = (a: ProjectContent, b: ProjectContent): boolean => canonicalJson(a) === canonicalJson(b);

/** Modifications locales non synchronisées ? (null = jamais synchronisé) */
export function syncState(session: Session | null, localProjectId: string, draft: ProjectContent): 'never' | 'pending' | 'dirty' | 'synced' | 'foreign' {
  if (!session) return 'never';
  if (session.localProjectId !== localProjectId) return 'foreign';
  if (session.pending) return 'pending';
  if (!session.server) return 'never';
  return sameContent(session.server.content, draft) ? 'synced' : 'dirty';
}

function linkFrom(project: ProjectView, token: string, at: string) {
  return { projectId: project.id, ownerToken: token, revision: project.revision, contentChecksum: project.contentChecksum, content: project.content, syncedAt: at };
}

async function run(deps: SyncDeps, session: Session, op: PendingOp): Promise<SyncOutcome> {
  if (op.kind === 'create') {
    const r = await deps.api.createProject(op.content, { origin: op.origin, originRef: op.originRef }, op.idem);
    if (!r.ok && r.status === 0) return { kind: 'offline', session };
    if (!r.ok) {
      const s = saveSession(deps.storage, { ...session, pending: null });
      return { kind: 'rejected', session: s, error: r };
    }
    const s = saveSession(deps.storage, { ...session, pending: null, server: linkFrom(r.body.project, r.body.ownerToken, deps.now()) });
    return { kind: 'synced', session: s, project: r.body.project, sent: op.content, created: true, basedOn: null };
  }
  const link = session.server!;
  const r = await deps.api.commitRevision(link.ownerToken, link.projectId, op.expectedRevision, op.content, op.idem);
  if (!r.ok && r.status === 0) return { kind: 'offline', session };
  if (!r.ok) {
    const s = saveSession(deps.storage, { ...session, pending: null });
    if (r.status === 409 && r.error === 'stale_revision') {
      const cur = r.detail?.['currentRevision'];
      return { kind: 'conflict', session: s, currentRevision: typeof cur === 'number' ? cur : null };
    }
    return { kind: 'rejected', session: s, error: r };
  }
  const s = saveSession(deps.storage, { ...session, pending: null, server: linkFrom(r.body.project, link.ownerToken, deps.now()) });
  return { kind: 'synced', session: s, project: r.body.project, sent: op.content, created: false, basedOn: op.expectedRevision };
}

/** Rejoue l'opération en attente, s'il y en a une (appelé au retour du réseau : événement `online`). */
export async function retryPending(deps: SyncDeps): Promise<SyncOutcome | null> {
  const s = loadSession(deps.storage);
  if (!s?.pending) return null;
  return run(deps, s, s.pending);
}

/**
 * Envoie le brouillon. `force` (choix explicite de l'utilisateur après un conflit) : base = révision serveur courante.
 */
export async function syncNow(
  deps: SyncDeps,
  local: { projectId: string; draft: ProjectContent; /** Révision serveur dont CE brouillon est issu (par onglet). */ baseRevision?: number | null },
  origin: AcquisitionOrigin,
  opts: { force?: { currentRevision: number } } = {},
): Promise<SyncOutcome> {
  let s = loadSession(deps.storage) ?? saveSession(deps.storage, { format: 'kitchenos.session/1', localProjectId: local.projectId, server: null, pending: null });
  if (s.localProjectId !== local.projectId) return { kind: 'foreign_project', session: s };
  let base: number | null = local.baseRevision === undefined ? (s.server?.revision ?? null) : local.baseRevision;
  if (s.pending) {
    const first = await run(deps, s, s.pending);
    if (first.kind !== 'synced') return first;
    s = first.session;
    // L'opération rejouée dérivait de NOTRE base : la base avance avec elle.
    if (first.basedOn === base) base = first.project.revision;
    if (sameContent(first.sent, local.draft)) return first;
  }
  if (!s.server) {
    const op: PendingOp = { kind: 'create', idem: deps.newKey(), content: local.draft, origin: origin.origin, originRef: origin.originRef, since: deps.now() };
    return run(deps, saveSession(deps.storage, { ...s, pending: op }), op);
  }
  // Base par onglet : si un autre onglet a synchronisé entre-temps, le serveur répond 409 (pas d'écrasement silencieux).
  if (!opts.force && base === null) return { kind: 'conflict', session: s, currentRevision: s.server.revision };
  if (!opts.force && base === s.server.revision && sameContent(s.server.content, local.draft)) return { kind: 'unchanged', session: s };
  const expectedRevision = opts.force ? opts.force.currentRevision : (base as number);
  const op: PendingOp = { kind: 'commit', idem: deps.newKey(), content: local.draft, expectedRevision, since: deps.now() };
  return run(deps, saveSession(deps.storage, { ...s, pending: op }), op);
}

/** Choix explicite « reprendre la version du serveur » : renvoie le contenu serveur (le brouillon local est remplacé par l'appelant). */
export async function fetchServerHead(deps: SyncDeps): Promise<{ ok: true; session: Session; project: ProjectView } | { ok: false; error: ApiErr }> {
  const s = loadSession(deps.storage);
  if (!s?.server) return { ok: false, error: { ok: false, status: 401, error: 'unauthenticated' } };
  const r = await deps.api.getProject(s.server.ownerToken, s.server.projectId);
  if (!r.ok) return { ok: false, error: r };
  const next = saveSession(deps.storage, { ...s, pending: null, server: linkFrom(r.body.project, s.server.ownerToken, deps.now()) });
  return { ok: true, session: next, project: r.body.project };
}
