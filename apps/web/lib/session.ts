/**
 * Session propriétaire côté navigateur (bac à sable L2).
 * Le jeton propriétaire est la SEULE preuve de propriété (pas de compte, PRD P-01) : il est gardé dans ce
 * navigateur et dans le lien de reprise (fragment d'URL, jamais envoyé au serveur par le navigateur).
 * Risque résiduel documenté (docs/SECURITY.md, M-07) : un script injecté pourrait le lire → CSP stricte sans
 * script tiers, aucun HTML utilisateur interprété.
 */
import type { ProjectContent, ProjectOrigin } from '@kitchenos/domain';
import type { KeyValueStorage } from './workspace';

export const SESSION_KEY = 'kitchenos.l2.session';
export const SESSION_FORMAT = 'kitchenos.session/1';
export const ORIGIN_KEY = 'kitchenos.l2.origin';

/** Opération en attente (hors ligne / réponse perdue) : rejouée À L'IDENTIQUE avec la même clé d'idempotence. */
export type PendingOp =
  | { readonly kind: 'create'; readonly idem: string; readonly content: ProjectContent; readonly origin: ProjectOrigin; readonly originRef: string | null; readonly since: string }
  | { readonly kind: 'commit'; readonly idem: string; readonly content: ProjectContent; readonly expectedRevision: number; readonly since: string };

export interface ServerLink {
  readonly projectId: string;
  readonly ownerToken: string;
  readonly revision: number;
  readonly contentChecksum: string;
  /** Contenu de la révision serveur (référence pour détecter les modifications locales non synchronisées). */
  readonly content: ProjectContent;
  readonly syncedAt: string;
}

export interface Session {
  readonly format: typeof SESSION_FORMAT;
  /** Identifiant du projet LOCAL lié (Workspace.projectId) : évite d'envoyer un autre brouillon par erreur. */
  readonly localProjectId: string;
  readonly server: ServerLink | null;
  readonly pending: PendingOp | null;
}

export function loadSession(storage: KeyValueStorage): Session | null {
  const raw = storage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Session;
    return s?.format === SESSION_FORMAT && typeof s.localProjectId === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(storage: KeyValueStorage, s: Session): Session {
  storage.setItem(SESSION_KEY, JSON.stringify(s));
  return s;
}

export const clearSession = (storage: KeyValueStorage): void => storage.removeItem(SESSION_KEY);

/** Origine d'acquisition (PRD S01 : lien partenaire). Lue une fois depuis l'URL d'accueil, sans traceur tiers. */
export interface AcquisitionOrigin {
  readonly origin: ProjectOrigin;
  readonly originRef: string | null;
}

export function originFromQuery(search: string): AcquisitionOrigin | null {
  const q = new URLSearchParams(search);
  if (q.get('source') !== 'partenaire') return null;
  const ref = q.get('ref');
  return { origin: 'partner_link', originRef: ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref) ? ref : null };
}

export function loadOrigin(storage: KeyValueStorage): AcquisitionOrigin {
  try {
    const o = JSON.parse(storage.getItem(ORIGIN_KEY) ?? 'null') as AcquisitionOrigin | null;
    if (o && (o.origin === 'partner_link' || o.origin === 'kitchenos_acquisition')) return o;
  } catch {
    /* origine illisible : valeur par défaut */
  }
  return { origin: 'kitchenos_acquisition', originRef: null };
}

/** Lien de reprise : `#k=<projectId>.<ownerToken>` (fragment). */
export function parseResumeFragment(hash: string): { projectId: string; ownerToken: string } | null {
  const m = /^#k=(prj_[A-Za-z0-9_-]{1,80})\.(kos_o_[A-Za-z0-9_-]{20,200})$/.exec(hash);
  return m ? { projectId: m[1]!, ownerToken: m[2]! } : null;
}

export function parseShareFragment(hash: string): string | null {
  const m = /^#t=(kos_s_[A-Za-z0-9_-]{20,200})$/.exec(hash);
  return m ? m[1]! : null;
}
