'use client';
/**
 * S05 Studio d'implantation (PRD S05, A08, A13, T09, M02-10, UX-02).
 * - Une seule source géométrique : la scène (buildScene) alimente le plan 2D, la vue 3D et le dossier.
 * - Palette du catalogue GÉNÉRIQUE (aucune référence fabricant, aucun prix), glisser + alternative clavier complète.
 * - Conflits signalés en rouge sur le plan ET dans la liste : jamais corrigés en silence, jamais de verdict global.
 * - Deux parcours (A13) : libre (palette) ou assisté (propositions de règles déterministes, appliquées après confirmation).
 */
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { CatalogVariant } from '@kitchenos/catalog';
import type { Vec2 } from '@kitchenos/geometry';
import { add, scale, vec } from '@kitchenos/geometry';
import { buildScene, footprint, placeOnWall, sceneDigest } from '@kitchenos/layout';
import type { Scene } from '@kitchenos/layout';
import { analyzeRoom, evaluateProject, summarize } from '@kitchenos/rules';
import type { RuleResult } from '@kitchenos/rules';
import { applyProposal, DEFAULT_NEEDS, generateLayouts, refuseProposal } from '@kitchenos/assist';
import type { GenerationResult, LayoutProposal, Needs } from '@kitchenos/assist';
import type { Edit } from '../lib/studio-state';
import { addFree, addOnWall, centreOf, changeVariant, dropPose, flaggedModules, nudge, removeModule, rotate, setDims, setOverhang, setPose } from '../lib/studio-state';
import { nowIso } from '../lib/ids';
import { useProject } from '../lib/use-project';
import { MeasuredInput } from './MeasuredInput';
import { Page, PhaseGuard, SyncBar } from './Shell';

const Studio3D = dynamic(() => import('./Studio3D').then((m) => m.Studio3D), { ssr: false, loading: () => <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p> });

const VIEW_KEY = 'kitchenos.studio.view3d';
const FAMILY_FR: Record<string, string> = { base: 'Meubles bas', wall: 'Meubles hauts', tall: 'Colonnes', island: 'Îlot', filler: 'Fileurs' };
const STATUS_STYLE: Record<RuleResult['status'], string> = {
  FAIL: 'bg-red-100 text-red-800', UNKNOWN: 'bg-amber-100 text-amber-900', PASS: 'bg-emerald-100 text-emerald-800', NOT_APPLICABLE: 'bg-stone-100 text-stone-700',
};
const STATUS_FR: Record<RuleResult['status'], string> = { FAIL: 'FAIL', UNKNOWN: 'INCONNU', PASS: 'PASS', NOT_APPLICABLE: 'N/A' };
const ORDER: RuleResult['status'][] = ['FAIL', 'UNKNOWN', 'PASS', 'NOT_APPLICABLE'];
const NEEDS_FR: Record<keyof Needs, string> = { sink: 'Évier', dishwasher: 'Lave-vaisselle', hob: 'Plaque de cuisson', fridge: 'Réfrigérateur', oven: 'Four en colonne' };
const STRATEGY_FR: Record<string, string> = { linear: 'Linéaire', l_shape: 'En L', parallel: 'Parallèle' };
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');

export function StudioScreen() {
  const project = useProject();
  return (
    <Page wide title="Studio d’implantation" current="/studio/"
      intro={<>Placez des modules génériques sur votre relevé, en 2D et en 3D. Les contrôles signalent chaque conflit sans rien corriger à votre place ; ils ne valident ni la faisabilité ni le métré.</>}>
      <PhaseGuard phase={project.phase}>
        <SyncBar sync={project.sync} />
        {project.ws && <Studio project={project} />}
      </PhaseGuard>
    </Page>
  );
}

type Pose = Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg'>;

