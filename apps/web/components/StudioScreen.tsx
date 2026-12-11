'use client';
/**
 * S05 Studio d'implantation (PRD S05, A08, A13, T09, M02-10, UX-02).
 * - Une seule source géométrique : la scène (buildScene) alimente le plan 2D, la vue 3D et le dossier.
 * - Palette du catalogue GÉNÉRIQUE (aucune référence fabricant, aucun prix), glisser + alternative clavier complète.
 * - Conflits signalés en rouge sur le plan ET dans la liste : jamais corrigés en silence, jamais de verdict global.
 * - Deux parcours (A13) : libre (palette) ou assisté (propositions de règles déterministes, appliquées après confirmation).
 * - P2 (V11-UX02) : plan majoritaire et UN SEUL panneau contextuel — module sélectionné → ses propriétés et ses cotes,
 *   avec « Terminer » comme unique action primaire ; sinon onglets Ajouter / Propositions / Réglages.
 * - P2 (V9-S01) : cotes module ↔ mur, voisin ou élément fixe affichées pendant le glisser et la sélection, éditables au clavier.
 */
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { canonicalJson } from '@kitchenos/domain';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { CatalogVariant } from '@kitchenos/catalog';
import type { Vec2 } from '@kitchenos/geometry';
import { add, scale, vec } from '@kitchenos/geometry';
import { buildScene, DIM_SIDES, footprint, moduleClearances, placeOnWall, poseForClearance, sceneDigest, snapPose } from '@kitchenos/layout';
import type { Clearance, DimSide, Scene, SnapCandidate } from '@kitchenos/layout';
import { analyzeRoom, evaluateProject, summarize } from '@kitchenos/rules';
import type { RuleResult } from '@kitchenos/rules';
import { applyProposal, DEFAULT_NEEDS, generateLayouts, refuseProposal } from '@kitchenos/assist';
import type { GenerationResult, LayoutProposal, Needs } from '@kitchenos/assist';
import { centreOf, flaggedModules } from '../lib/studio-state';
import type { StudioSession } from '../lib/studio-session';
import { envelope, initSession, outcomeText, studioReducer, touchedModule } from '../lib/studio-session';
import { canRedo, canUndo } from '../lib/history';
import { newLocalId, nowIso } from '../lib/ids';
import { downloadBytes } from '../lib/download';
import { headRevision } from '../lib/workspace';
import { arrowDeg, clearanceDone, clearanceLabel, fmtDim, SIDE_ROLE, targetLabel } from '../lib/dims-view';
import type { Capture3D } from './Studio3D';
import { useProject } from '../lib/use-project';
import { MeasuredInput } from './MeasuredInput';
import { Page, PhaseGuard, SyncBar } from './Shell';

const Studio3D = dynamic(() => import('./Studio3D').then((m) => m.Studio3D), { ssr: false, loading: () => <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p> });

const VIEW_KEY = 'kitchenos.studio.view3d';
const SNAP_KEY = 'kitchenos.studio.snap';
/** Envoi d'une commande du Studio : type, charge utile (horodatage inclus), libellé affiché, options d'enveloppe. */
type Send = (kind: string, payload: unknown, label: string, opts?: Parameters<typeof envelope>[4] & { readonly done?: string }) => void;
const FAMILY_FR: Record<string, string> = { base: 'Meubles bas', wall: 'Meubles hauts', tall: 'Colonnes', island: 'Îlot', filler: 'Fileurs' };
const STATUS_STYLE: Record<RuleResult['status'], string> = {
  FAIL: 'bg-red-100 text-red-800', UNKNOWN: 'bg-amber-100 text-amber-900', PASS: 'bg-emerald-100 text-emerald-800', NOT_APPLICABLE: 'bg-stone-100 text-stone-700',
};
const STATUS_FR: Record<RuleResult['status'], string> = { FAIL: 'FAIL', UNKNOWN: 'INCONNU', PASS: 'PASS', NOT_APPLICABLE: 'N/A' };
const ORDER: RuleResult['status'][] = ['FAIL', 'UNKNOWN', 'PASS', 'NOT_APPLICABLE'];
const NEEDS_FR: Record<keyof Needs, string> = { sink: 'Évier', dishwasher: 'Lave-vaisselle', hob: 'Plaque de cuisson', fridge: 'Réfrigérateur', oven: 'Four en colonne' };
const STRATEGY_FR: Record<string, string> = { linear: 'Linéaire', l_shape: 'En L', parallel: 'Parallèle' };
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const SNAP_FR: Record<SnapCandidate['kind'], string> = { neighbour: 'contre le module voisin', wall: 'dos au mur', axis: 'aligné sur un axe', grid: 'grille' };

export function StudioScreen() {
  const project = useProject();
  return (
    <Page wide title="Studio d’implantation" current="/studio/"
      intro={<>Placez des modules génériques sur votre relevé, en 2D et en 3D. Les contrôles signalent chaque conflit sans rien corriger à votre place ; ils ne valident ni la faisabilité ni le métré.</>}>
      <PhaseGuard phase={project.phase}>
        <SyncBar sync={project.sync} secondary local={{ save: project.local, draftJson: () => (project.ws ? JSON.stringify(project.ws.draft) : null) }} />
        {project.ws && <Studio project={project} />}
      </PhaseGuard>
    </Page>
  );
}

type Pose = Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg'>;

