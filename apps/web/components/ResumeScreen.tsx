'use client';
/**
 * Reprise par lien (PRD S01 « reprendre », SEC-03). Le lien `#k=<projet>.<jeton>` relie CE navigateur au projet
 * serveur. Si un autre brouillon local existe, l'utilisateur choisit explicitement (rien n'est écrasé en silence).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ProjectView } from '../lib/api-client';
import { api, errorText } from '../lib/api-client';
import { downloadBytes } from '../lib/download';
import { newLocalId, nowIso } from '../lib/ids';
import { loadSession, parseResumeFragment, saveSession, SESSION_FORMAT } from '../lib/session';
import { loadWorkspace, newWorkspace, STORAGE_KEY } from '../lib/workspace';

type State =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string }
  | { kind: 'confirm'; project: ProjectView; token: string; localName: string }
  | { kind: 'done'; project: ProjectView };

export function ResumeScreen() {
  const [st, setSt] = useState<State>({ kind: 'loading' });

  const link = (project: ProjectView, token: string) => {
    const ws = newWorkspace(newLocalId('proj'), nowIso(), project.content);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    saveSession(window.localStorage, {
      format: SESSION_FORMAT, localProjectId: ws.projectId, pending: null,
      server: { projectId: project.id, ownerToken: token, revision: project.revision, contentChecksum: project.contentChecksum, content: project.content, syncedAt: nowIso() },
    });
    // Le jeton ne reste pas dans la barre d'adresse (historique, captures d'écran).
    window.history.replaceState(null, '', '/reprendre/');
    setSt({ kind: 'done', project });
  };

  useEffect(() => {
    const k = parseResumeFragment(window.location.hash);
    if (!k) return setSt({ kind: 'invalid', message: 'Lien de reprise incomplet ou mal copié.' });
    void api.getProject(k.ownerToken, k.projectId).then((r) => {
      if (!r.ok) return setSt({ kind: 'invalid', message: errorText(r) });
      const s = loadSession(window.localStorage);
      if (s?.server?.projectId === k.projectId) {
        window.history.replaceState(null, '', '/reprendre/');
        return setSt({ kind: 'done', project: r.body.project });
      }
      const local = loadWorkspace(window.localStorage);
      if (local.status === 'empty') return link(r.body.project, k.ownerToken);
      setSt({ kind: 'confirm', project: r.body.project, token: k.ownerToken, localName: local.status === 'ok' ? local.workspace.draft.name : '(illisible)' });
    });
  }, []);

  return (
    <main id="main" className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-[36px] leading-tight sm:text-[44px]">Reprendre un projet</h1>
      {st.kind === 'loading' && <p aria-busy="true">Vérification du lien…</p>}
      {st.kind === 'invalid' && <p role="alert" data-testid="resume-error">{st.message} <Link href="/" className="underline">Accueil</Link></p>}
      {st.kind === 'confirm' && (
        <div role="alert" className="space-y-2 rounded border border-ko-warning bg-ko-warning-soft p-3 text-sm" data-testid="resume-confirm">
          <p>Ce navigateur contient déjà un autre projet local (« {st.localName} »). Reprendre « {st.project.content.name} » (révision {st.project.revision}) le remplacera dans ce navigateur.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => downloadBytes(window.localStorage.getItem(STORAGE_KEY) ?? '', 'kitchenos-projet-local.json', 'application/json')}>Télécharger le projet local d’abord</button>
            <button type="button" className="btn btn-primary" onClick={() => link(st.project, st.token)}>Remplacer et reprendre</button>
            <Link href="/" className="btn">Annuler</Link>
          </div>
        </div>
      )}
      {st.kind === 'done' && (
        <div className="space-y-2 text-sm" data-testid="resume-done">
          <p role="status">Projet « {st.project.content.name} » repris (révision serveur {st.project.revision}).</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/decouverte/" className="btn btn-primary">Continuer</Link>
            <Link href="/dossier/" className="btn">Dossier et partage</Link>
          </div>
        </div>
      )}
    </main>
  );
}