function Studio({ project }: { project: ReturnType<typeof useProject> }) {
  const c = project.ws!.draft;
  const analysis = useMemo(() => analyzeRoom(c.room), [c.room]);
  const frames = analysis.frames;
  const [drag, setDrag] = useState<{ id: string; pose: Pose } | null>(null);
  /** Contenu affiché : le glisser en cours est un APERÇU (non enregistré tant que le bouton n'est pas relâché). */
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
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState<LayoutProposal | null>(null);
  const [show3d, setShow3d] = useState(false);
  useEffect(() => setShow3d(window.localStorage.getItem(VIEW_KEY) === '1'), []);
  const toggle3d = () => {
    const next = !show3d;
    window.localStorage.setItem(VIEW_KEY, next ? '1' : '0');
    setShow3d(next);
  };

  /** Applique une opération pure sur le brouillon COURANT ; une erreur est affichée, jamais avalée. */
  const run = (op: (cur: ProjectContent) => Edit, label: string) => {
    const e = op(c);
    if (!e.ok) {
      setMsg(`${label} refusé : ${e.error}`);
      return;
    }
    if (typeof window !== 'undefined') window.__kosInputAt = performance.now();
    project.update(() => e.content);
    if (e.id && c.layout.modules.some((m) => m.id === e.id)) setSelected(e.id);
    else if (e.id) setSelected(e.id);
    else setSelected(null);
    setMsg(`${label} : fait.`);
  };

  const traceable = analysis.trace.status === 'closed';
  const sel = shown.layout.modules.find((m) => m.id === selected) ?? null;

  return (
    <div className="space-y-4" data-testid="studio">
      {!traceable && (
        <p role="alert" className="panel text-sm text-amber-900">
          Relevé non fermé ou incomplet : vous pouvez placer des modules, mais aucune proposition assistée n’est faite et les contrôles restent partiels.
          <Link href="/room/" className="ml-1 underline">Compléter le relevé</Link>
        </p>
      )}
      <p role="status" aria-live="polite" className="min-h-[1.25rem] text-xs text-stone-700" data-testid="studio-message">{msg}</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <StudioPlan scene={scene} digest={digest} content={shown} frames={frames} flagged={flagged} selected={selected} preview={preview}
            onSelect={setSelected}
            onDrag={(id, pose) => setDrag(pose ? { id, pose } : null)}
            onDrop={(id, pose) => { setDrag(null); run((cur) => setPose(cur, id, pose), 'Déplacement'); }}
            onKey={(e) => {
              if (!selected) return false;
              const step = e.shiftKey ? 100 : 10;
              const k = e.key;
              if (k === 'ArrowLeft') run((cur) => nudge(cur, selected, -step, 0), 'Déplacement');
              else if (k === 'ArrowRight') run((cur) => nudge(cur, selected, step, 0), 'Déplacement');
              else if (k === 'ArrowUp') run((cur) => nudge(cur, selected, 0, step), 'Déplacement');
              else if (k === 'ArrowDown') run((cur) => nudge(cur, selected, 0, -step), 'Déplacement');
              else if (k === 'r') run((cur) => rotate(cur, selected, 90), 'Rotation');
              else if (k === 'R') run((cur) => rotate(cur, selected, -90), 'Rotation');
              else if (k === 'Delete' || k === 'Backspace') run((cur) => removeModule(cur, selected), 'Suppression');
              else if (k === 'Escape') setSelected(null);
              else return false;
              return true;
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn" aria-pressed={show3d} onClick={toggle3d} data-testid="toggle-3d">{show3d ? 'Masquer la vue 3D' : 'Afficher la vue 3D'}</button>
            <span className="font-mono text-[10px] text-stone-500" data-testid="scene-digest">{digest ? `scène ${digest.slice(7, 19)}…` : ''}</span>
          </div>
          {show3d && <Studio3D scene={scene} digest={digest} flagged={flagged} selected={selected} />}
          <RulesPanel results={evaluation.results} onSelect={setSelected} />
        </div>
        <aside className="space-y-4" aria-label="Outils du studio">
          <Palette content={c} frames={frames} analysis={analysis} onAdd={(op, label) => run(op, label)} />
          {sel && <Inspector m={sel} onRun={run} onClose={() => setSelected(null)} results={evaluation.results.filter((r) => r.subject.kind === 'module' && r.subject.id === sel.id)} />}
          <section className="panel space-y-2" aria-labelledby="overhang-h">
            <h2 id="overhang-h" className="text-sm font-semibold">Plan de travail</h2>
            <MeasuredInput label="Débord du plan au-delà des façades" value={c.layout.worktopOverhangMm} unit="mm" integer min={0} max={500} testId="overhang"
              {...(c.layout.worktopOverhangMm.kind === 'unknown' ? { hint: 'Inconnu : les passages entre meubles ne sont pas certifiés.' } : {})}
              onCommit={(v) => project.update((cur) => setOverhang(cur, v, nowIso()))} />
          </section>
          <Assistant content={c} traceable={traceable} preview={preview} onPreview={setPreview}
            onApplied={(next, added) => { project.update(() => next); setPreview(null); setSelected(added[0] ?? null); setMsg(`Proposition appliquée : ${added.length} module(s) ajouté(s), modifiables ensuite.`); }}
            onRefused={(next) => { project.update(() => next); setPreview(null); setMsg('Proposition refusée : elle ne sera plus reproposée automatiquement.'); }}
            onError={setMsg} />
        </aside>
      </div>
    </div>
  );
}

/* ------------------------------- Plan 2D ------------------------------- */

function StudioPlan(props: {
  scene: Scene; digest: string; content: ProjectContent; frames: ReturnType<typeof analyzeRoom>['frames'];
  flagged: ReadonlyMap<string, 'FAIL' | 'UNKNOWN'>; selected: string | null; preview: LayoutProposal | null;
  onSelect: (id: string | null) => void; onDrag: (id: string, pose: Pose | null) => void; onDrop: (id: string, pose: Pose) => void;
  onKey: (e: React.KeyboardEvent) => boolean;
}) {
  const { scene, content, frames, flagged, selected, preview } = props;
  const svg = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ id: string; start: Vec2; centre: Vec2; m: PlacedModule; pose: Pose | null } | null>(null);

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
      const m = moduleFromVariant({ catalog: GENERIC_CATALOG, variant: v, id: `apercu-${i}`, at: '1970-01-01T00:00:00.000Z', placement: placeOnWall(f, pm.offsetMm) });
      return [{ key: m.id, q: footprint(m), wall: m.family === 'wall' }];
    });
  }, [preview, content.room.walls, frames]);

  const area = scene.traceStatus === 'closed' && scene.walls.length > 2 ? scene.walls.map((w) => w.a) : null;
  return (
    <figure className="panel">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
        <span>Plan d’implantation (vue de dessus)</span>
        <span className="text-[11px] font-normal text-stone-600">Clavier : Tab = module suivant · flèches = 10 mm (Maj : 100 mm) · r / R = rotation ±90° · Suppr = retirer · Échap = désélectionner</span>
      </figcaption>
      <svg ref={svg} data-testid="studio-plan" data-scene-digest={props.digest} role="group" tabIndex={0}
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
                dragRef.current = { id: sm.id, start: p, centre: ctr, m, pose: null };
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                const p = d && toRoom(e);
                if (!d || !p) return;
                const centre = add(d.centre, add(p, scale(d.start, -1)));
                d.pose = dropPose(frames, d.m, centre);
                props.onDrag(d.id, d.pose);
              }}
              onPointerUp={() => {
                const d = dragRef.current;
                dragRef.current = null;
                if (d?.pose) props.onDrop(d.id, d.pose);
                else if (d) props.onDrag(d.id, null);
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
      </svg>
      <p className="mt-2 text-[11px] text-stone-600">
        Trait épais = façade. Pointillés = meuble haut. Rouge = conflit certain (chevauchement, hors pièce, élément fixe, baie). Bleu pointillé = aperçu d’une proposition (non appliquée).
        Le glisser aimante le dos du meuble au mur proche (sauf îlot) ; tout déplacement reste possible au clavier ou dans l’inspecteur.
      </p>
    </figure>
  );
}

