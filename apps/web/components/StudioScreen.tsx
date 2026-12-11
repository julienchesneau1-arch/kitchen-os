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
import { useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { canonicalJson } from '@kitchenos/domain';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { CatalogVariant } from '@kitchenos/catalog';
import type { Vec2 } from '@kitchenos/geometry';
import { add, scale, vec } from '@kitchenos/geometry';
import { buildScene, DIM_SIDES, exteriorDimensions, exteriorOptions, footprint, moduleClearances, openingSwingSymbols, placeOnWall, planSymbols, poseForClearance, sceneDigest, snapPose } from '@kitchenos/layout';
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
import type { Capture3D, SavedPose } from './Studio3D';
import { useProject } from '../lib/use-project';
import { MeasuredInput } from './MeasuredInput';
import { PhaseGuard, SyncBar } from './Shell';
import { IconButton, SaveErrorBanner, StepBar, StudioHeader } from './StudioChrome';
import { Box, Check, CircleHelp, Magnet, Minus, PanelRightClose, PanelRightOpen, Plus, Ruler, Scan, TriangleAlert, ChevronDown, ChevronUp } from 'lucide-react';
import { ExteriorDimsLayer, ModuleSymbolLayer } from './PlanAnnotations';
import { FrontCompositionPicker, HandleSystemPicker } from './FrontPicker';
import { PLAN } from '../lib/plan-colors';

const Studio3D = dynamic(() => import('./Studio3D').then((m) => m.Studio3D), { ssr: false, loading: () => <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p> });

const VIEW_KEY = 'kitchenos.studio.view3d';
const SNAP_KEY = 'kitchenos.studio.snap';
const PANEL_KEY = 'kitchenos.studio.panel';
/** Envoi d'une commande du Studio : type, charge utile (horodatage inclus), libellé affiché, options d'enveloppe. */
type Send = (kind: string, payload: unknown, label: string, opts?: Parameters<typeof envelope>[4] & { readonly done?: string }) => void;
const FAMILY_FR: Record<string, string> = { base: 'Meubles bas', wall: 'Meubles hauts', tall: 'Colonnes', island: 'Îlot', filler: 'Fileurs' };
const STATUS_STYLE: Record<RuleResult['status'], string> = {
  FAIL: 'bg-ko-danger-soft text-ko-danger', UNKNOWN: 'bg-ko-warning-soft text-ko-warning', PASS: 'bg-ko-sage-soft text-ko-ink', NOT_APPLICABLE: 'bg-ko-sand-soft text-ko-muted',
};
const STATUS_FR: Record<RuleResult['status'], string> = { FAIL: 'Conflit', UNKNOWN: 'À vérifier', PASS: 'OK', NOT_APPLICABLE: 'Sans objet' };
/** Badge de statut : pictogramme + texte (jamais la couleur seule, charte R11). */
function StatusBadge({ status }: { status: RuleResult['status'] }) {
  return (
    <span className={`badge mr-1 ${STATUS_STYLE[status]}`}>
      {status === 'FAIL' ? <TriangleAlert size={12} aria-hidden="true" /> : status === 'UNKNOWN' ? <CircleHelp size={12} aria-hidden="true" /> : status === 'PASS' ? <Check size={12} aria-hidden="true" /> : <Minus size={12} aria-hidden="true" />}
      {STATUS_FR[status]}
    </span>
  );
}
const ORDER: RuleResult['status'][] = ['FAIL', 'UNKNOWN', 'PASS', 'NOT_APPLICABLE'];
const NEEDS_FR: Record<keyof Needs, string> = { sink: 'Évier', dishwasher: 'Lave-vaisselle', hob: 'Plaque de cuisson', fridge: 'Réfrigérateur', oven: 'Four en colonne' };
const STRATEGY_FR: Record<string, string> = { linear: 'Linéaire', l_shape: 'En L', parallel: 'Parallèle' };
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
/** Préférence locale du calque « Cotes extérieures » (affichage seulement). */
const EXT_DIMS_KEY = 'kitchenos.studio.exterior-dims';
/** Corps des cotes extérieures : 1,1 × l'unité d'annotation (≈ 12 px à l'écran). */
const EXT_SCALE = 1.1;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 6;
const ZOOM_STEP = 1.25;
const SNAP_FR: Record<SnapCandidate['kind'], string> = { neighbour: 'contre le module voisin', wall: 'dos au mur', axis: 'aligné sur un axe', grid: 'grille' };

export function StudioScreen() {
  const project = useProject();
  if (project.ws && project.phase.kind === 'ready') return <Studio project={project} />;
  return (
    <main id="main" className="ko-studio flex min-h-0 flex-1 flex-col" data-testid="studio-loading">
      <StudioHeader projectName={null} save={null} history={null} />
      <div className="p-4"><PhaseGuard phase={project.phase}>{null}</PhaseGuard></div>
    </main>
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
  const [panelOpen, setPanelOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const capture = useRef<Capture3D | null>(null);
  /** Point de vue 3D conservé entre deux affichages de la vue (projet et sélection, eux, sont l’état du Studio). */
  const pose3d = useRef<SavedPose | null>(null);
  useEffect(() => {
    setShow3d(window.localStorage.getItem(VIEW_KEY) === '1');
    setSnapOn(window.localStorage.getItem(SNAP_KEY) !== '0');
    setPanelOpen(window.localStorage.getItem(PANEL_KEY) !== '0');
  }, []);
  /** Panneau contextuel replié / déplié : préférence d'affichage mémorisée dans ce navigateur (aucune donnée projet). */
  const setPanel = (open: boolean) => {
    window.localStorage.setItem(PANEL_KEY, open ? '1' : '0');
    setPanelOpen(open);
  };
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
  /** État vide : ouvre le panneau sur « Ajouter » et place le focus sur le choix du meuble. */
  const startAdding = () => {
    setSelected(null);
    setTab('add');
    setPanel(true);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="palette-variant"]')?.focus());
  };
  const head = project.ws ? headRevision(project.ws) : null;
  const conflicts = [...flagged.values()].filter((x) => x === 'FAIL').length;
  const draftJson = () => (project.ws ? JSON.stringify(project.ws.draft) : null);

  return (
    <main id="main" className="ko-studio flex min-h-0 flex-1 flex-col" data-testid="studio" data-revision={session.cmd.revision}>
      <StudioHeader projectName={c.name} save={project.local}
        history={{ canUndo: canUndo(session.history), canRedo: canRedo(session.history), undo, redo }} />
      <StepBar roomClosed={traceable} />
      <SaveErrorBanner save={project.local} draftJson={draftJson} />
      {!traceable && (
        <p role="alert" className="flex shrink-0 items-start gap-2 border-b border-ko-sand bg-ko-warning-soft px-4 py-2 text-sm text-ko-warning">
          <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Relevé non fermé ou incomplet : vous pouvez placer des modules, mais aucune proposition assistée n’est faite et les contrôles restent partiels.{' '}
            <Link href="/room/" className="font-semibold underline">Compléter le relevé</Link></span>
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section aria-label="Espace de travail" data-testid="studio-workspace"
          className={`relative grid min-h-[280px] flex-1 gap-3 p-2 sm:p-3 ${show3d ? 'lg:grid-cols-2' : ''}`}>
          <p role="status" aria-live="polite" data-testid="studio-message"
            className="pointer-events-none absolute left-1/2 top-[64px] z-10 sm:top-5 max-w-[min(90%,560px)] -translate-x-1/2 rounded-full border border-ko-sand bg-ko-surface px-4 py-1.5 text-center text-sm text-ko-ink empty:hidden">{msg}</p>
          <StudioPlan scene={scene} digest={digest} content={shown} frames={frames} flagged={flagged} selected={selected} preview={preview} snapOn={snapOn} onToggleSnap={toggleSnap}
            snap={drag?.snap ?? null} dims={dims} show3d={show3d} onToggle3d={toggle3d} onAddFirst={startAdding}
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
          {show3d && (
            <div className="flex min-h-0 flex-col overflow-auto">
              <Studio3D scene={scene} digest={digest} flagged={flagged} selected={selected} onSelect={setSelected} onShowPlan={toggle3d} captureRef={capture} poseRef={pose3d} />
            </div>
          )}
        </section>
        <aside aria-label="Panneau contextuel du studio" data-testid="studio-drawer" data-context={sel ? 'module' : tab} data-open={panelOpen ? 'true' : 'false'}
          className={`flex min-h-0 shrink-0 flex-col rounded-t-2xl border-t border-ko-sand bg-ko-surface lg:rounded-none lg:border-l lg:border-t-0 ${panelOpen ? 'max-h-[46dvh] lg:max-h-none lg:w-[340px]' : 'lg:w-16'}`}>
          <div className={`flex shrink-0 items-center gap-1 px-2 py-1 ${panelOpen ? 'border-b border-ko-sand' : 'lg:flex-col lg:py-2'}`}>
            {sel
              ? <p className={`flex min-w-0 flex-1 items-center gap-2 px-2 text-[15px] font-semibold text-ko-muted ${panelOpen ? '' : 'lg:hidden'}`}><span className="truncate">Propriétés du meuble</span><ConflictCount n={conflicts} wordVisible /></p>
              : <div className={`min-w-0 flex-1 ${panelOpen ? '' : 'lg:hidden'}`}><DrawerTabs tab={tab} conflicts={conflicts} onTab={(t) => { setTab(t); if (!panelOpen) setPanel(true); }} /></div>}
            <IconButton label={panelOpen ? 'Replier le panneau' : 'Déplier le panneau'} onClick={() => setPanel(!panelOpen)} testId="panel-toggle" className="shrink-0">
              <span className="hidden lg:inline">{panelOpen ? <PanelRightClose size={20} aria-hidden="true" /> : <PanelRightOpen size={20} aria-hidden="true" />}</span>
              <span className="lg:hidden">{panelOpen ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronUp size={20} aria-hidden="true" />}</span>
            </IconButton>
          </div>
          <div id="studio-panel-body" hidden={!panelOpen} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {sel && <Inspector m={sel} send={send} onDone={() => setSelected(null)} scene={scene} dims={dragOrSelf(drag?.id, sel.id) ? dims : []} onClearance={setClearance}
              results={evaluation.results.filter((r) => r.subject.kind === 'module' && r.subject.id === sel.id)} />}
            {/* Panneaux gardés montés (état des propositions conservé) mais un seul visible à la fois. */}
            <div hidden={sel !== null}>
              <div role="tabpanel" id="drawer-panel-add" aria-labelledby="drawer-tab-add" hidden={tab !== 'add'}>
                <Palette content={c} frames={frames} analysis={analysis} send={send} />
              </div>
              <div role="tabpanel" id="drawer-panel-proposals" aria-labelledby="drawer-tab-proposals" hidden={tab !== 'proposals'}>
                <Assistant content={c} traceable={traceable} preview={preview} onPreview={setPreview}
                  onApplied={(next, added) => { send('assistant.apply', { content: next }, 'Proposition', { actor: 'assistant', confirmedFields: ['proposal'], done: `Proposition appliquée : ${added.length} module(s) ajouté(s), modifiables ensuite.` }); setPreview(null); setSelected(added[0] ?? null); }}
                  onRefused={(next) => { send('assistant.refuse', { content: next }, 'Refus de la proposition', { actor: 'assistant', done: 'Proposition refusée : elle ne sera plus reproposée automatiquement.' }); setPreview(null); }}
                  onError={setMsg} />
              </div>
              <div role="tabpanel" id="drawer-panel-settings" aria-labelledby="drawer-tab-settings" hidden={tab !== 'settings'} className="space-y-3">
                <section className="panel space-y-2" aria-labelledby="overhang-h" data-testid="settings">
                  <h2 id="overhang-h" className="text-base font-semibold">Plan de travail</h2>
                  <MeasuredInput label="Débord du plan au-delà des façades" value={c.layout.worktopOverhangMm} unit="mm" integer min={0} max={500} testId="overhang"
                    {...(c.layout.worktopOverhangMm.kind === 'unknown' ? { hint: 'Inconnu : les passages entre meubles ne sont pas certifiés.' } : {})}
                    onCommit={(v) => send('layout.set_overhang', { value: v, at: nowIso() }, 'Débord du plan')} />
                </section>
                <section className="panel space-y-2" aria-label="Poignées">
                  <HandleSystemPicker value={c.layout.frontSystem?.handle ?? null} onPick={(h) => send('layout.set_front_system', { handle: h }, 'Poignées')} />
                </section>
                <section className="panel space-y-2" aria-labelledby="w0-h">
                  <h2 id="w0-h" className="text-base font-semibold">Dossier du projet</h2>
                  <p className="text-sm text-ko-muted" data-testid="studio-history">{session.history.past.length} geste(s) annulable(s) · révision locale enregistrée : {head ? head.revision : 'aucune'}</p>
                  <button type="button" className="btn w-full" onClick={() => void exportW0()} disabled={busy} data-testid="export-w0">
                    {busy ? 'Export…' : 'Enregistrer et exporter le dossier W0'}
                  </button>
                </section>
                <SyncBar sync={project.sync} secondary />
              </div>
              <div role="tabpanel" id="drawer-panel-checks" aria-labelledby="drawer-tab-checks" hidden={tab !== 'checks'}>
                <RulesPanel results={evaluation.results} onSelect={setSelected} />
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

/** Les cotes affichées dans l'inspecteur sont celles du module inspecté (pas d'un autre module en cours de glisser). */
const dragOrSelf = (dragId: string | undefined, selId: string) => dragId === undefined || dragId === selId;

type DrawerTab = 'add' | 'proposals' | 'settings' | 'checks';
const TABS: readonly { id: DrawerTab; label: string }[] = [
  { id: 'add', label: 'Ajouter' }, { id: 'proposals', label: 'Proposer' }, { id: 'settings', label: 'Projet' }, { id: 'checks', label: 'Contrôles' },
];

/** Nombre de conflits : icône + nombre + mot (jamais la couleur seule). `wordVisible` : mot affiché, sinon lu seulement. */
function ConflictCount({ n, wordVisible = false }: { n: number; wordVisible?: boolean }) {
  if (n <= 0) return null;
  const word = ` conflit${n > 1 ? 's' : ''}`;
  return (
    <span className="badge bg-ko-danger-soft text-ko-danger" data-testid="checks-count">
      <TriangleAlert size={12} aria-hidden="true" />{n}<span className={wordVisible ? '' : 'sr-only'}>{word}</span>
    </span>
  );
}

/** Onglets du tiroir (motif ARIA tabs : flèches gauche/droite, Début/Fin ; un seul onglet dans l'ordre de tabulation). */
function DrawerTabs({ tab, onTab, conflicts }: { tab: DrawerTab; onTab: (t: DrawerTab) => void; conflicts: number }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const t = TABS[(i + TABS.length) % TABS.length]!;
    onTab(t.id);
    refs.current[TABS.indexOf(t)]?.focus();
  };
  return (
    <div role="tablist" aria-label="Outils du studio" className="flex gap-0.5 overflow-x-auto">
      {TABS.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`drawer-tab-${t.id}`} aria-controls={`drawer-panel-${t.id}`}
          aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} data-testid={`drawer-tab-${t.id}`}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 border-b-2 px-1.5 text-[15px] transition-colors duration-fast ${tab === t.id ? 'border-ko-ink font-semibold text-ko-ink' : 'border-transparent text-ko-muted hover:text-ko-ink'}`}
          onClick={() => onTab(t.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') go(i + 1);
            else if (e.key === 'ArrowLeft') go(i - 1);
            else if (e.key === 'Home') go(0);
            else if (e.key === 'End') go(TABS.length - 1);
            else return;
            e.preventDefault();
          }}>
          {t.label}
          {t.id === 'checks' && <ConflictCount n={conflicts} />}
        </button>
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
  show3d: boolean; onToggle3d: () => void; onAddFirst: () => void;
  onSelect: (id: string | null) => void; onDrag: (id: string, pose: Pose | null, snap: SnapCandidate | null) => void; onDrop: (id: string, pose: Pose) => void;
  onKey: (e: React.KeyboardEvent) => boolean;
}) {
  const { scene, content, frames, flagged, selected, preview } = props;
  // Débattement des ouvertures : même source que la règle R-LAY-005 (P3a2), sens connu seulement.
  const swings = useMemo(() => openingSwingSymbols(scene), [scene]);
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
  // Cadrage : la pièce entière tient dans la zone en laissant des marges écran aux commandes flottantes (coins haut et bas),
  // quelle que soit la taille de la zone (mesurée) ; zoom et décalage sont de l'affichage seulement (aucune commande).
  const frameRef = useRef<HTMLDivElement | null>(null);
  // < 640 px : commandes dans une barre sous le plan (jamais au-dessus des cotes) → marges de cadrage réduites.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const [box, setBox] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setBox({ w: Math.max(1, e.contentRect.width), h: Math.max(1, e.contentRect.height) }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [view, setView] = useState({ zoom: 1, dx: 0, dy: 0 });
  // Calque « Cotes extérieures » : préférence d'affichage locale (aucun effet sur le projet ni son empreinte).
  const [extOn, setExtOn] = useState(false);
  useEffect(() => { setExtOn(window.localStorage.getItem(EXT_DIMS_KEY) === '1'); }, []);
  const toggleExt = () => setExtOn((v) => {
    try { window.localStorage.setItem(EXT_DIMS_KEY, v ? '0' : '1'); } catch { /* stockage plein : préférence non retenue, affichage inchangé */ }
    return !v;
  });
  const rw = Math.max(maxX - minX, 500);
  const rh = Math.max(maxY - minY, 500);
  const mx = wide ? Math.min(28, box.w * 0.08) : 8;
  const my = wide ? Math.min(64, box.h * 0.2) : 8;
  const sRoom = Math.max(1e-6, Math.min((box.w - 2 * mx) / rw, (box.h - 2 * my) / rh));
  // Cadrage avec le calque : marges écran mesurées au cadrage de la pièce (tailles d'annotation constantes en pixels).
  const extFit = useMemo(() => (extOn ? exteriorDimensions(scene, exteriorOptions((14 * EXT_SCALE) / sRoom)) : null), [extOn, scene, sRoom]);
  const mL = extFit?.bounds ? Math.max(0, (minX - extFit.bounds.minX) * sRoom) : 0;
  const mR = extFit?.bounds ? Math.max(0, (extFit.bounds.maxX - maxX) * sRoom) : 0;
  const mB = extFit?.bounds ? Math.max(0, (minY - extFit.bounds.minY) * sRoom) : 0;
  const mT = extFit?.bounds ? Math.max(0, (extFit.bounds.maxY - maxY) * sRoom) : 0;
  /** Pixels écran par mm au cadrage ajusté, puis au zoom courant. */
  // Plancher : la pièce garde au moins 55 % de sa taille de cadrage (petits écrans) ; au-delà, les chaînes sortent du
  // cadre et restent atteignables par panoramique ou dézoom (jamais masquées par le calcul).
  const sFit = Math.max(1e-6, sRoom * 0.55, Math.min((box.w - 2 * mx - mL - mR) / rw, (box.h - 2 * my - mB - mT) / rh));
  const sNow = sFit * view.zoom;
  /** Centre de cadrage (repère SVG) : pièce et, si affiché, calque des cotes extérieures. */
  const baseCx = (minX - mL / sFit + maxX + mR / sFit) / 2;
  const baseCy = -(minY - mB / sFit + maxY + mT / sFit) / 2;
  const cx = baseCx + view.dx;
  const cy = baseCy + view.dy;
  const vw = box.w / sNow;
  const vh = box.h / sNow;
  /** Annotations (traits, textes, cotes) à taille constante à l'écran (≈ 14 px), quel que soit le zoom. */
  const unit = 14 / sNow;
  const viewBox = `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`;
  /** Zoom autour d'un point du plan (coordonnées SVG) ; sans point : autour du centre affiché. */
  const zoomBy = (k: number, at?: { x: number; y: number }) => setView((v) => {
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.zoom * k));
    if (!at || zoom === v.zoom) return { ...v, zoom };
    const ocx = baseCx + v.dx;
    const ocy = baseCy + v.dy;
    const r = v.zoom / zoom;
    return { zoom, dx: at.x + (ocx - at.x) * r - baseCx, dy: at.y + (ocy - at.y) * r - baseCy };
  });
  const fit = () => setView({ zoom: 1, dx: 0, dy: 0 });
  const viewRef = useRef({ zoomBy });
  viewRef.current.zoomBy = zoomBy;
  // Molette = zoom autour du pointeur (écouteur non passif : la page ne défile pas sous le plan).
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctm = el.getScreenCTM();
      const p = ctm ? new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()) : null;
      viewRef.current.zoomBy(e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, p ? { x: p.x, y: p.y } : undefined);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  /** Panoramique : glisser sur le fond (hors module) ; un simple clic sur le fond désélectionne. */
  const panRef = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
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
  const ext = useMemo(() => (extOn ? exteriorDimensions(scene, exteriorOptions(unit * EXT_SCALE)) : null), [extOn, scene, unit]);
  const pill = 'flex items-center gap-1 rounded-full border border-ko-sand bg-ko-surface px-1 text-sm text-ko-ink';
  // Écran étroit (< lg) : plan et 3D ne tiennent pas ensemble ; la 3D prend toute la zone et propose « Plan 2D » pour revenir.
  return (
    <figure className={`relative m-0 flex min-h-[240px] flex-col overflow-hidden rounded-ko border border-ko-sand ${props.show3d ? 'max-lg:hidden' : ''}`} style={{ background: PLAN.background }} data-testid="plan-region">
      <figcaption className="sr-only">Plan d’implantation (vue de dessus)</figcaption>
      <div ref={frameRef} className="relative min-h-0 flex-1" data-testid="plan-area">
      <svg ref={svg} data-testid="studio-plan" data-scene-digest={props.digest} data-snap={props.snap ? `${props.snap.kind}:${props.snap.ref}` : ''} data-zoom={view.zoom} role="group" tabIndex={0}
        aria-label={`Plan d’implantation : ${scene.modules.length} module(s)${flagged.size ? `, ${[...flagged.values()].filter((x) => x === 'FAIL').length} en conflit` : ''}`}
        viewBox={viewBox} className="absolute inset-0 h-full w-full touch-none"
        onKeyDown={(e) => {
          if (!e.ctrlKey && !e.metaKey && (e.key === '+' || e.key === '=')) { zoomBy(ZOOM_STEP); e.preventDefault(); return; }
          if (!e.ctrlKey && !e.metaKey && e.key === '-') { zoomBy(1 / ZOOM_STEP); e.preventDefault(); return; }
          if (!e.ctrlKey && !e.metaKey && e.key === '0') { fit(); e.preventDefault(); return; }
          if (props.onKey(e)) e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          panRef.current = { x: e.clientX, y: e.clientY, dx: view.dx, dy: view.dy, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const pr = panRef.current;
          if (!pr) return;
          const ex = e.clientX - pr.x;
          const ey = e.clientY - pr.y;
          if (!pr.moved && Math.hypot(ex, ey) < 4) return;
          pr.moved = true;
          const k = mmPerPx();
          setView((v) => ({ ...v, dx: pr.dx - ex * k, dy: pr.dy - ey * k }));
        }}
        onPointerUp={() => {
          const pr = panRef.current;
          panRef.current = null;
          if (pr && !pr.moved) props.onSelect(null);
        }}>
        {area && <polygon points={poly(area)} fill={PLAN.floor} />}
        {scene.walls.map((w) => <line key={w.id} x1={w.a.x} y1={-w.a.y} x2={w.b.x} y2={-w.b.y} stroke={PLAN.wall} strokeWidth={unit * 0.24} strokeLinecap="round" />)}
        {scene.openings.map((o) => (
          <g key={o.id}><line x1={o.a.x} y1={-o.a.y} x2={o.b.x} y2={-o.b.y} stroke={PLAN.background} strokeWidth={unit * 0.8} /><line x1={o.a.x} y1={-o.a.y} x2={o.b.x} y2={-o.b.y} stroke={PLAN.opening} strokeWidth={unit * 0.28} /></g>
        ))}
        {swings.map((sw) => (
          <g key={`swing-${sw.openingId}`} data-testid={`swing-${sw.openingId}`} data-side={sw.side} fill="none" stroke={PLAN.opening} strokeWidth={unit * 0.07}
            strokeDasharray={sw.dashed ? `${unit / 4} ${unit / 6}` : undefined} pointerEvents="none">
            <title>{sw.title}</title>
            <polyline points={poly(sw.arc)} />
            <line x1={sw.leaf[0].x} y1={-sw.leaf[0].y} x2={sw.leaf[1].x} y2={-sw.leaf[1].y} strokeWidth={unit * 0.1} />
          </g>
        ))}
        {scene.obstacles.map((o) => <polygon key={o.id} points={poly(o.footprint)} fill={PLAN.obstacleFill} stroke={PLAN.obstacleStroke} strokeWidth={unit * 0.08}><title>{o.label} (élément fixe)</title></polygon>)}
        {ghosts.map((g) => <polygon key={g.key} points={poly(g.q)} fill={PLAN.ghostFill} fillOpacity={g.wall ? 0.5 : 0.8} stroke={PLAN.ghostStroke} strokeDasharray={`${unit / 3} ${unit / 5}`} strokeWidth={unit * 0.08} data-testid="ghost-module" />)}
        {scene.modules.map((sm) => {
          const m = content.layout.modules.find((x) => x.id === sm.id)!;
          const flag = flagged.get(sm.id);
          const isSel = sm.id === selected;
          const ctr = centreOf(m);
          const fill = flag === 'FAIL' ? PLAN.conflictFill : sm.family === 'wall' ? PLAN.moduleWall : sm.family === 'tall' ? PLAN.moduleTall : PLAN.moduleBase;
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
              <polygon points={poly(sm.footprint)} fill={fill} fillOpacity={sm.family === 'wall' ? 0.75 : 1}
                stroke={isSel ? PLAN.selected : flag === 'FAIL' ? PLAN.conflictStroke : PLAN.moduleStroke} strokeWidth={unit * (isSel ? 0.18 : flag === 'FAIL' ? 0.12 : 0.07)}
                strokeDasharray={sm.family === 'wall' ? `${unit / 4} ${unit / 6}` : undefined} />
              <ModuleSymbolLayer sym={planSymbols(sm)} unit={unit} />
              <line x1={sm.front.a.x} y1={-sm.front.a.y} x2={sm.front.b.x} y2={-sm.front.b.y} stroke={PLAN.front} strokeWidth={unit * 0.12} />
              <text x={ctr.x} y={-ctr.y + (flag ? unit * 0.9 : 0)} fontSize={unit * 0.7} textAnchor="middle" dominantBaseline="middle" fill={PLAN.label} pointerEvents="none"
                stroke={PLAN.floor} strokeWidth={unit * 0.2} paintOrder="stroke">{sm.id}</text>
              {flag && <StatusMark kind={flag} x={ctr.x} y={-ctr.y - unit * 0.5} u={unit} id={sm.id} />}
            </g>
          );
        })}
        {ext && <ExteriorDimsLayer ext={ext} fontMm={exteriorOptions(unit * EXT_SCALE).fontMm} />}
        <g data-testid="dims" pointerEvents="none">
          {props.dims.map((d) => {
            const n = vec(-d.dir.y * unit * 0.35, d.dir.x * unit * 0.35);
            const mid = scale(add(d.from, d.to), 0.5);
            const tick = (p: Vec2) => <line x1={p.x - n.x} y1={-(p.y - n.y)} x2={p.x + n.x} y2={-(p.y + n.y)} stroke={PLAN.dimension} strokeWidth={unit * 0.06} />;
            return (
              <g key={d.side} data-testid={`dim-${d.side}`} data-value={d.distanceMm} data-target={`${d.target.kind}:${d.target.id}`}>
                <title>{`${clearanceLabel(scene, d)} : ${fmtDim(d.distanceMm)} mm`}</title>
                {d.distanceMm > 0 && <line x1={d.from.x} y1={-d.from.y} x2={d.to.x} y2={-d.to.y} stroke={PLAN.dimension} strokeWidth={unit * 0.06} strokeDasharray={`${unit / 4} ${unit / 8}`} />}
                {d.distanceMm > 0 && tick(d.from)}
                {tick(d.to)}
                <text x={mid.x + n.x * 2.2} y={-(mid.y + n.y * 2.2)} fontSize={unit * 0.95} textAnchor="middle" dominantBaseline="middle" fill={PLAN.dimension}
                  stroke={PLAN.background} strokeWidth={unit * 0.18} paintOrder="stroke" fontWeight={600} className="ko-dimension">{fmtDim(d.distanceMm)}</text>
              </g>
            );
          })}
        </g>
      </svg>

      {scene.modules.length === 0 && !preview && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-xs rounded-ko border border-ko-sand bg-ko-surface p-4 text-center" data-testid="studio-empty">
            <p className="font-display text-[26px] leading-tight">Votre pièce est prête.</p>
            <p className="mt-1 text-sm text-ko-muted">Choisissez un meuble et un mur : il se place dos au mur, puis vous ajustez ses cotes au millimètre.</p>
            <button type="button" className="btn ko-target mt-3" onClick={props.onAddFirst} data-testid="studio-add-first">Ajouter un meuble</button>
          </div>
        </div>
      )}
      </div>

      {/* < 640 px : barre statique sous le plan ; ≥ 640 px : `contents`, chaque groupe flotte dans son coin (z-10). */}
      <div className="flex flex-wrap items-center gap-1 border-t border-ko-sand bg-ko-surface p-1 sm:contents" data-testid="plan-toolbar">
      <div className="flex items-center gap-1 sm:absolute sm:left-3 sm:top-3 sm:z-10 sm:flex-wrap sm:gap-2">
        <label className={`${pill} min-h-[44px] min-w-[44px] cursor-pointer px-1.5 sm:px-3`}>
          <input type="checkbox" checked={props.snapOn} onChange={props.onToggleSnap} data-testid="snap-toggle" aria-label="Aimantation" />
          <Magnet size={16} aria-hidden="true" /><span className="max-sm:sr-only">Aimantation</span>
        </label>
        <label className={`${pill} min-h-[44px] min-w-[44px] cursor-pointer px-1.5 sm:px-3`}>
          <input type="checkbox" checked={extOn} onChange={toggleExt} data-testid="ext-dims-toggle" aria-label="Cotes extérieures" />
          <Ruler size={16} aria-hidden="true" /><span className="max-sm:sr-only">Cotes extérieures</span>
        </label>
        {/* Mobile : retour d'aimantation en surimpression haute pendant le glissé seulement (transitoire) ; état désactivé lu par
            le lecteur d'écran et visible sur la case décochée, sans masquer de cote. */}
        <span className={`rounded-full bg-ko-surface/90 px-3 py-1 text-sm text-ko-muted empty:hidden max-sm:pointer-events-none max-sm:absolute max-sm:left-2 max-sm:top-2 ${props.snap ? '' : 'max-sm:sr-only'}`} data-testid="snap-target" aria-live="polite">
          {props.snap ? `Aimanté : ${SNAP_FR[props.snap.kind]}` : props.snapOn ? '' : 'Aimantation désactivée : position libre'}
        </span>
      </div>

      <details className="group relative order-last sm:absolute sm:right-3 sm:top-3 sm:z-10" data-testid="plan-help">
        <summary className={`${pill} ko-target cursor-pointer list-none justify-center px-2 sm:px-3 [&::-webkit-details-marker]:hidden`}>
          <CircleHelp size={18} aria-hidden="true" /><span className="hidden sm:inline">Aide</span><span className="sr-only sm:hidden">Aide du plan</span>
        </summary>
        <div className="absolute bottom-full right-0 z-20 mb-2 w-[min(86vw,360px)] space-y-2 sm:bottom-auto sm:top-full sm:mb-0 sm:mt-2 rounded-ko border border-ko-sand bg-ko-surface p-3 text-sm text-ko-ink">
          <p><strong>Clavier</strong> : Tab = module suivant · flèches = 10 mm (Maj : 100 mm) · r / R = rotation ±90° · Suppr = retirer · Échap = désélectionner · Ctrl+Z / Ctrl+Maj+Z = annuler / rétablir · + / − / 0 = zoom, recentrer.</p>
          <p><strong>Lecture</strong> : cotes argile = distance libre (mm) du module sélectionné ou déplacé jusqu’au mur, au voisin ou à l’élément fixe le plus proche, arrondie vers le bas au dixième ; aucune cote sans cible (jamais 0 par défaut). Trait épais = façade. Pointillés = meuble haut. Triangle « ! » et contour rouge = conflit certain (chevauchement, hors pièce, élément fixe, baie) ; « ? » = à vérifier. Bleu pointillé = aperçu d’une proposition (non appliquée).</p>
          <p><strong>Cotes extérieures</strong> (à activer) : chaînes hors de la pièce, du mur vers l’extérieur — meubles bas, meubles hauts s’ils diffèrent, ouvertures, longueur du mur. Leur somme égale la longueur du mur ; « ≈ » = valeur non entière (exacte en infobulle). Symboles génériques : évier, plaque, hotte, LV (lave-vaisselle), F (four), R (réfrigérateur), tiroirs, angle, fileur — jamais une marque.</p>
          <p><strong>Gestes</strong> : glisser un module l’aimante (seuil 12 px à l’écran, quel que soit le zoom) au voisin, au mur ou à l’axe d’un autre module (îlot : axe seulement) ; la saisie au clavier ou dans le panneau n’est jamais aimantée. Glisser le fond déplace la vue ; la molette zoome.</p>
        </div>
      </details>

      <div className="sm:absolute sm:bottom-3 sm:left-3 sm:z-10">
        <button type="button" aria-pressed={props.show3d} onClick={props.onToggle3d} data-testid="toggle-3d"
          className={`${pill} ko-target px-1.5 font-semibold sm:px-3 ${props.show3d ? 'border-ko-ink bg-ko-ink text-ko-surface' : ''}`}>
          <Box size={18} aria-hidden="true" /><span className="max-sm:sr-only">Vue </span>3D
        </button>
      </div>

      <div role="group" aria-label="Zoom du plan" className={`${pill} ml-auto max-sm:px-0.5 sm:absolute sm:bottom-3 sm:right-3 sm:z-10`}>
        <IconButton label="Dézoomer" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={view.zoom <= ZOOM_MIN} testId="zoom-out"><Minus size={18} aria-hidden="true" /></IconButton>
        <output className="min-w-[3.5rem] text-center tabular-nums max-sm:sr-only" data-testid="zoom-level" aria-live="polite">{Math.round(view.zoom * 100)} %</output>
        <IconButton label="Zoomer" onClick={() => zoomBy(ZOOM_STEP)} disabled={view.zoom >= ZOOM_MAX} testId="zoom-in"><Plus size={18} aria-hidden="true" /></IconButton>
        <IconButton label="Recentrer le plan" onClick={fit} testId="zoom-fit"><Scan size={18} aria-hidden="true" /></IconButton>
      </div>
      </div>
    </figure>
  );
}

/** Marque de statut sur le plan : forme + signe (« ! » conflit, « ? » à vérifier), jamais la couleur seule. */
function StatusMark({ kind, x, y, u, id }: { kind: 'FAIL' | 'UNKNOWN'; x: number; y: number; u: number; id: string }) {
  const r = u * 0.75;
  return kind === 'FAIL' ? (
    <g data-testid={`conflict-mark-${id}`} pointerEvents="none">
      <title>Conflit</title>
      <polygon points={`${x},${y - r} ${x + r * 0.95},${y + r * 0.7} ${x - r * 0.95},${y + r * 0.7}`} fill={PLAN.conflictStroke} />
      <text x={x} y={y + r * 0.15} fontSize={r * 1.1} textAnchor="middle" dominantBaseline="middle" fill={PLAN.floor} fontWeight={600}>!</text>
    </g>
  ) : (
    <g data-testid={`review-mark-${id}`} pointerEvents="none">
      <title>À vérifier</title>
      <circle cx={x} cy={y} r={r * 0.8} fill={PLAN.floor} stroke={PLAN.obstacleStroke} strokeWidth={u * 0.1} />
      <text x={x} y={y + r * 0.05} fontSize={r * 1.05} textAnchor="middle" dominantBaseline="middle" fill={PLAN.obstacleStroke} fontWeight={600}>?</text>
    </g>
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
      <h2 id={`${id}-h`} className="font-display text-[26px] leading-tight">Ajouter un meuble</h2>
      <p className="text-sm text-ko-muted">Catalogue {GENERIC_CATALOG.catalogId} v{GENERIC_CATALOG.version} — modules GÉNÉRIQUES (aucune marque, aucun prix) ; dimensions à valider.</p>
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
      <label htmlFor={id} className="block text-sm font-medium text-ko-muted">{label}</label>
      <input id={id} className="field" inputMode="decimal" value={raw} data-testid={testId} aria-invalid={err !== null} step={step}
        onChange={(e) => setRaw(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
      {err && <p role="alert" className="text-sm text-ko-danger">{err}</p>}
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
      <svg viewBox="-10 -10 20 20" className="h-4 w-4 text-ko-clay-text" aria-hidden="true">
        <g transform={`rotate(${arrowDeg(c.dir)})`}><path d="M-7 0 H6 M2 -4 L6 0 L2 4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></g>
      </svg>
      <label htmlFor={id} className="text-sm leading-tight text-ko-ink">
        <span className="font-medium">{SIDE_ROLE[c.side]}</span> → {target}
        <span className="sr-only"> ({label})</span>
      </label>
      <input id={id} className="field text-right" inputMode="decimal" value={raw} data-testid={`cote-${c.side}`} data-value={c.distanceMm} aria-invalid={err !== null}
        onChange={(e) => setRaw(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
      {err && <p role="alert" className="col-span-3 text-sm text-ko-danger">{err}</p>}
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
      <div className="flex items-start justify-between gap-2">
        <h2 id="insp-h" className="min-w-0"><span className="block font-display text-[26px] leading-tight">{m.label}</span><span className="font-mono text-xs text-ko-muted">{m.id}</span></h2>
        <button type="button" className="btn btn-primary" onClick={onDone} data-testid="studio-done" title="Échap">Terminer</button>
      </div>
      <fieldset className="space-y-1 rounded border border-ko-clay bg-ko-sand-soft/50 p-2" data-testid="insp-cotes">
        <legend className="px-1 text-sm font-semibold text-ko-clay-text">Cotes (distance libre, mm) — saisir une valeur déplace le module</legend>
        {DIM_SIDES.flatMap((side) => {
          const d = dims.find((x) => x.side === side);
          return d ? [<CoteField key={side} c={d} label={clearanceLabel(scene, d)} target={targetLabel(scene, d.target)} onCommit={(v) => onClearance(m.id, side, v)} />] : [];
        })}
        {missing.length > 0 && (
          <p className="text-sm text-ko-muted" data-testid="insp-cotes-missing">
            {missing.map((s) => SIDE_ROLE[s].toLowerCase()).join(', ')} : aucune cible (relevé ouvert ou rien de ce côté) — aucune cote, jamais 0 par défaut.
          </p>
        )}
      </fieldset>
      <p className="text-sm text-ko-muted">Origine : {m.provenance.sourceType === 'assistant_proposal' ? 'proposition assistée confirmée' : 'catalogue générique'} · {m.catalogRef ? `variante ${m.catalogRef.variantId}` : 'sans référence'}</p>
      <label className="block text-sm font-medium" htmlFor="insp-variant">Variante</label>
      <select id="insp-variant" className="field" value={m.catalogRef?.variantId ?? ''} data-testid="insp-variant"
        onChange={(e) => send('module.change_variant', { id: m.id, variantId: e.target.value, at: nowIso() }, 'Changement de variante')}>
        {!m.catalogRef && <option value="">(sans référence)</option>}
        {same.map((v) => <option key={v.variantId} value={v.variantId}>{v.label}</option>)}
      </select>
      <FrontCompositionPicker m={m} onPick={(id) => send('module.set_front_composition', { id: m.id, compositionId: id, at: nowIso() }, 'Façade')} />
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
      <details className="text-sm">
        <summary className="min-h-[44px] cursor-pointer py-2.5 leading-6">Dimensions (modifier = « à valider »)</summary>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <NumField label="Largeur (mm)" value={m.widthMm} testId="insp-w" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { widthMm: v } }, 'Dimensions')} />
          <NumField label="Profondeur (mm)" value={m.depthMm} testId="insp-d" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { depthMm: v } }, 'Dimensions')} />
          <NumField label="Hauteur (mm)" value={m.heightMm} testId="insp-h" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { heightMm: v } }, 'Dimensions')} />
          <NumField label="Hauteur de pose (mm)" value={m.elevationMm} testId="insp-e" onCommit={(v) => send('module.set_dims', { id: m.id, dims: { elevationMm: v } }, 'Dimensions')} />
        </div>
      </details>
      {results.length > 0 && (
        <ul className="space-y-1 text-sm" aria-label="Contrôles de ce module">
          {[...results].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)).map((r, i) => (
            <li key={`${r.ruleId}-${i}`}><StatusBadge status={r.status} />{r.message}</li>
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
      <h2 id="lay-rules-h" className="text-base font-semibold">Contrôles de l’implantation</h2>
      <p className="mt-1 text-xs text-ko-muted" data-testid="layout-counts">
        {s.counts.FAIL} conflit(s) · {s.counts.UNKNOWN} à vérifier · {s.counts.PASS} OK · {s.counts.NOT_APPLICABLE} sans objet — aucun verdict global ; rien n’est corrigé automatiquement.
        Relevé : {sr.counts.FAIL} conflit(s), {sr.counts.UNKNOWN} à vérifier (<Link href="/room/" className="underline">voir le relevé</Link>).
      </p>
      <ul className="mt-2 space-y-1.5">
        {sorted.map((r, i) => (
          <li key={`${r.ruleId}-${r.subject.id}-${i}`} className="text-xs" data-testid={`lay-${r.ruleId}-${r.subject.id}`} data-status={r.status}>
            <StatusBadge status={r.status} />
            <span className="font-mono text-xs text-ko-muted">{r.ruleId}</span>{' '}
            {r.subject.kind === 'module' ? <button type="button" className="text-left underline" onClick={() => onSelect(r.subject.id)}>{r.message}</button> : r.message}
            {r.alternatives.length > 0 && r.status !== 'PASS' && <span className="block pl-14 text-ko-muted">→ {r.alternatives.join(' · ')}</span>}
          </li>
        ))}
        {sorted.length === 0 && <li className="text-xs text-ko-muted">Aucun module placé : aucun contrôle d’implantation.</li>}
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
      <p className="text-sm text-ko-muted" data-testid="assistant-label">Règles déterministes, <strong>aucun modèle de langage</strong>. Chaque proposition cite les données utilisées ; rien n’est appliqué sans votre confirmation.</p>
      <fieldset className="grid grid-cols-2 gap-x-2 text-xs">
        <legend className="mb-1 text-sm font-medium">Besoins à couvrir</legend>
        {(Object.keys(NEEDS_FR) as (keyof Needs)[]).map((k) => (
          <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={needs[k]} onChange={(e) => setNeeds({ ...needs, [k]: e.target.checked })} />{NEEDS_FR[k]}</label>
        ))}
      </fieldset>
      <button type="button" className={`btn w-full justify-center${result && result.proposals.length > 0 ? '' : ' btn-primary'}`} disabled={busy || !traceable} onClick={() => void generate()} data-testid="assistant-generate">
        {busy ? 'Calcul…' : 'Proposer des implantations'}
      </button>
      {!traceable && <p className="text-sm text-ko-warning">Relevé non fermé : aucune proposition (aucune position supposée).</p>}
      {result && (
        <div className="space-y-2" data-testid="proposals">
          {result.proposals.length === 0 && <p className="text-xs">Aucune proposition possible avec ce relevé et ces besoins.</p>}
          {result.proposals.map((p) => {
            const isPrev = preview?.signature === p.signature;
            return (
              <article key={p.signature} className={`rounded border p-2 text-xs ${isPrev ? 'border-ko-focus bg-ko-focus-soft' : 'border-ko-sand'}`} data-testid={`proposal-${p.strategy}`}>
                <h3 className="font-semibold">{STRATEGY_FR[p.strategy] ?? p.strategy} — {p.title}</h3>
                <p className="text-ko-muted">{p.modules.length} module(s) générique(s) · {p.signature.slice(0, 14)}…</p>
                <details>
                  <summary className="min-h-[44px] cursor-pointer py-2.5 leading-6">Raisons et contraintes ({p.reasons.length + p.constraints.length})</summary>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {[...p.reasons, ...p.constraints].map((s, i) => (
                      <li key={i}>{s.text}{s.citations.length > 0 && <span className="block font-mono text-xs text-ko-muted">{s.citations.map((c) => `${c.path} = ${JSON.stringify(c.value)}`).join(' · ')}</span>}</li>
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
            <ul className="space-y-0.5 text-sm text-ko-muted" data-testid="proposals-skipped">
              {result.skipped.map((s, i) => <li key={i}>{STRATEGY_FR[s.strategy] ?? s.strategy} non proposée : {s.reason.text}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
