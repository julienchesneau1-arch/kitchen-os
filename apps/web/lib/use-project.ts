'use client';
/**
 * Projet courant pour les écrans L2 : brouillon local (source d'édition) + lien serveur bac à sable.
 * États explicites (PRD UX-01) : chargement, illisible, prêt ; synchronisation : jamais, en attente, modifié, à jour, conflit.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectContent } from '@kitchenos/domain';
import { api, errorText } from './api-client';
import { newIdempotencyKey, newLocalId, nowIso } from './ids';
import type { Session } from './session';
import { loadOrigin, loadSession } from './session';
import type { SyncDeps, SyncOutcome } from './sync';
import { fetchServerHead, retryPending, sameContent, syncNow, syncState } from './sync';
import type { Workspace } from './workspace';
import type { CommitResult } from './workspace';
import { commitRevision, loadWorkspace, newWorkspace, STORAGE_KEY, trySaveDraft } from './workspace';

export type Phase = { kind: 'loading' } | { kind: 'corrupt'; message: string } | { kind: 'ready' };

/** État RÉEL de la dernière écriture du brouillon dans ce navigateur (V11-UX08) : jamais supposé. */
export type LocalSave =
  | { readonly status: 'idle' }
  | { readonly status: 'saved'; readonly at: string }
  | { readonly status: 'error'; readonly at: string; readonly error: string; readonly quota: boolean };

export interface SyncView {
  readonly busy: boolean;
  readonly message: string;
  readonly conflict: { currentRevision: number | null } | null;
}

const deps = (): SyncDeps => ({ api, storage: window.localStorage, now: nowIso, newKey: newIdempotencyKey });

export interface LocalAccess {
  /** Brouillon courant (source d'édition de l'écran). */
  readonly get: () => { projectId: string; draft: ProjectContent } | null;
  /** Remplace le brouillon de l'écran (choix explicite ou adoption de la version tamponnée par le serveur). */
  readonly adopt: (content: ProjectContent) => void;
}

/** Synchronisation, indépendante de l'écran : utilisée par useProject et par l'éditeur de relevé. */
export function useSync(local: LocalAccess) {
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncView>({ busy: false, message: '', conflict: null });
  const localRef = useRef(local);
  localRef.current = local;
  /** Révision serveur dont le brouillon de CET onglet est issu (undefined = pas encore lu). */
  const baseRef = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    const s = loadSession(window.localStorage);
    baseRef.current = s?.server?.revision ?? null;
    setSession(s);
  }, []);

  /** `mine` : action explicite de cet onglet ; sinon (rejeu au retour du réseau) la base n'avance que si l'opération en dérivait. */
  const handle = useCallback((o: SyncOutcome, mine: boolean) => {
    if ('session' in o && o.session) setSession(o.session);
    switch (o.kind) {
      case 'synced': {
        const cur = localRef.current.get();
        // Le serveur tamponne les révisions des préférences : on adopte SA version si le brouillon n'a pas bougé entre-temps.
        const based = mine || o.basedOn === (baseRef.current ?? null);
        if (based && cur && sameContent(cur.draft, o.sent)) localRef.current.adopt(o.project.content);
        if (based) baseRef.current = o.project.revision;
        setSync({ busy: false, conflict: null, message: `${o.created ? 'Projet créé sur le serveur bac à sable' : 'Synchronisé'} : révision serveur ${o.project.revision}.` });
        break;
      }
      case 'unchanged':
        setSync({ busy: false, conflict: null, message: `Déjà à jour (révision serveur ${o.session.server?.revision ?? '—'}).` });
        break;
      case 'offline':
        setSync({ busy: false, conflict: null, message: 'Hors ligne : l’envoi est en attente et repartira automatiquement au retour du réseau (même requête, sans doublon).' });
        break;
      case 'conflict':
        setSync({ busy: false, conflict: { currentRevision: o.currentRevision }, message: `Conflit : la révision ${o.currentRevision ?? '?'} a été enregistrée ailleurs. Rien n’a été écrasé — choisissez.` });
        break;
      case 'rejected':
        setSync({ busy: false, conflict: null, message: `Refusé : ${errorText(o.error)}` });
        break;
      case 'foreign_project':
        setSync({ busy: false, conflict: null, message: 'Ce navigateur est lié à un autre projet serveur. Ouvrez « Mes données » pour le délier.' });
        break;
    }
  }, []);

  const syncDraft = useCallback(async (force?: { currentRevision: number }) => {
    const cur = localRef.current.get();
    if (!cur) return;
    setSync((s) => ({ ...s, busy: true, message: 'Envoi en cours…' }));
    const base = baseRef.current === undefined ? null : baseRef.current;
    handle(await syncNow(deps(), { ...cur, baseRevision: base }, loadOrigin(window.localStorage), force ? { force } : {}), true);
  }, [handle]);

  const takeServer = useCallback(async () => {
    setSync((s) => ({ ...s, busy: true }));
    const r = await fetchServerHead(deps());
    if (!r.ok) return setSync({ busy: false, conflict: null, message: `Refusé : ${errorText(r.error)}` });
    setSession(r.session);
    baseRef.current = r.project.revision;
    localRef.current.adopt(r.project.content);
    setSync({ busy: false, conflict: null, message: `Version du serveur reprise (révision ${r.project.revision}).` });
  }, []);

  // Retour du réseau : rejoue l'opération en attente (même clé d'idempotence).
  useEffect(() => {
    const onOnline = () => {
      void retryPending(deps()).then((o) => o && handle(o, false));
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handle]);

  const cur = local.get();
  const state = cur ? syncState(session, cur.projectId, cur.draft) : 'never';
  return { session, setSession, sync, state, syncDraft, takeServer };
}

