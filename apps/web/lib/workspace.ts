/**
 * Espace de travail local (navigateur uniquement). Même sémantique que le contrat d'API :
 * révisions immuables, `expectedRevision` → conflit 409 si un autre onglet a enregistré entre-temps.
 * Aucune donnée ne quitte le navigateur.
 */
import type { ProjectContent } from '@kitchenos/domain';
import { contentChecksum, emptyDiscovery, emptyLayout, emptyRoom, emptySources, migrateContent, parseProjectContent, SCHEMA_VERSION, unknownBudget } from '@kitchenos/domain';
import type { Issue } from '@kitchenos/domain';

export const STORAGE_KEY = 'kitchenos.l1.workspace';
export const WORKSPACE_FORMAT = 'kitchenos.workspace/1';

export interface StoredRevision {
  readonly revision: number;
  readonly createdAt: string;
  readonly checksum: string;
  readonly content: ProjectContent;
  /** Présent si la révision a été migrée d'un schéma antérieur : `checksum` reste l'empreinte du contenu d'ORIGINE. */
  readonly migratedFromSchema?: number;
}

export interface Workspace {
  readonly format: typeof WORKSPACE_FORMAT;
  readonly projectId: string;
  readonly draft: ProjectContent;
  readonly revisions: readonly StoredRevision[];
}

export type LoadResult =
  | { readonly status: 'empty' }
  | { readonly status: 'ok'; readonly workspace: Workspace; readonly migration: { readonly from: number; readonly to: number } | null }
  | { readonly status: 'corrupt'; readonly issues: readonly Issue[] };

export interface KeyValueStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function newContent(at: string): ProjectContent {
  return {
    schemaVersion: SCHEMA_VERSION,
    name: 'Ma cuisine',
    room: emptyRoom('room-1', 'Cuisine', at),
    budget: unknownBudget(at),
    discovery: emptyDiscovery(at),
    sources: emptySources(),
    layout: emptyLayout(at),
  };
}

export function newWorkspace(projectId: string, at: string, content: ProjectContent = newContent(at)): Workspace {
  return { format: WORKSPACE_FORMAT, projectId, draft: content, revisions: [] };
}

/**
 * Lecture + validation. Un contenu v1 (L1) est migré EN MÉMOIRE vers v2 (découverte « non encore demandée »,
 * sources vides) et la migration est signalée à l'appelant : elle n'est écrite qu'au prochain enregistrement.
 */
export function loadWorkspace(storage: KeyValueStorage, at: string = new Date().toISOString()): LoadResult {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return { status: 'empty' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 'corrupt', issues: [{ path: '$', code: 'json', message: 'JSON illisible' }] };
  }
  const o = data as Partial<Workspace>;
  if (o?.format !== WORKSPACE_FORMAT || typeof o.projectId !== 'string' || !Array.isArray(o.revisions)) {
    return { status: 'corrupt', issues: [{ path: '$.format', code: 'format', message: `format ${WORKSPACE_FORMAT} attendu` }] };
  }
  let migration: { from: number; to: number } | null = null;
  const m = migrateContent(o.draft, at);
  if (m.migrated) migration = { from: m.from, to: m.to };
  const draft = parseProjectContent(m.content);
  if (!draft.ok) return { status: 'corrupt', issues: draft.issues };
  const revisions: StoredRevision[] = [];
  for (const r of o.revisions) {
    const rm = migrateContent(r?.content, at);
    const p = parseProjectContent(rm.content);
    if (!p.ok) return { status: 'corrupt', issues: p.issues.map((i) => ({ ...i, path: `revisions[${r?.revision}]${i.path.slice(1)}` })) };
    if (rm.migrated) migration = { from: rm.from, to: rm.to };
    revisions.push(rm.migrated ? { ...r, content: p.value, migratedFromSchema: rm.from } : r);
  }
  return { status: 'ok', workspace: { format: WORKSPACE_FORMAT, projectId: o.projectId, draft: draft.value, revisions }, migration };
}

export function saveDraft(storage: KeyValueStorage, ws: Workspace, draft: ProjectContent): Workspace {
  // Relit le stockage pour ne jamais écraser des révisions enregistrées par un autre onglet.
  const current = loadWorkspace(storage);
  const base = current.status === 'ok' && current.workspace.projectId === ws.projectId ? current.workspace : ws;
  const next: Workspace = { ...base, draft };
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

/** Résultat d'une écriture du brouillon : l'échec est rapporté tel quel, jamais converti en succès (V11-UX08). */
export type SaveResult =
  | { readonly ok: true; readonly ws: Workspace }
  | { readonly ok: false; readonly ws: Workspace; readonly error: string; readonly quota: boolean };

/**
 * Écrit le brouillon sans lever d'exception. En cas d'échec (stockage plein, refusé, indisponible), `ws` porte le
 * brouillon EN MÉMOIRE (l'édition reste affichée, rien n'est retiré de l'écran) et `error` dit pourquoi il n'est
 * pas enregistré dans le navigateur.
 */
export function trySaveDraft(storage: KeyValueStorage, ws: Workspace, draft: ProjectContent): SaveResult {
  try {
    return { ok: true, ws: saveDraft(storage, ws, draft) };
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
    const error = quota ? 'stockage du navigateur plein' : `${name || 'erreur'} : ${e instanceof Error ? e.message : String(e)}`;
    return { ok: false, ws: { ...ws, draft }, error, quota };
  }
}

export type CommitResult =
  | { readonly status: 200; readonly workspace: Workspace; readonly revision: StoredRevision }
  | { readonly status: 409; readonly currentRevision: number }
  | { readonly status: 422; readonly issues: readonly Issue[] };

export async function commitRevision(
  storage: KeyValueStorage,
  ws: Workspace,
  expectedRevision: number,
  content: ProjectContent,
  at: string,
): Promise<CommitResult> {
  const parsed = parseProjectContent(content);
  if (!parsed.ok) return { status: 422, issues: parsed.issues };
  const current = loadWorkspace(storage);
  const stored = current.status === 'ok' && current.workspace.projectId === ws.projectId ? current.workspace : ws;
  const head = stored.revisions.length;
  if (head !== expectedRevision) return { status: 409, currentRevision: head };
  const revision: StoredRevision = { revision: head + 1, createdAt: at, checksum: await contentChecksum(content), content };
  const next: Workspace = { ...stored, draft: content, revisions: [...stored.revisions, revision] };
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
  return { status: 200, workspace: next, revision };
}

export const headRevision = (ws: Workspace): StoredRevision | null => ws.revisions[ws.revisions.length - 1] ?? null;