/* ------------------------------- Palette (parcours libre) ------------------------------- */

function Palette({ content, frames, analysis, onAdd }: {
  content: ProjectContent; frames: ReturnType<typeof analyzeRoom>['frames']; analysis: ReturnType<typeof analyzeRoom>;
  onAdd: (op: (cur: ProjectContent) => Edit, label: string) => void;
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
            onClick={() => onAdd((cur) => addOnWall(cur, frames, variantId, wall, off, nowIso()), 'Ajout')}>Ajouter contre le mur</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full" data-testid="palette-add-free"
          onClick={() => onAdd((cur) => addFree(cur, variantId, centre, 0, nowIso()), 'Ajout')}>Ajouter au centre de la pièce</button>
      )}
      {v?.family !== 'island' && (
        <button type="button" className="btn w-full" data-testid="palette-add-free"
          onClick={() => onAdd((cur) => addFree(cur, variantId, centre, 0, nowIso()), 'Ajout')}>Poser librement au centre</button>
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

function Inspector({ m, onRun, onClose, results }: { m: PlacedModule; onRun: (op: (c: ProjectContent) => Edit, label: string) => void; onClose: () => void; results: readonly RuleResult[] }) {
  const same = GENERIC_CATALOG.variants.filter((v) => v.family === m.family);
  return (
    <section className="panel space-y-2" aria-labelledby="insp-h" data-testid="inspector">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="insp-h" className="text-sm font-semibold">{m.label} <span className="font-mono text-[11px] text-stone-500">{m.id}</span></h2>
        <button type="button" className="text-xs underline" onClick={onClose}>Fermer</button>
      </div>
      <p className="text-[11px] text-stone-600">Origine : {m.provenance.sourceType === 'assistant_proposal' ? 'proposition assistée confirmée' : 'catalogue générique'} · {m.catalogRef ? `variante ${m.catalogRef.variantId}` : 'sans référence'}</p>
      <label className="block text-[11px] font-medium" htmlFor="insp-variant">Variante</label>
      <select id="insp-variant" className="field" value={m.catalogRef?.variantId ?? ''} data-testid="insp-variant"
        onChange={(e) => onRun((c) => changeVariant(c, m.id, e.target.value, nowIso()), 'Changement de variante')}>
        {!m.catalogRef && <option value="">(sans référence)</option>}
        {same.map((v) => <option key={v.variantId} value={v.variantId}>{v.label}</option>)}
      </select>
      <div className="grid grid-cols-3 gap-2">
        <NumField label="X (mm)" value={m.xMm} testId="insp-x" onCommit={(v) => onRun((c) => setPose(c, m.id, { xMm: v }), 'Position')} />
        <NumField label="Y (mm)" value={m.yMm} testId="insp-y" onCommit={(v) => onRun((c) => setPose(c, m.id, { yMm: v }), 'Position')} />
        <NumField label="Rotation (°)" value={m.rotationDeg} testId="insp-rot" onCommit={(v) => onRun((c) => setPose(c, m.id, { rotationDeg: v }), 'Rotation')} />
      </div>
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Déplacer de 10 mm">
        <button type="button" className="btn justify-center" aria-label="Déplacer vers la gauche de 10 mm" onClick={() => onRun((c) => nudge(c, m.id, -10, 0), 'Déplacement')}>←</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers la droite de 10 mm" onClick={() => onRun((c) => nudge(c, m.id, 10, 0), 'Déplacement')}>→</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers le haut du plan de 10 mm" onClick={() => onRun((c) => nudge(c, m.id, 0, 10), 'Déplacement')}>↑</button>
        <button type="button" className="btn justify-center" aria-label="Déplacer vers le bas du plan de 10 mm" onClick={() => onRun((c) => nudge(c, m.id, 0, -10), 'Déplacement')}>↓</button>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1 justify-center" data-testid="insp-rotate" onClick={() => onRun((c) => rotate(c, m.id, 90), 'Rotation')}>Pivoter 90°</button>
        <button type="button" className="btn flex-1 justify-center" data-testid="insp-delete" onClick={() => onRun((c) => removeModule(c, m.id), 'Suppression')}>Retirer</button>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer">Dimensions (modifier = « à valider »)</summary>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <NumField label="Largeur (mm)" value={m.widthMm} testId="insp-w" onCommit={(v) => onRun((c) => setDims(c, m.id, { widthMm: v }), 'Dimensions')} />
          <NumField label="Profondeur (mm)" value={m.depthMm} testId="insp-d" onCommit={(v) => onRun((c) => setDims(c, m.id, { depthMm: v }), 'Dimensions')} />
          <NumField label="Hauteur (mm)" value={m.heightMm} testId="insp-h" onCommit={(v) => onRun((c) => setDims(c, m.id, { heightMm: v }), 'Dimensions')} />
          <NumField label="Hauteur de pose (mm)" value={m.elevationMm} testId="insp-e" onCommit={(v) => onRun((c) => setDims(c, m.id, { elevationMm: v }), 'Dimensions')} />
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
      <button type="button" className="btn w-full justify-center" disabled={busy || !traceable} onClick={() => void generate()} data-testid="assistant-generate">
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
                <button type="button" className="btn btn-primary mt-1 w-full justify-center" disabled={confirmed !== p.signature} data-testid="proposal-apply"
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