export type SyncApi = ReturnType<typeof useSync>;

export function useProject() {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [ws, setWs] = useState<Workspace | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalSave>({ status: 'idle' });
  const wsRef = useRef<Workspace | null>(null);
  wsRef.current = ws;

  useEffect(() => {
    const r = loadWorkspace(window.localStorage);
    if (r.status === 'corrupt') {
      setPhase({ kind: 'corrupt', message: r.issues.slice(0, 3).map((i) => `${i.path} : ${i.message}`).join(' ; ') });
      return;
    }
    let w: Workspace;
    if (r.status === 'ok') {
      w = r.workspace;
      if (r.migration) setNotice(`Format local mis à jour v${r.migration.from} → v${r.migration.to} : découverte « non encore renseignée », aucune donnée modifiée.`);
    } else {
      w = newWorkspace(newLocalId('proj'), nowIso());
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(w));
      setNotice('Nouveau projet local créé dans ce navigateur.');
    }
    setWs(w);
    setPhase({ kind: 'ready' });
  }, []);

  /**
   * Modifie le brouillon local (écriture immédiate dans ce navigateur). Échec d'écriture (stockage plein, refusé) :
   * le brouillon reste en mémoire et à l'écran, et l'état passe à « erreur » avec le motif — jamais un faux « enregistré ».
   */
  const update = useCallback((fn: (c: ProjectContent) => ProjectContent) => {
    const cur = wsRef.current;
    if (!cur) return;
    const r = trySaveDraft(window.localStorage, cur, fn(cur.draft));
    wsRef.current = r.ws;
    setWs(r.ws);
    setLocal(r.ok ? { status: 'saved', at: nowIso() } : { status: 'error', at: nowIso(), error: r.error, quota: r.quota });
  }, []);

  /** Enregistre le brouillon comme révision locale immuable (409 si un autre onglet a enregistré entre-temps). */
  const commit = useCallback(async (at: string): Promise<CommitResult | null> => {
    const cur = wsRef.current;
    if (!cur) return null;
    const r = await commitRevision(window.localStorage, cur, cur.revisions.length, cur.draft, at);
    if (r.status === 200) {
      wsRef.current = r.workspace;
      setWs(r.workspace);
    }
    return r;
  }, []);

  const adopt = useCallback((content: ProjectContent) => update(() => content), [update]);
  const sync = useSync({ get: () => (wsRef.current ? { projectId: wsRef.current.projectId, draft: wsRef.current.draft } : null), adopt });
  return { phase, ws, notice, local, update, adopt, commit, sync };
}

export type ProjectApi = ReturnType<typeof useProject>;