function Studio({ project }: { project: ReturnType<typeof useProject> }) {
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

  const analysis = useMemo(() => analyzeRoom(c.room), [c.room]);
  const frames = analysis.frames;
  const [drag, setDrag] = useState<{ id: string; pose: Pose; snap: SnapCandidate | null } | null>(null);
  /** Contenu affiché : le glisser en cours est un APERÇU (aucune commande tant que le bouton n'est pas relâché). */
  const shown = useMemo<ProjectContent>(() => (drag
    ? { ...c, layout: { ...c.layout, modules: c.layout.modules.map((m) => (m.id === drag.id ? { ...m, ...drag.pose } : m)) } }
    : c), [c, drag]);
  const evaluation = useMemo(() => evaluateProject(shown), [shown]);
  const flagged = useMemo(() => flaggedModules(shown, evaluation.results), [shown, evaluation]);
  const scene = useMemo(() => buildScene(shown, analysis), [shown, analysis]);
  const [digest, setDigest] = useState('');
  useEffect(() => {
    let live = true;
    void sceneDigest(scene).then((d) => { if (live) setDigest(d); });
    return () => { live = false; };
  }, [scene]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<DrawerTab>('add');
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState<LayoutProposal | null>(null);
  const [show3d, setShow3d] = useState(false);
  const [snapOn, setSnapOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const capture = useRef<Capture3D | null>(null);
  useEffect(() => {
    setShow3d(window.localStorage.getItem(VIEW_KEY) === '1');
    setSnapOn(window.localStorage.getItem(SNAP_KEY) !== '0');
  }, []);
  const toggle3d = () => {
    const next = !show3d;
    window.localStorage.setItem(VIEW_KEY, next ? '1' : '0');
    setShow3d(next);
  };
  const toggleSnap = () => {
    const next = !snapOn;
    window.localStorage.setItem(SNAP_KEY, next ? '1' : '0');
    setSnapOn(next);
  };

  // Résultat de la dernière commande : message explicite (jamais un succès supposé) et sélection du module touché.
  const lastRef = useRef<StudioSession['last']>(null);
  useEffect(() => {
    const l = session.last;
    if (!l || l === lastRef.current) return;
    lastRef.current = l;
    setMsg(outcomeText(l.label, l.outcome, l.done));
    if (l.outcome.status !== 'accepted' || !l.outcome.committed) return;
    const removed = l.outcome.patchPreview.some((p) => p.op === 'remove' && p.path.startsWith('layout.modules['));
    const id = touchedModule(l.outcome, null) ?? selectedFromPatch(l.outcome.patchPreview);
    if (removed) setSelected(null);
    else if (id) setSelected(id);
  }, [session.last]);

  /** Une commande par geste, préparée sur la révision courante de la session. */
  const send: Send = (kind, payload, label, opts) => {
    if (typeof window !== 'undefined') window.__kosInputAt = performance.now();
    const { done, ...env } = opts ?? {};
    dispatch({ type: 'command', label, ...(done !== undefined ? { done } : {}), envelope: envelope(session, newLocalId('cmd'), kind, payload, env) });
  };
  const undo = () => { dispatch({ type: 'undo' }); setMsg('Annulé.'); };
  const redo = () => { dispatch({ type: 'redo' }); setMsg('Rétabli.'); };

  // Raccourcis annuler/rétablir hors champs de saisie (le champ garde son propre annuler natif).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); setMsg(e.shiftKey ? 'Rétabli.' : 'Annulé.'); }
      else if (k === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); setMsg('Rétabli.'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Enregistre la révision locale si le brouillon a changé, puis exporte le dossier W0 de CETTE révision. */
  const exportW0 = async () => {
    const ws = project.ws;
    if (!ws) return;
    setBusy(true);
    try {
      let head = headRevision(ws);
      if (!head || canonicalJson(head.content) !== canonicalJson(ws.draft)) {
        const r = await project.commit(nowIso());
        if (!r || r.status === 409) return setMsg(`Export refusé : la révision ${r?.status === 409 ? r.currentRevision : '?'} a été enregistrée ailleurs (autre onglet). Rechargez la page ; rien n’a été écrasé.`);
        if (r.status === 422) return setMsg(`Export refusé : ${r.issues.slice(0, 2).map((i) => i.message).join(' ; ')}`);
        head = r.revision;
      }
      const { buildW0Dossier, buildSnapshot, W0_UI_NOTICE } = await import('@kitchenos/passport');
      const expected = (await buildSnapshot({ projectId: ws.projectId, revision: head.revision, content: head.content, generatedAt: nowIso() })).layout.sceneDigest;
      const shot = show3d ? capture.current?.() ?? null : null;
      const png = shot && shot.digest === expected ? shot.png : null;
      const reason = !show3d ? 'vue 3D non affichée au moment de l’export (aucune capture)' : !shot ? 'WebGL indisponible : aucune capture' : 'la vue 3D affichée ne correspond pas à cette révision';
      const d = await buildW0Dossier({ projectId: ws.projectId, revision: head.revision, content: head.content, generatedAt: nowIso(), view3dPng: png, ...(png ? {} : { view3dUnavailableReason: reason }) });
      downloadBytes(d.zip, `${d.folder}.zip`, 'application/zip');
      setMsg(`Dossier W0 exporté pour la révision ${d.manifest.revisionId} : ${d.manifest.files.length} fichier(s) + manifeste${d.manifest.omitted.length ? ` (${d.manifest.omitted.length} omis, motifs au manifeste)` : ''}. ${W0_UI_NOTICE}`);
    } catch (e) {
      setMsg(`Échec de l’export W0 : ${e instanceof Error ? e.message : String(e)} — le brouillon est intact.`);
    } finally {
      setBusy(false);
    }
  };

  const traceable = analysis.trace.status === 'closed';
  const sel = shown.layout.modules.find((m) => m.id === selected) ?? null;
  /** Cotes du module glissé (aperçu en direct) ou sélectionné, calculées sur la scène affichée. */
  const dimId = drag?.id ?? sel?.id ?? null;
  const dims = useMemo(() => (dimId ? moduleClearances(scene, dimId) : []), [scene, dimId]);
  /** Saisie d'une cote : nouvelle position au mm entier, cote obtenue recalculée et annoncée si elle diffère. */
  const setClearance = (id: string, side: DimSide, value: number) => {
    const r = poseForClearance(scene, id, side, value);
    if (!r.ok) return setMsg(`Cote refusée : ${r.reason}. Rien n’a été modifié.`);
    send('module.set_pose', { id, xMm: r.pose.xMm, yMm: r.pose.yMm }, 'Cote', { done: clearanceDone(value, r.expectedMm) });
  };
  const head = project.ws ? headRevision(project.ws) : null;

  return (
    <div className="space-y-4" data-testid="studio" data-revision={session.cmd.revision}>
      {!traceable && (
        <p role="alert" className="panel text-sm text-amber-900">
          Relevé non fermé ou incomplet : vous pouvez placer des modules, mais aucune proposition assistée n’est faite et les contrôles restent partiels.
          <Link href="/room/" className="ml-1 underline">Compléter le relevé</Link>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Historique et dossier">
        <button type="button" className="btn" onClick={undo} disabled={!canUndo(session.history)} data-testid="studio-undo" title="Ctrl+Z">Annuler</button>
        <button type="button" className="btn" onClick={redo} disabled={!canRedo(session.history)} data-testid="studio-redo" title="Ctrl+Maj+Z">Rétablir</button>
        <span className="text-[11px] text-stone-600" data-testid="studio-history">{session.history.past.length} geste(s) annulable(s) · révision locale enregistrée : {head ? head.revision : 'aucune'}</span>
        <button type="button" className="btn ml-auto" onClick={() => void exportW0()} disabled={busy} data-testid="export-w0">
          {busy ? 'Export…' : 'Enregistrer et exporter le dossier W0'}
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] text-xs text-stone-700" data-testid="studio-message">{msg}</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <StudioPlan scene={scene} digest={digest} content={shown} frames={frames} flagged={flagged} selected={selected} preview={preview} snapOn={snapOn} onToggleSnap={toggleSnap}
            snap={drag?.snap ?? null} dims={dims}
            onSelect={setSelected}
            onDrag={(id, pose, snap) => setDrag(pose ? { id, pose, snap } : null)}
            onDrop={(id, pose) => { setDrag(null); send('module.set_pose', { id, ...pose }, 'Déplacement'); }}
            onKey={(e) => {
              if (!selected) return false;
              if (e.ctrlKey || e.metaKey) return false;
              const step = e.shiftKey ? 100 : 10;
              const k = e.key;
              if (k === 'ArrowLeft') send('module.nudge', { id: selected, dx: -step, dy: 0 }, 'Déplacement');
              else if (k === 'ArrowRight') send('module.nudge', { id: selected, dx: step, dy: 0 }, 'Déplacement');
              else if (k === 'ArrowUp') send('module.nudge', { id: selected, dx: 0, dy: step }, 'Déplacement');
              else if (k === 'ArrowDown') send('module.nudge', { id: selected, dx: 0, dy: -step }, 'Déplacement');
              else if (k === 'r') send('module.rotate', { id: selected, deltaDeg: 90 }, 'Rotation');
              else if (k === 'R') send('module.rotate', { id: selected, deltaDeg: -90 }, 'Rotation');
              else if (k === 'Delete' || k === 'Backspace') send('module.remove', { id: selected }, 'Suppression');
              else if (k === 'Escape') setSelected(null);
              else return false;
              return true;
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn" aria-pressed={show3d} onClick={toggle3d} data-testid="toggle-3d">{show3d ? 'Masquer la vue 3D' : 'Afficher la vue 3D'}</button>
            <span className="font-mono text-[10px] text-stone-500" data-testid="scene-digest">{digest ? `scène ${digest.slice(7, 19)}…` : ''}</span>
          </div>
          {show3d && <Studio3D scene={scene} digest={digest} flagged={flagged} selected={selected} captureRef={capture} />}
          <RulesPanel results={evaluation.results} onSelect={setSelected} />
        </div>
        <aside className="space-y-3" aria-label="Panneau contextuel du studio" data-testid="studio-drawer" data-context={sel ? 'module' : tab}>
          {sel && <Inspector m={sel} send={send} onDone={() => setSelected(null)} scene={scene} dims={dragOrSelf(drag?.id, sel.id) ? dims : []} onClearance={setClearance}
            results={evaluation.results.filter((r) => r.subject.kind === 'module' && r.subject.id === sel.id)} />}
          {/* Panneaux gardés montés (état des propositions conservé) mais un seul visible à la fois. */}
          <div hidden={sel !== null} className="space-y-3">
            <DrawerTabs tab={tab} onTab={setTab} />
            <div role="tabpanel" id="drawer-panel-add" aria-labelledby="drawer-tab-add" hidden={tab !== 'add'}>
              <Palette content={c} frames={frames} analysis={analysis} send={send} />
            </div>
            <div role="tabpanel" id="drawer-panel-proposals" aria-labelledby="drawer-tab-proposals" hidden={tab !== 'proposals'}>
              <Assistant content={c} traceable={traceable} preview={preview} onPreview={setPreview}
                onApplied={(next, added) => { send('assistant.apply', { content: next }, 'Proposition', { actor: 'assistant', confirmedFields: ['proposal'], done: `Proposition appliquée : ${added.length} module(s) ajouté(s), modifiables ensuite.` }); setPreview(null); setSelected(added[0] ?? null); }}
                onRefused={(next) => { send('assistant.refuse', { content: next }, 'Refus de la proposition', { actor: 'assistant', done: 'Proposition refusée : elle ne sera plus reproposée automatiquement.' }); setPreview(null); }}
                onError={setMsg} />
            </div>
            <div role="tabpanel" id="drawer-panel-settings" aria-labelledby="drawer-tab-settings" hidden={tab !== 'settings'}>
              <section className="panel space-y-2" aria-labelledby="overhang-h" data-testid="settings">
                <h2 id="overhang-h" className="text-sm font-semibold">Plan de travail</h2>
                <MeasuredInput label="Débord du plan au-delà des façades" value={c.layout.worktopOverhangMm} unit="mm" integer min={0} max={500} testId="overhang"
                  {...(c.layout.worktopOverhangMm.kind === 'unknown' ? { hint: 'Inconnu : les passages entre meubles ne sont pas certifiés.' } : {})}
                  onCommit={(v) => send('layout.set_overhang', { value: v, at: nowIso() }, 'Débord du plan')} />
              </section>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Les cotes affichées dans l'inspecteur sont celles du module inspecté (pas d'un autre module en cours de glisser). */
const dragOrSelf = (dragId: string | undefined, selId: string) => dragId === undefined || dragId === selId;

type DrawerTab = 'add' | 'proposals' | 'settings';
const TABS: readonly { id: DrawerTab; label: string }[] = [{ id: 'add', label: 'Ajouter' }, { id: 'proposals', label: 'Propositions' }, { id: 'settings', label: 'Réglages' }];

/** Onglets du tiroir (motif ARIA tabs : flèches gauche/droite, Début/Fin ; un seul onglet dans l'ordre de tabulation). */
function DrawerTabs({ tab, onTab }: { tab: DrawerTab; onTab: (t: DrawerTab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const t = TABS[(i + TABS.length) % TABS.length]!;
    onTab(t.id);
    refs.current[TABS.indexOf(t)]?.focus();
  };
  return (
    <div role="tablist" aria-label="Outils du studio" className="flex gap-1 rounded bg-stone-100 p-1">
      {TABS.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`drawer-tab-${t.id}`} aria-controls={`drawer-panel-${t.id}`}
          aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} data-testid={`drawer-tab-${t.id}`}
          className={`min-h-[32px] flex-1 rounded px-2 text-sm font-medium ${tab === t.id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-700 hover:bg-stone-50'}`}
          onClick={() => onTab(t.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') go(i + 1);
            else if (e.key === 'ArrowLeft') go(i - 1);
            else if (e.key === 'Home') go(0);
            else if (e.key === 'End') go(TABS.length - 1);
            else return;
            e.preventDefault();
          }}>{t.label}</button>
      ))}
    </div>
  );
}

/** Module modifié par un commit (premier identifiant cité dans le diff). */
function selectedFromPatch(p: readonly { readonly path: string; readonly op: string }[]): string | null {
  const m = p.find((x) => x.op !== 'remove' && x.path.startsWith('layout.modules['));
  return m ? m.path.slice('layout.modules['.length, -1) : null;
}

/* ------------------------------- Plan 2D ------------------------------- */

function StudioPlan(props: {
  scene: Scene; digest: string; content: ProjectContent; frames: ReturnType<typeof analyzeRoom>['frames'];
  flagged: ReadonlyMap<string, 'FAIL' | 'UNKNOWN'>; selected: string | null; preview: LayoutProposal | null;
  snapOn: boolean; onToggleSnap: () => void; snap: SnapCandidate | null; dims: readonly Clearance[];
  onSelect: (id: string | null) => void; onDrag: (id: string, pose: Pose | null, snap: SnapCandidate | null) => void; onDrop: (id: string, pose: Pose) => void;
  onKey: (e: React.KeyboardEvent) => boolean;
}) {
  const { scene, content, frames, flagged, selected, preview } = props;
  const svg = useRef<SVGSVGElement | null>(null);
  /** Ancrage du geste : centre et pointeur au départ ; la pose est recalculée depuis l'ancrage à chaque pas (aucun cumul). */
  const dragRef = useRef<{ id: string; start: Vec2; centre: Vec2; m: PlacedModule; pose: Pose | null; snap: SnapCandidate | null } | null>(null);
  /** Millimètres de pièce par pixel écran (zoom courant du plan). */
  const mmPerPx = () => {
    const ctm = svg.current?.getScreenCTM();
    const k = ctm ? Math.hypot(ctm.a, ctm.b) : 0;
    return k > 0 ? 1 / k : 0;
  };

  // Latence saisie → rendu (instrumentation lecture seule, mêmes conventions que le relevé).
  useEffect(() => {
    if (window.__kosInputAt === undefined) return;
    (window.__kosLatencies ??= []).push(performance.now() - window.__kosInputAt);
    window.__kosInputAt = undefined;
  }, [scene]);

  const pts = scene.walls.flatMap((w) => [w.a, w.b]);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = pts.length ? Math.min(...xs) : 0;
  const maxX = pts.length ? Math.max(...xs) : 4000;
  const minY = pts.length ? Math.min(...ys) : 0;
  const maxY = pts.length ? Math.max(...ys) : 3000;
  const pad = Math.max(maxX - minX, maxY - minY, 1000) * 0.12;
  const unit = Math.max(maxX - minX, maxY - minY, 1000) / 40;
  const viewBox = `${minX - pad} ${-(maxY + pad)} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`;
  const poly = (q: readonly Vec2[]) => q.map((p) => `${p.x},${-p.y}`).join(' ');

  const toRoom = (e: React.PointerEvent): Vec2 | null => {
    const s = svg.current;
    const ctm = s?.getScreenCTM();
    if (!s || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return vec(p.x, -p.y);
  };

  const ghosts = useMemo(() => {
    if (!preview) return [];
    const idx = new Map(content.room.walls.map((w, i) => [w.id, i]));
    return preview.modules.flatMap((pm, i) => {
      const f = frames[idx.get(pm.wallId) ?? -1];
      const v = variantById(GENERIC_CATALOG, pm.variantId);
      if (!f || !v) return [];
      const m = moduleFromVariant({ catalog: GENERIC_CATALOG, variant: v, id: `apercu-${i}`, at: '1970-01-01T00:00:00.000Z', placement: placeOnWall(f, pm.offsetMm, 0, v.widthMm) });
      return [{ key: m.id, q: footprint(m), wall: m.family === 'wall' }];
    });
  }, [preview, content.room.walls, frames]);

  const area = scene.traceStatus === 'closed' && scene.walls.length > 2 ? scene.walls.map((w) => w.a) : null;
  return (
    <figure className="panel">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
        <span>Plan d’implantation (vue de dessus)</span>
        <span className="text-[11px] font-normal text-stone-600">Clavier : Tab = module suivant · flèches = 10 mm (Maj : 100 mm) · r / R = rotation ±90° · Suppr = retirer · Échap = désélectionner · Ctrl+Z / Ctrl+Maj+Z = annuler / rétablir</span>
      </figcaption>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px]">
        <label className="flex items-center gap-1"><input type="checkbox" checked={props.snapOn} onChange={props.onToggleSnap} data-testid="snap-toggle" />Aimantation (mur, voisin, axe)</label>
        <span className="text-stone-600" data-testid="snap-target">{props.snap ? `Aimanté : ${SNAP_FR[props.snap.kind]} (${props.snap.ref})` : props.snapOn ? 'Aucune cible d’aimantation' : 'Aimantation désactivée : position libre'}</span>
      </div>
      <svg ref={svg} data-testid="studio-plan" data-scene-digest={props.digest} data-snap={props.snap ? `${props.snap.kind}:${props.snap.ref}` : ''} role="group" tabIndex={0}
        aria-label={`Plan d’implantation : ${scene.modules.length} module(s)${flagged.size ? `, ${[...flagged.values()].filter((s) => s === 'FAIL').length} en conflit` : ''}`}
        viewBox={viewBox} className="h-[52vh] min-h-[300px] w-full touch-none rounded bg-stone-50"
        onKeyDown={(e) => { if (props.onKey(e)) e.preventDefault(); }}
        onPointerDown={(e) => { if (e.target === e.currentTarget) props.onSelect(null); }}>
        {area && <polygon points={poly(area)} fill="#efe3d0" opacity={0.55} />}
        {scene.walls.map((w) => <line key={w.id} x1={w.a.x} y1={-w.a.y} x2={w.b.x} y2={-w.b.y} stroke="#1f1d1a" strokeWidth={unit * 0.2} strokeLinecap="round" />)}
        {scene.openings.map((o) => (
          <g key={o.id}><line x1={o.a.x} y1={-o.a.y} x2={o.b.x} y2={-o.b.y} stroke="#faf8f4" strokeWidth={unit * 0.8} /><line x1={o.a.x} y1={-o.a.y} x2={o.b.x} y2={-o.b.y} stroke="#1d4ed8" strokeWidth={unit * 0.28} /></g>
        ))}
        {scene.obstacles.map((o) => <polygon key={o.id} points={poly(o.footprint)} fill="#fde68a" stroke="#a16207" strokeWidth={unit * 0.08}><title>{o.label} (élément fixe)</title></polygon>)}
        {ghosts.map((g) => <polygon key={g.key} points={poly(g.q)} fill="#93c5fd" fillOpacity={g.wall ? 0.25 : 0.45} stroke="#1d4ed8" strokeDasharray={`${unit / 3} ${unit / 5}`} strokeWidth={unit * 0.08} data-testid="ghost-module" />)}
        {scene.modules.map((sm) => {
          const m = content.layout.modules.find((x) => x.id === sm.id)!;
          const flag = flagged.get(sm.id);
          const isSel = sm.id === selected;
          const ctr = centreOf(m);
          const fill = flag === 'FAIL' ? '#fecaca' : sm.family === 'wall' ? '#f5ebdc' : sm.family === 'tall' ? '#d6b48c' : '#e7d3b8';
          return (
            <g key={sm.id} data-testid={`module-${sm.id}`} data-status={flag ?? 'OK'} data-x={m.xMm} data-y={m.yMm} data-rot={m.rotationDeg}
              tabIndex={0} role="button" aria-pressed={isSel}
              aria-label={`${sm.label} (${sm.id}) ${flag === 'FAIL' ? '— en conflit' : flag === 'UNKNOWN' ? '— à vérifier' : ''}`}
              onFocus={() => props.onSelect(sm.id)}
              onPointerDown={(e) => {
                const p = toRoom(e);
                if (!p) return;
                e.stopPropagation();
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                props.onSelect(sm.id);
                dragRef.current = { id: sm.id, start: p, centre: ctr, m, pose: null, snap: null };
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                const p = d && toRoom(e);
                if (!d || !p) return;
                const centre = add(d.centre, add(p, scale(d.start, -1)));
                const others = content.layout.modules.filter((x) => x.id !== d.id);
                const r = snapPose(frames, others, d.m, centre, { enabled: props.snapOn, mmPerPx: mmPerPx(), previous: d.snap });
                d.pose = r.pose;
                d.snap = r.chosen;
                props.onDrag(d.id, d.pose, d.snap);
              }}
              onPointerUp={() => {
                const d = dragRef.current;
                dragRef.current = null;
                if (d?.pose) props.onDrop(d.id, d.pose);
                else if (d) props.onDrag(d.id, null, null);
              }}
              className="cursor-move outline-none">
              <polygon points={poly(sm.footprint)} fill={fill} fillOpacity={sm.family === 'wall' ? 0.6 : 0.95}
                stroke={isSel ? '#1d4ed8' : flag === 'FAIL' ? '#b91c1c' : '#6f4a25'} strokeWidth={unit * (isSel ? 0.16 : 0.07)}
                strokeDasharray={sm.family === 'wall' ? `${unit / 4} ${unit / 6}` : undefined} />
              <line x1={sm.front.a.x} y1={-sm.front.a.y} x2={sm.front.b.x} y2={-sm.front.b.y} stroke="#1f1d1a" strokeWidth={unit * 0.12} />
              <text x={ctr.x} y={-ctr.y} fontSize={unit * 0.7} textAnchor="middle" dominantBaseline="middle" fill="#1f1d1a" pointerEvents="none">{sm.id}</text>
            </g>
          );
        })}
        <g data-testid="dims" pointerEvents="none">
          {props.dims.map((d) => {
            const n = vec(-d.dir.y * unit * 0.35, d.dir.x * unit * 0.35);
            const mid = scale(add(d.from, d.to), 0.5);
            const tick = (p: Vec2) => <line x1={p.x - n.x} y1={-(p.y - n.y)} x2={p.x + n.x} y2={-(p.y + n.y)} stroke="#0f766e" strokeWidth={unit * 0.06} />;
            return (
              <g key={d.side} data-testid={`dim-${d.side}`} data-value={d.distanceMm} data-target={`${d.target.kind}:${d.target.id}`}>
                <title>{`${clearanceLabel(scene, d)} : ${fmtDim(d.distanceMm)} mm`}</title>
                {d.distanceMm > 0 && <line x1={d.from.x} y1={-d.from.y} x2={d.to.x} y2={-d.to.y} stroke="#0f766e" strokeWidth={unit * 0.06} strokeDasharray={`${unit / 4} ${unit / 8}`} />}
                {d.distanceMm > 0 && tick(d.from)}
                {tick(d.to)}
                <text x={mid.x + n.x * 2.2} y={-(mid.y + n.y * 2.2)} fontSize={unit * 0.95} textAnchor="middle" dominantBaseline="middle" fill="#0f766e"
                  stroke="#faf8f4" strokeWidth={unit * 0.18} paintOrder="stroke" fontWeight={600}>{fmtDim(d.distanceMm)}</text>
              </g>
            );
          })}
        </g>
      </svg>
      <p className="mt-2 text-[11px] text-stone-600">
        Cotes vertes = distance libre (mm) du module sélectionné ou déplacé jusqu’au mur, au voisin ou à l’élément fixe le plus proche, arrondie vers le bas au dixième ; aucune cote sans cible (jamais 0 par défaut).
        Trait épais = façade. Pointillés = meuble haut. Rouge = conflit certain (chevauchement, hors pièce, élément fixe, baie). Bleu pointillé = aperçu d’une proposition (non appliquée).
        Le glisser aimante (seuil 12 px à l’écran, quel que soit le zoom) au voisin, au mur ou à l’axe d’un autre module (îlot : axe seulement) ; la saisie au clavier ou dans l’inspecteur n’est jamais aimantée.
      </p>
    </figure>
  );
}

/* ------------------------------- Palette (parcours libre) ------------------------------- */

function Palette({ content, frames, analysis, send }: {
  content: ProjectContent; frames: ReturnType<typeof analyzeRoom>['frames']; analysis: ReturnType<typeof analyzeRoom>;
  send: Send;
}) {
  const id = useId();
  const [variantId, setVariantId] = useState('gen-base-600');
  const walls = content.room.walls.map((w, i) => ({ w, i, f: frames[i] })).filter((x) => x.f);
  const [wall, setWall] = useState(0);
  const [offset, setOffset] = useState('0');
  const families = useMemo(() => {
    const g = new Map<string, CatalogVariant[]>();
    for (const v of GENERIC_CATALOG.variants) g.set(v.family, [...(g.get(v.family) ?? []), v]);
    return [...g.entries()];
  }, []);
  const v = variantById(GENERIC_CATALOG, variantId);
  const off = Number(offset.trim().replace(',', '.'));
  const centre = useMemo(() => {
    const p = analysis.trace.points.slice(0, -1);
    return p.length ? scale(p.reduce((s, q) => add(s, q), vec(0, 0)), 1 / p.length) : vec(2000, 1500);
  }, [analysis]);
  return (
    <section className="panel space-y-2" aria-labelledby={`${id}-h`} data-testid="palette">
      <h2 id={`${id}-h`} className="text-sm font-semibold">Parcours libre : palette</h2>
      <p className="text-[11px] text-stone-600">Catalogue {GENERIC_CATALOG.catalogId} v{GENERIC_CATALOG.version} — modules GÉNÉRIQUES (aucune marque, aucun prix) ; dimensions à valider.</p>
      <label className="block text-xs font-medium" htmlFor={`${id}-v`}>Module</label>
      <select id={`${id}-v`} className="field" value={variantId} onChange={(e) => setVariantId(e.target.value)} data-testid="palette-variant">
        {families.map(([fam, vs]) => (
          <optgroup key={fam} label={FAMILY_FR[fam] ?? fam}>
            {vs.map((x) => <option key={x.variantId} value={x.variantId}>{x.label} — {x.widthMm} × {x.depthMm} × {x.heightMm} mm</option>)}
          </optgroup>
        ))}
      </select>
      {v?.family !== 'island' ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium" htmlFor={`${id}-w`}>Contre le mur</label>
            <select id={`${id}-w`} className="field" value={wall} onChange={(e) => setWall(Number(e.target.value))} data-testid="palette-wall">
              {walls.map(({ w, i, f }) => <option key={w.id} value={i}>{w.label} ({fmt(f!.lengthMm)} mm)</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium" htmlFor={`${id}-o`}>Depuis le début du mur (mm)</label>
            <input id={`${id}-o`} className="field" inputMode="numeric" value={offset} onChange={(e) => setOffset(e.target.value)} data-testid="palette-offset" />
          </div>
          <button type="button" className="btn btn-primary col-span-2" disabled={walls.length === 0} data-testid="palette-add"
            onClick={() => send('module.add_on_wall', { variantId, wallIndex: wall, offsetMm: off, at: nowIso() }, 'Ajout')}>Ajouter contre le mur</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full" data-testid="palette-add-free"
          onClick={() => send('module.add_free', { variantId, x: centre.x, y: centre.y, rotationDeg: 0, at: nowIso() }, 'Ajout')}>Ajouter au centre de la pièce</button>
      )}
      {v?.family !== 'island' && (
        <button type="button" className="btn w-full" data-testid="palette-add-free"
          onClick={() => send('module.add_free', { variantId, x: centre.x, y: centre.y, rotationDeg: 0, at: nowIso() }, 'Ajout')}>Poser librement au centre</button>
      )}
    </section>
  );
}

/* ------------------------------- Inspecteur ------------------------------- */

function NumField({ label, value, onCommit, testId, step }: { label: string; value: number; onCommit: (v: number) => void; testId: string; step?: string }) {
  const id = useId();
  const [raw, setRaw] = useState(String(value));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setRaw(String(value)); setErr(null); }, [value]);
  const commit = () => {
    const s = raw.trim().replace(/\s/g, '').replace(',', '.');
    const n = Number(s);
    if (s === '' || !Number.isFinite(n)) return setErr('Nombre attendu');
    setErr(null);
    if (n !== value) onCommit(n);
  };
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-medium text-stone-700">{label}</label>
      <input id={id} className="field" inputMode="decimal" value={raw} data-testid={testId} aria-invalid={err !== null} step={step}
        onChange={(e) => setRaw(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
      {err && <p role="alert" className="text-[11px] text-red-700">{err}</p>}
    </div>
  );
}

/** Champ de cote : affiche la valeur arrondie vers le bas ; ne commet que si l'utilisateur a changé le texte. */
function CoteField({ c, label, target, onCommit }: { c: Clearance; label: string; target: string; onCommit: (v: number) => void }) {
  const id = useId();
  const shownText = fmtDim(c.distanceMm).replace(/\s/g, '');
  const [raw, setRaw] = useState(shownText);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setRaw(shownText); setErr(null); }, [shownText]);
  const commit = () => {
    const s = raw.trim().replace(/\s/g, '').replace(',', '.');
    if (s === shownText.replace(',', '.')) return setErr(null);
    const n = Number(s);
    if (s === '' || !Number.isFinite(n)) return setErr('Nombre attendu (mm)');
    if (n < 0) return setErr('Une cote est positive ou nulle');
    setErr(null);
    onCommit(n);
  };
  return (
    <div className="grid grid-cols-[18px_minmax(0,1fr)_88px] items-center gap-2">
      <svg viewBox="-10 -10 20 20" className="h-4 w-4 text-teal-800" aria-hidden="true">
        <g transform={`rotate(${arrowDeg(c.dir)})`}><path d="M-7 0 H6 M2 -4 L6 0 L2 4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></g>
      </svg>
      <label htmlFor={id} className="text-[11px] leading-tight text-stone-800">
        <span className="font-medium">{SIDE_ROLE[c.side]}</span> → {target}
        <span className="sr-only"> ({label})</span>
      </label>
      <input id={id} className="field text-right" inputMode="decimal" value={raw} data-testid={`cote-${c.side}`} data-value={c.distanceMm} aria-invalid={err !== null}
        onChange={(e) => setRaw(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
      {err && <p role="alert" className="col-span-3 text-[11px] text-red-700">{err}</p>}
    </div>
  );
}

function Inspector({ m, send, onDone, results, scene, dims, onClearance }: {
  m: PlacedModule; send: Send; onDone: () => void; results: readonly RuleResult[];
  scene: Scene; dims: readonly Clearance[]; onClearance: (id: string, side: DimSide, v: number) => void;
}) {
  const same = GENERIC_CATALOG.variants.filter((v) => v.family === m.family);
  const missing = DIM_SIDES.filter((s) => !dims.some((d) => d.side === s));
  return (
    <section className="panel space-y-2" aria-labelledby="insp-h" data-testid="inspector"
      onKeyDown={(e) => { const tag = (e.target as HTMLElement).tagName; if (e.key === 'Escape' && tag !== 'INPUT' && tag !== 'SELECT') { e.preventDefault(); onDone(); } }}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="insp-h" className="text-sm font-semibold">{m.label} <span className="font-mono text-[11px] text-stone-500">{m.id}</span></h2>
        <button type="button" className="btn btn-primary" onClick={onDone} data-testid="studio-done" title="Échap">Terminer</button>
      </div>
      <fieldset className="space-y-1 rounded border border-teal-200 bg-teal-50/40 p-2" data-testid="insp-cotes">
        <legend className="px-1 text-[11px] font-semibold text-teal-900">Cotes (distance libre, mm) — saisir une valeur déplace le module</legend>
        {DIM_SIDES.flatMap((side) => {
          const d = dims.find((x) => x.side === side);
          return d ? [<CoteField key={side} c={d} label={clearanceLabel(scene, d)} target={targetLabel(scene, d.target)} onCommit={(v) => onClearance(m.id, side, v)} />] : [];
        })}
        {missing.length > 0 && (
          <p className="text-[11px] text-stone-600" data-testid="insp-cotes-missing">
            {missing.map((s) => SIDE_ROLE[s].toLowerCase()).join(', ')} : aucune cible (relevé ouvert ou rien de ce côté) — aucune cote, jamais 0 par défaut.
          </p>
        )}
      </fieldset>
      <p className="text-[11px] text-stone-600">Origine : {m.provenance.sourceType === 'assistant_proposal' ? 'proposition assistée confirmée' : 'catalogue générique'} · {m.catalogRef ? `variante ${m.catalogRef.variantId}` : 'sans référence'}</p>
      <label className="block text-[11px] font-medium" htmlFor="insp-variant">Variante</label>
      <select id="insp-variant" className="field" value={m.catalogRef?.variantId ?? ''} data-testid="insp-variant"
        onChange={(e) => send('module.change_variant', { id: m.id, variantId: e.target.value, at: nowIso() }, 'Changement de variante')}>
        {!m.catalogRef && <option value="">(sans référence)</option>}
        {same.map((v) => <option key={v.variantId} value={v.variantId}>{v.label}</option>)}
      </select>
      <div className="grid grid-cols-3 gap-2">
        <NumField label="X (mm)" value={m.xMm} testId="insp-x" onCommit={(v) => send('module.set_pose', { id: m.id, xMm: v }, 'Position')} />
        <NumField label="Y (mm)" value={m.yMm} testId="insp-y" onCommit={(v) => send('module.set_pose', { id: m.id, yMm: v }, 'Position')} />
        <NumField label="Rotation (°)" value={m.rotationDeg} testId="insp-rot" onCommit={(v) => send('module.set_pose', { id: m.id, rotationDeg: v }, 'Rotation')} />
      </div>
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Déplacer de 10 mm">
        <button type="button" className="btn justify-center" aria-label="Déplacer vers la gauche de 10 mm" onClick={() => send('module.nudge', { id: m.id, dx: -10, dy: 0 }, 'Déplacement')}>←</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers la droite de 10 mm" onClick={() => send('module.nudge', { id: m.id, dx: 10, dy: 0 }, 'Déplacement')}>→</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers le haut du plan de 10 mm" onClick={() => send('module.nudge', { id: m.id, dx: 0, dy: 10 }, 'Déplacement')}>↑</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers le bas du plan de 10 mm" onClick={() => send('module.nudge', { id: m.id, dx: 0, dy: -10 }, 'Déplacement')}>↓</button>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1 justify-center" data-testid="insp-rotate" onClick={() => send('module.rotate', { id: m.id, deltaDeg: 90 }, 'Rotation')}>Pivoter 90°</button>
        <button type="button" className="btn flex-1 justify-center" data-testid="insp-delete" onClick={() => send('module.remove', { id: m.id }, 'Suppression')}>Retirer</button>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer">Dimensions (modifier = « à valider »)</summary>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <NumField label="Largeur (mm)" value={m.widthMm} testId="insp-w" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { widthMm: v } }, 'Dimensions')} />
          <NumField label="Profondeur (mm)" value={m.depthMm} testId="insp-d" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { depthMm: v } }, 'Dimensions')} />
          <NumField label="Hauteur (mm)" value={m.heightMm} testId="insp-h" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { heightMm: v } }, 'Dimensions')} />
          <NumField label="Hauteur de pose (mm)" value={m.elevationMm} testId="insp-e" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { elevationMm: v } }, 'Dimensions')} />
        </div>
      </details>
      {results.length > 0 && (
        <ul className="space-y-1 text-[11px]" aria-label="Contrôles de ce module">
          {[...results].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)).map((r, i) => (
            <li key={`${r.ruleId}-${i}`}><span className={`badge mr-1 ${STATUS_STYLE[r.status]}`}>{STATUS_FR[r.status]}</span>{r.message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------- Contrôles ------------------------------- */

function RulesPanel({ results, onSelect }: { results: readonly RuleResult[]; onSelect: (id: string) => void }) {
  const layout = results.filter((r) => r.ruleId.startsWith('R-LAY-'));
  const room = results.filter((r) => !r.ruleId.startsWith('R-LAY-'));
  const s = summarize(layout);
  const sr = summarize(room);
  const sorted = [...layout].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  return (
    <section className="panel" aria-labelledby="lay-rules-h" data-testid="layout-rules">
      <h2 id="lay-rules-h" className="text-sm font-semibold">Contrôles de l’implantation</h2>
      <p className="mt-1 text-xs text-stone-600" data-testid="layout-counts">
        {s.counts.FAIL} FAIL · {s.counts.UNKNOWN} inconnu(s) · {s.counts.PASS} PASS · {s.counts.NOT_APPLICABLE} N/A — aucun verdict global ; rien n’est corrigé automatiquement.
        Relevé : {sr.counts.FAIL} FAIL, {sr.counts.UNKNOWN} inconnu(s) (<Link href="/room/" className="underline">voir le relevé</Link>).
      </p>
      <ul className="mt-2 max-h-[36vh] space-y-1 overflow-auto pr-1">
        {sorted.map((r, i) => (
          <li key={`${r.ruleId}-${r.subject.id}-${i}`} className="text-xs" data-testid={`lay-${r.ruleId}-${r.subject.id}`} data-status={r.status}>
            <span className={`badge mr-1 ${STATUS_STYLE[r.status]}`}>{STATUS_FR[r.status]}</span>
            <span className="font-mono text-[10px] text-stone-500">{r.ruleId}</span>{' '}
            {r.subject.kind === 'module' ? <button type="button" className="text-left underline" onClick={() => onSelect(r.subject.id)}>{r.message}</button> : r.message}
            {r.alternatives.length > 0 && r.status !== 'PASS' && <span className="block pl-14 text-stone-500">→ {r.alternatives.join(' · ')}</span>}
          </li>
        ))}
        {sorted.length === 0 && <li className="text-xs text-stone-600">Aucun module placé : aucun contrôle d’implantation.</li>}
      </ul>
    </section>
  );
}

/* ------------------------------- Parcours assisté (A13) ------------------------------- */

function Assistant({ content, traceable, preview, onPreview, onApplied, onRefused, onError }: {
  content: ProjectContent; traceable: boolean; preview: LayoutProposal | null; onPreview: (p: LayoutProposal | null) => void;
  onApplied: (c: ProjectContent, added: readonly string[]) => void; onRefused: (c: ProjectContent) => void; onError: (m: string) => void;
}) {
  const [needs, setNeeds] = useState<Needs>(DEFAULT_NEEDS);
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const generate = async () => {
    setBusy(true);
    try {
      setResult(await generateLayouts(content, GENERIC_CATALOG, { needs }));
      setConfirmed(null);
      onPreview(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel space-y-2" aria-labelledby="assist-h" data-testid="assistant">
      <h2 id="assist-h" className="text-sm font-semibold">Parcours assisté : propositions</h2>
      <p className="text-[11px] text-stone-700" data-testid="assistant-label">Règles déterministes, <strong>aucun modèle de langage</strong>. Chaque proposition cite les données utilisées ; rien n’est appliqué sans votre confirmation.</p>
      <fieldset className="grid grid-cols-2 gap-x-2 text-xs">
        <legend className="mb-1 text-[11px] font-medium">Besoins à couvrir</legend>
        {(Object.keys(NEEDS_FR) as (keyof Needs)[]).map((k) => (
          <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={needs[k]} onChange={(e) => setNeeds({ ...needs, [k]: e.target.checked })} />{NEEDS_FR[k]}</label>
        ))}
      </fieldset>
      <button type="button" className={`btn w-full justify-center${result && result.proposals.length > 0 ? '' : ' btn-primary'}`} disabled={busy || !traceable} onClick={() => void generate()} data-testid="assistant-generate">
        {busy ? 'Calcul…' : 'Proposer des implantations'}
      </button>
      {!traceable && <p className="text-[11px] text-amber-900">Relevé non fermé : aucune proposition (aucune position supposée).</p>}
      {result && (
        <div className="space-y-2" data-testid="proposals">
          {result.proposals.length === 0 && <p className="text-xs">Aucune proposition possible avec ce relevé et ces besoins.</p>}
          {result.proposals.map((p) => {
            const isPrev = preview?.signature === p.signature;
            return (
              <article key={p.signature} className={`rounded border p-2 text-xs ${isPrev ? 'border-blue-500 bg-blue-50' : 'border-stone-200'}`} data-testid={`proposal-${p.strategy}`}>
                <h3 className="font-semibold">{STRATEGY_FR[p.strategy] ?? p.strategy} — {p.title}</h3>
                <p className="text-stone-600">{p.modules.length} module(s) générique(s) · {p.signature.slice(0, 14)}…</p>
                <details>
                  <summary className="cursor-pointer">Raisons et contraintes ({p.reasons.length + p.constraints.length})</summary>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {[...p.reasons, ...p.constraints].map((s, i) => (
                      <li key={i}>{s.text}{s.citations.length > 0 && <span className="block font-mono text-[10px] text-stone-500">{s.citations.map((c) => `${c.path} = ${JSON.stringify(c.value)}`).join(' · ')}</span>}</li>
                    ))}
                  </ul>
                </details>
                <div className="mt-1 flex flex-wrap gap-1">
                  <button type="button" className="btn" aria-pressed={isPrev} onClick={() => onPreview(isPrev ? null : p)} data-testid="proposal-preview">{isPrev ? 'Masquer l’aperçu' : 'Aperçu sur le plan'}</button>
                  <button type="button" className="btn" onClick={() => { onRefused(refuseProposal(content, p.signature)); setResult({ ...result, proposals: result.proposals.filter((x) => x.signature !== p.signature) }); }} data-testid="proposal-refuse">Refuser</button>
                </div>
                <label className="mt-1 flex items-start gap-1">
                  <input type="checkbox" checked={confirmed === p.signature} onChange={(e) => setConfirmed(e.target.checked ? p.signature : null)} data-testid="proposal-confirm" />
                  <span>Je confirme ajouter ces {p.modules.length} modules à mon implantation (modifiables ensuite).</span>
                </label>
                <button type="button" className={`btn mt-1 w-full justify-center${confirmed === p.signature ? ' btn-primary' : ''}`} disabled={confirmed !== p.signature} data-testid="proposal-apply"
                  onClick={() => void applyProposal(content, p, GENERIC_CATALOG, { confirmed: confirmed === p.signature, at: nowIso() }).then((r) => {
                    if (r.ok) { onApplied(r.content, r.added); setResult(null); setConfirmed(null); }
                    else onError(r.error === 'invalid_proposal' ? `Proposition périmée ou invalide (le projet a changé) : relancez la génération. ${r.issues?.[0]?.message ?? ''}` : `Refusé : ${r.error}`);
                  })}>Appliquer</button>
              </article>
            );
          })}
          {result.skipped.length > 0 && (
            <ul className="space-y-0.5 text-[11px] text-stone-600" data-testid="proposals-skipped">
              {result.skipped.map((s, i) => <li key={i}>{STRATEGY_FR[s.strategy] ?? s.strategy} non proposée : {s.reason.text}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
