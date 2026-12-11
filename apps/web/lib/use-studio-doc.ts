'use client';
/**
 * Session de commandes partagée par les écrans Implantation et Matières (P3b2b) : un seul document, un seul
 * historique annuler / rétablir par écran, écrit dans le brouillon local à chaque geste ; un brouillon changé
 * ailleurs (reprise serveur, autre écran) recharge la session. Extrait tel quel du Studio (P2) pour éviter un double.
 */
import { useEffect, useReducer, useRef } from 'react';
import type { Dispatch } from 'react';
import type { ProjectContent } from '@kitchenos/domain';
import { initSession, studioReducer } from './studio-session';
import type { StudioAction, StudioSession } from './studio-session';
import type { useProject } from './use-project';

type Project = ReturnType<typeof useProject>;

export function useStudioDoc(project: Project): readonly [StudioSession, Dispatch<StudioAction>] {
  const [session, dispatch] = useReducer(studioReducer, null, () => initSession(project.ws!.projectId, project.ws!.draft));
  const c = session.cmd.doc;
  // Session → brouillon local (écriture immédiate) ; brouillon changé ailleurs (reprise serveur) → session rechargée.
  const written = useRef<ProjectContent>(c);
  useEffect(() => {
    if (project.ws && project.ws.draft !== c) {
      written.current = c;
      project.update(() => c);
    }
    // project.update est stable ; seule une nouvelle version du document déclenche l'écriture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);
  const draft = project.ws?.draft;
  useEffect(() => {
    if (draft && draft !== c && draft !== written.current) dispatch({ type: 'load', content: draft });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  return [session, dispatch] as const;
}

const NON_TEXT_INPUTS: ReadonlySet<string> = new Set(['radio', 'checkbox', 'button', 'submit', 'reset']);

/** Raccourcis annuler / rétablir hors champs de saisie (le champ garde son propre annuler natif). */
export function useHistoryKeys(dispatch: Dispatch<StudioAction>, onDone: (msg: string) => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Seuls les champs de TEXTE gardent leur annuler natif ; une radio ou une case (choix d'aspect) n'en a pas.
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const choice = tag === 'INPUT' && NON_TEXT_INPUTS.has((el as HTMLInputElement).type);
      if ((tag === 'INPUT' && !choice) || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); onDone(e.shiftKey ? 'Rétabli.' : 'Annulé.'); }
      else if (k === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); onDone('Rétabli.'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // dispatch est stable ; onDone ne fait qu'afficher un message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
