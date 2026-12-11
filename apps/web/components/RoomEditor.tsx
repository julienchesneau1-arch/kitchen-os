'use client';
/** S04 Room + S07 Revue + S08 Passport (local). Chargement, autosauvegarde, révisions, exports. */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ProjectContent } from '@kitchenos/domain';
import { canonicalJson, migrateContent, parseProjectContent } from '@kitchenos/domain';
import type { PassportExport } from '@kitchenos/passport';
import { content as fixtureContent, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { initialState, reducer } from '../lib/editor-state';
import { commitRevision, headRevision, loadWorkspace, newWorkspace, trySaveDraft } from '../lib/workspace';
import type { Workspace } from '../lib/workspace';
import { checkImageFile, checkJsonFile, downloadBytes } from '../lib/download';
import { PlanSvg } from './PlanSvg';
import { ProjectNav, SyncBar } from './Shell';
import { useSync } from '../lib/use-project';
import type { LocalSave } from '../lib/use-project';
import { ReviewPanel } from './ReviewPanel';
import { BudgetEditor, ObstaclesEditor, OpeningsEditor, WallsEditor } from './Editors';

type Phase = { kind: 'loading' } | { kind: 'corrupt'; message: string } | { kind: 'ready' };
const now = () => new Date().toISOString();
/** Générateur PDF (pdf-lib) chargé à la demande : le premier écran n'attend pas ce code (PRD PERF-02). */
const loadPassport = () => import('@kitchenos/passport');
const randomId = () => `proj-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

export function RoomEditor() {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [ws, setWs] = useState<Workspace | null>(null);
  const [state, dispatch] = useReducer(reducer, null, () => initialState(newWorkspace('pending', '1970-01-01T00:00:00.000Z').draft));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<LocalSave>({ status: 'idle' });
  /** Écriture du brouillon avec état réel (V11-UX08) : un échec reste visible, le brouillon reste en mémoire. */
  const persist = useCallback((cur: Workspace, content: ProjectContent): Workspace => {
    const r = trySaveDraft(window.localStorage, cur, content);
    setLocal(r.ok ? { status: 'saved', at: now() } : { status: 'error', at: now(), error: r.error, quota: r.quota });
    return r.ws;
  }, []);
  const [refImage, setRefImage] = useState<string | null>(null);
  const [fictive, setFictive] = useState(false);
  const loaded = useRef(false);
  const wsRef = useRef<Workspace | null>(null);
  wsRef.current = ws;
  const contentRef = useRef(state.content);
  contentRef.current = state.content;
  const sync = useSync({
    get: () => (loaded.current && wsRef.current ? { projectId: wsRef.current.projectId, draft: contentRef.current } : null),
    adopt: (content) => {
      dispatch({ type: 'load', content });
      if (wsRef.current) setWs(persist(wsRef.current, content));
    },
  });

  // Chargement initial (navigateur uniquement).
  useEffect(() => {
    const r = loadWorkspace(window.localStorage);
    if (r.status === 'corrupt') {
      setPhase({ kind: 'corrupt', message: r.issues.slice(0, 3).map((i) => `${i.path} : ${i.message}`).join(' ; ') });
      return;
    }
    const w = r.status === 'ok' ? r.workspace : newWorkspace(randomId(), now());
    if (r.status === 'empty') window.localStorage.setItem('kitchenos.l1.workspace', JSON.stringify(w));
    setWs(w);
    dispatch({ type: 'load', content: w.draft });
    loaded.current = true;
    setPhase({ kind: 'ready' });
    setStatus(r.status === 'ok'
      ? `Projet repris (${w.revisions.length} révision(s)).${r.migration ? ` Format local mis à jour v${r.migration.from} → v${r.migration.to} : découverte « non encore renseignée », aucune donnée modifiée.` : ''}`
      : 'Nouveau projet local créé.');
  }, []);

  // Écriture finale au démontage (navigation interne avant la fin du délai d'autosauvegarde).
  // (setState est sans effet après démontage : on écrit directement depuis des références.)
  const latest = useRef(state.content);
  latest.current = state.content;
  useEffect(() => () => {
    // Démontage : plus aucun affichage possible ; l'échec éventuel a déjà été signalé par l'autosauvegarde.
    if (loaded.current && wsRef.current) trySaveDraft(window.localStorage, wsRef.current, latest.current);
  }, []);

  // Écriture immédiate quand la page est quittée (rechargement, fermeture, onglet masqué) avant la fin du délai :
  // le démontage React n'a pas lieu dans ces cas (L6-SAVE-01).
  const draftPending = useRef(false);
  useEffect(() => {
    const flush = () => {
      if (!draftPending.current || !loaded.current || !wsRef.current) return;
      const r = trySaveDraft(window.localStorage, wsRef.current, latest.current);
      if (r.ok) {
        draftPending.current = false;
        wsRef.current = r.ws;
      }
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Autosauvegarde du brouillon (debounce 300 ms).
  useEffect(() => {
    if (!loaded.current || !ws) return;
    draftPending.current = true;
    const t = setTimeout(() => {
      const cur = wsRef.current;
      if (cur) {
        setWs(persist(cur, state.content));
        draftPending.current = false;
      }
    }, 300);
    return () => clearTimeout(t);
    // ws volontairement hors dépendances : seule une modification du contenu déclenche l'écriture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.content]);

  // Raccourcis annuler/refaire hors champs de saisie.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const head = ws ? headRevision(ws) : null;
  const dirty = useMemo(() => !head || canonicalJson(head.content) !== canonicalJson(state.content), [head, state.content]);

  const commit = useCallback(async (): Promise<Workspace | null> => {
    if (!ws) return null;
    const r = await commitRevision(window.localStorage, ws, ws.revisions.length, state.content, now());
    if (r.status === 409) {
      setStatus(`Conflit : la révision ${r.currentRevision} a été enregistrée ailleurs (autre onglet). Rechargez la page pour la récupérer ; rien n’a été écrasé.`);
      return null;
    }
    if (r.status === 422) {
      setStatus(`Enregistrement refusé : ${r.issues.slice(0, 2).map((i) => i.message).join(' ; ')}`);
      return null;
    }
    setWs(r.workspace);
    setStatus(`Révision ${r.revision.revision} enregistrée (${r.revision.checksum.slice(0, 19)}…).`);
    return r.workspace;
  }, [ws, state.content]);

  const exportPassport = useCallback(async (kind: 'pdf' | 'json' | 'csv') => {
    setBusy(true);
    try {
      let w = ws;
      if (dirty) w = await commit();
      const h = w ? headRevision(w) : null;
      if (!w || !h) return;
      const { buildJsonExport, buildReentrySheet, buildSnapshot, reentryCsv, renderPassportPdf } = await loadPassport();
      const snapshot = await buildSnapshot({ projectId: w.projectId, revision: h.revision, content: h.content, generatedAt: now() });
      if (kind === 'pdf') {
        downloadBytes(await renderPassportPdf(snapshot, h.content), `kitchenos-passport-r${h.revision}.pdf`, 'application/pdf');
      } else if (kind === 'json') {
        downloadBytes(JSON.stringify(await buildJsonExport(snapshot, h.content), null, 2), `kitchenos-passport-r${h.revision}.json`, 'application/json');
      } else {
        downloadBytes(reentryCsv(buildReentrySheet(snapshot, h.content)), `kitchenos-fiche-ressaisie-r${h.revision}.csv`, 'text/csv;charset=utf-8');
      }
      setStatus(kind === 'csv'
        ? `Fiche de ressaisie CSV générée pour la révision ${h.revision}.`
        : `Passport ${kind.toUpperCase()} généré pour la révision ${h.revision}.`);
    } catch (e) {
      setStatus(`Échec de génération : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }, [ws, dirty, commit]);

  const importJson = async (f: File) => {
    const err = checkJsonFile(f);
    if (err) return setStatus(`Import refusé : ${err}`);
    let data: unknown;
    try {
      data = JSON.parse(await f.text());
    } catch {
      return setStatus('Import refusé : JSON illisible.');
    }
    let candidate: unknown = data;
    const { EXPORT_FORMAT, verifyJsonExport } = await loadPassport();
    if ((data as { format?: unknown })?.format === EXPORT_FORMAT) {
      const v = await verifyJsonExport(data as PassportExport);
      if (!v.ok) return setStatus(`Import refusé : export altéré (${v.reason}).`);
      candidate = (data as PassportExport).content;
    }
    const m = migrateContent(candidate, now());
    const p = parseProjectContent(m.content);
    if (!p.ok) return setStatus(`Import refusé : ${p.issues.length} problème(s), ex. ${p.issues[0]!.path} — ${p.issues[0]!.message}`);
    dispatch({ type: 'load', content: p.value });
    setFictive(false);
    setStatus(`Dossier importé comme brouillon (non enregistré en révision).${m.migrated ? ` Format v${m.from} converti en v${m.to}.` : ''}`);
  };

  const loadFixture = (key: string) => {
    const room = ROOM_FIXTURES[key as keyof typeof ROOM_FIXTURES];
    if (!room) return;
    dispatch({ type: 'load', content: fixtureContent(key.split('_')[0]!, room) as ProjectContent });
    setFictive(true);
    setStatus(`Exemple fictif ${key} chargé (données synthétiques).`);
  };

  if (phase.kind === 'loading') {
    // Cadre pré-rendu (navigation + titre) : premier écran affiché avant l'exécution du JavaScript.
    return (
      <main id="main" className="mx-auto max-w-[1500px] space-y-4 p-3 sm:p-5">
        <ProjectNav current="/room/" />
        <h1 className="text-[32px] leading-tight">Relevé de la pièce</h1>
        <p className="text-sm text-ko-muted">Murs, portes et fenêtres en millimètres ; une cote inconnue reste inconnue.</p>
        <p className="text-sm" aria-busy="true">Chargement du projet local…</p>
      </main>
    );
  }
  if (phase.kind === 'corrupt') {
    return (
      <main id="main" className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-[32px] leading-tight">Projet local illisible</h1>
        <p className="text-sm" role="alert">Les données enregistrées dans ce navigateur ne respectent pas le format attendu : {phase.message}</p>
        <p className="text-sm">Rien n’a été modifié. Vous pouvez exporter les données brutes avant de réinitialiser.</p>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => downloadBytes(window.localStorage.getItem('kitchenos.l1.workspace') ?? '', 'kitchenos-donnees-brutes.json', 'application/json')}>Exporter les données brutes</button>
          <button type="button" className="btn" onClick={() => { if (window.confirm('Effacer le projet local illisible ?')) { window.localStorage.removeItem('kitchenos.l1.workspace'); window.location.reload(); } }}>Réinitialiser</button>
        </div>
      </main>
    );
  }

  const c = state.content;
  return (
    <main id="main" className="mx-auto max-w-[1500px] space-y-4 p-3 sm:p-5">
      <ProjectNav current="/room/" />
      <SyncBar sync={sync} local={{ save: local, draftJson: () => JSON.stringify(contentRef.current) }} />
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-[32px] leading-tight">
          <label htmlFor="project-name" className="sr-only">Nom du projet</label>
          <input id="project-name" className="rounded border border-transparent bg-transparent px-1 hover:border-ko-line" value={c.name}
            onChange={(e) => dispatch({ type: 'rename', name: e.target.value.slice(0, 200), at: now() })} />
        </h1>
        <span className="text-xs text-ko-muted" data-testid="revision-badge">
          {head ? `Révision ${head.revision}` : 'Aucune révision'}{dirty ? ' · modifications non enregistrées' : ' · à jour'}
        </span>
        <button type="button" className="btn" onClick={() => dispatch({ type: 'undo' })} disabled={state.past.length === 0}>Annuler</button>
        <button type="button" className="btn" onClick={() => dispatch({ type: 'redo' })} disabled={state.future.length === 0}>Rétablir</button>
        <button type="button" className="btn" onClick={() => void commit()} disabled={!dirty || busy}>Enregistrer la révision</button>
        <button type="button" className="btn btn-primary" onClick={() => void exportPassport('pdf')} disabled={busy}>
          {dirty ? 'Enregistrer et générer le Passport PDF' : 'Passport PDF'}
        </button>
        <button type="button" className="btn" onClick={() => void exportPassport('json')} disabled={busy}>Export JSON</button>
      </header>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] text-sm text-ko-muted" data-testid="status">{status}</p>
      {fictive && <p className="rounded bg-ko-focus-soft px-3 py-1 text-xs text-ko-focus">Exemple FICTIF chargé : données synthétiques, aucune donnée client.</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(340px,440px)_1fr]">
        <div className="space-y-4">
          <WallsEditor content={c} dispatch={dispatch} />
          <OpeningsEditor content={c} dispatch={dispatch} />
          <ObstaclesEditor content={c} dispatch={dispatch} />
          <BudgetEditor content={c} dispatch={dispatch} />
          <section className="panel space-y-2 text-sm" aria-labelledby="io-h">
            <h2 id="io-h" className="text-sm font-semibold">Fichiers</h2>
            <p className="rounded bg-ko-sand-soft px-2 py-1 text-xs text-ko-muted" data-testid="integration-status">
              Export vers un logiciel de conception professionnel : <strong>non disponible</strong> (intégration non qualifiée).
              Le Passport PDF et l’export JSON générique restent utilisables.
            </p>
            <div className="space-y-1">
              <button type="button" className="btn" onClick={() => void exportPassport('csv')} disabled={busy}>Fiche de ressaisie (CSV)</button>
              <p className="text-xs text-ko-muted">Le relevé rangé dans l’ordre de saisie (murs, ouvertures, éléments fixes, réseaux), pour le recopier dans un logiciel de conception. Aussi incluse dans le Passport PDF.</p>
            </div>
            <label className="block text-xs">Importer un dossier JSON (KitchenOS)
              <input type="file" accept=".json,application/json" className="mt-1 block text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
            </label>
            <label className="block text-xs">Photo ou croquis de référence (affiché seulement, jamais envoyé ni analysé)
              <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block text-xs" onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const err = checkImageFile(f);
                if (err) return setStatus(`Image refusée : ${err}`);
                setRefImage((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f); });
              }} />
            </label>
            <label className="block text-xs">Charger un exemple fictif
              <select className="field mt-1" defaultValue="" onChange={(e) => { loadFixture(e.target.value); e.target.value = ''; }}>
                <option value="" disabled>Choisir…</option>
                {Object.keys(ROOM_FIXTURES).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
          </section>
        </div>
        <div className="space-y-4">
          <PlanSvg room={c.room} />
          {refImage && (
            <figure className="panel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={refImage} alt="Référence fournie par l’utilisateur (non analysée)" className="max-h-72 w-auto" />
              <figcaption className="mt-1 text-xs text-ko-muted">Référence visuelle locale : aucune lecture automatique (OCR), non enregistrée.</figcaption>
            </figure>
          )}
          <ReviewPanel room={c.room} />
          {ws && ws.revisions.length > 0 && (
            <section className="panel" aria-labelledby="rev-h">
              <h2 id="rev-h" className="text-sm font-semibold">Révisions (immuables)</h2>
              <ol className="mt-2 space-y-1 text-xs">
                {[...ws.revisions].reverse().map((r) => (
                  <li key={r.revision}><strong>r{r.revision}</strong> · {r.createdAt} · <span className="font-mono">{r.checksum.slice(0, 23)}…</span></li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
