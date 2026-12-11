'use client';
/**
 * Écran « Matières » (P3b2b, V11, D-R11-54) : intentions ESTHÉTIQUES seulement — aspect, finition, veinage, lumière,
 * variantes — écrites dans `content.presentation` par commande (annulable), jamais dans la géométrie, la nomenclature
 * ni les règles. Aucun réglage constructif ici (poignée, gorge, joue, crédence, débord : modèle canonique et règles).
 * Charte Maison vivante : vocabulaire du particulier, ni curseur ni valeur numérique ni jargon de rendu ; sélection =
 * anneau + coche + texte (jamais la couleur seule) ; cibles 44 px ; radios natives (flèches du clavier).
 */
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Moon, Plus, Sun, Sunset, Trash2, PencilLine } from 'lucide-react';
import type { AssignmentScope, LightMood, PresentationGroup, PresentationSurface, SurfaceFinish, GrainDirection } from '@kitchenos/domain';
import { LIGHT_MOODS, MAX_SCHEMES } from '@kitchenos/domain';
import { buildScene, sceneDigest } from '@kitchenos/layout';
import { analyzeRoom, evaluateProject } from '@kitchenos/rules';
import type { Aspect } from '@kitchenos/materials';
import { activeScheme, aspectsFor, defaultGrain, describeAppearance, FINISH_LABELS, FROM_LABELS, GROUP_LABELS, groupOf, indexScheme, PRESETS, resolveAppearance, SURFACE_LABELS, TEXTURE_SETS } from '@kitchenos/materials';
import { flaggedModules } from '../lib/studio-state';
import type { StudioSession } from '../lib/studio-session';
import { envelope, outcomeText } from '../lib/studio-session';
import { canRedo, canUndo } from '../lib/history';
import { newLocalId } from '../lib/ids';
import { useProject } from '../lib/use-project';
import { useHistoryKeys, useStudioDoc } from '../lib/use-studio-doc';
import { MOOD_LABELS } from '../lib/scene3d/lighting';
import { PhaseGuard } from './Shell';
import { SaveErrorBanner, StepBar, StudioHeader } from './StudioChrome';
import { optionClass, radioClass } from './FrontPicker';

const Studio3D = dynamic(() => import('./Studio3D').then((m) => m.Studio3D), { ssr: false, loading: () => <p className="text-xs" aria-busy="true">Chargement de la vue 3D…</p> });

/** Surfaces proposées au particulier ; caissons et socles suivent les façades (résolution « comme les façades »). */
const EDITABLE: readonly PresentationSurface[] = ['fronts', 'worktop', 'splashback', 'floor', 'walls', 'handles'];
const MOOD_ICON: Readonly<Record<LightMood, typeof Sun>> = { day: Sun, golden: Sunset, evening: Moon };
const GRAIN_LABELS: Readonly<Record<GrainDirection, string>> = { vertical: 'Vertical', horizontal: 'Horizontal' };
const WORKTOP_GRAIN: Readonly<Record<GrainDirection, string>> = { vertical: 'Dans la profondeur', horizontal: 'Dans la longueur' };
export const MATERIALS_NOTE = 'Couleurs et aspects indicatifs : la finition réelle se choisit avec votre concepteur.';

type ScopeKind = 'all' | PresentationGroup | 'module';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Vignette d'aspect : diffuse 512 (même fichier que la 3D au palier 1, déjà en cache) teintée, sinon couleur moyenne. */
function Swatch({ a, size = 'h-10 w-10' }: { a: Aspect; size?: string }) {
  const url = a.texture?.maps.includes('diff') ? TEXTURE_SETS[a.texture.set]?.diff?.[512]?.url : undefined;
  return (
    <span aria-hidden="true" className={`${size} shrink-0 rounded-md border border-ko-line`}
      style={url ? { backgroundColor: a.tint, backgroundImage: `url(${url})`, backgroundSize: '200%', backgroundPosition: 'center', backgroundBlendMode: 'multiply' } : { backgroundColor: a.color }} />
  );
}

export function MaterialsScreen() {
  const project = useProject();
  if (project.ws && project.phase.kind === 'ready') return <Materials project={project} />;
  return (
    <main id="main" className="ko-studio flex min-h-0 flex-1 flex-col" data-testid="materials-loading">
      <StudioHeader projectName={null} save={null} history={null} heading="Matières et ambiances" kicker="Matières" />
      <div className="p-4"><PhaseGuard phase={project.phase}>{null}</PhaseGuard></div>
    </main>
  );
}

function Materials({ project }: { project: ReturnType<typeof useProject> }) {
  const [session, dispatch] = useStudioDoc(project);
  const c = session.cmd.doc;
  const [msg, setMsg] = useState('');
  useHistoryKeys(dispatch, setMsg);
  const lastRef = useRef<StudioSession['last']>(null);
  useEffect(() => {
    const l = session.last;
    if (!l || l === lastRef.current) return;
    lastRef.current = l;
    setMsg(outcomeText(l.label, l.outcome, l.done));
  }, [session.last]);
  const send = (kind: string, payload: unknown, label: string, done?: string) => {
    dispatch({ type: 'command', label, ...(done !== undefined ? { done } : {}), envelope: envelope(session, newLocalId('cmd'), kind, payload) });
  };
  const undo = () => { dispatch({ type: 'undo' }); setMsg('Annulé.'); };
  const redo = () => { dispatch({ type: 'redo' }); setMsg('Rétabli.'); };

  const analysis = useMemo(() => analyzeRoom(c.room), [c.room]);
  const scene = useMemo(() => buildScene(c, analysis), [c, analysis]);
  const evaluation = useMemo(() => evaluateProject(c), [c]);
  const flagged = useMemo(() => flaggedModules(c, evaluation.results), [c, evaluation]);
  const [digest, setDigest] = useState('');
  useEffect(() => {
    let live = true;
    void sceneDigest(scene).then((d) => { if (live) setDigest(d); });
    return () => { live = false; };
  }, [scene]);
  const [selected, setSelected] = useState<string | null>(null);
  const selModule = scene.modules.find((m) => m.id === selected) ?? null;
  const selGroup = selModule ? groupOf(selModule.family) : null;

  const pres = c.presentation;
  const ix = useMemo(() => indexScheme(activeScheme(pres)), [pres]);
  const groups = useMemo(() => {
    const s = new Set<PresentationGroup>();
    for (const m of scene.modules) { const g = groupOf(m.family); if (g) s.add(g); }
    return (['base', 'wall', 'tall', 'island'] as const).filter((g) => s.has(g));
  }, [scene]);

  const [surface, setSurface] = useState<PresentationSurface>('fronts');
  const [kind, setKind] = useState<ScopeKind>('all');
  /** Portées proposées : groupes présents pour les façades, îlot pour le plan ; « Ce meuble » si un meuble est sélectionné. */
  const scopeKinds = useMemo<readonly ScopeKind[]>(() => {
    const out: ScopeKind[] = ['all'];
    if (surface === 'fronts') out.push(...groups);
    if (surface === 'worktop' && groups.includes('island')) out.push('island');
    const moduleOk = selModule && selGroup && (surface === 'fronts' || surface === 'handles' || (surface === 'worktop' && selModule.hasWorktop));
    if (moduleOk) out.push('module');
    return out;
  }, [surface, groups, selModule, selGroup]);
  const k: ScopeKind = scopeKinds.includes(kind) ? kind : 'all';
  const scope: AssignmentScope = k === 'all' ? 'all' : k === 'module' ? `module:${selected!}` : `group:${k}`;
  const own = ix.get(surface, scope);
  const resolved = resolveAppearance(ix, surface, k === 'module' ? selected : null, k === 'module' ? selGroup : k === 'all' ? null : k);
  const ownAspect = own ? aspectsFor(surface).find((a) => a.id === own.choice.appearance) ?? null : null;
  const ownFinish: SurfaceFinish | null = ownAspect ? own!.choice.finish ?? ownAspect.defaultFinish : null;
  const ownGrain: GrainDirection = own?.choice.grain ?? defaultGrain(surface);
  const scopeLabel = (x: ScopeKind) => (x === 'all' ? (surface === 'fronts' ? 'Toutes' : surface === 'worktop' ? 'Tous' : 'Toute la pièce') : x === 'module' ? 'Ce meuble' : GROUP_LABELS[x]);
  const where = k === 'all' ? 'toute la cuisine' : k === 'module' ? `meuble ${selModule?.id ?? ''}` : `groupe ${GROUP_LABELS[k]}`;

  const pick = (a: Aspect | null, finish?: SurfaceFinish, grain?: GrainDirection) => {
    if (!a) {
      send('presentation.set', { surface, scope, choice: null }, 'Aspect',
        k === 'all' ? `${SURFACE_LABELS[surface]} : rendu neutre.` : `${SURFACE_LABELS[surface]} (${where}) : comme ${k === 'module' ? 'son groupe' : 'l’ensemble'}.`);
      return;
    }
    const f = finish ?? (ownFinish && a.finishes.includes(ownFinish) ? ownFinish : a.defaultFinish);
    const choice = { appearance: a.id, finish: f, ...(a.grain ? { grain: grain ?? ownGrain } : {}) };
    send('presentation.set', { surface, scope, choice }, 'Aspect', `${SURFACE_LABELS[surface]} (${where}) : ${describeAppearance({ aspect: a, finish: f, grain: choice.grain ?? ownGrain, from: 'all', key: '' }, surface)}.`);
  };

  const traceable = analysis.trace.status === 'closed';
  const draftJson = () => (project.ws ? JSON.stringify(project.ws.draft) : null);
  const ids = { surface: useId(), scope: useId(), swatch: useId(), finish: useId(), grain: useId(), light: useId(), scheme: useId() };
  const schemes = pres?.schemes ?? [];
  const active = pres?.active ?? 0;
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <main id="main" className="ko-studio flex min-h-0 flex-1 flex-col" data-testid="materials" data-revision={session.cmd.revision}
      data-surface={surface} data-scope={scope} data-light={pres?.light ?? 'neutral'} data-scheme={active} data-schemes={schemes.length}>
      <StudioHeader projectName={c.name} save={project.local} heading="Matières et ambiances" kicker="Matières"
        history={{ canUndo: canUndo(session.history), canRedo: canRedo(session.history), undo, redo }} />
      <StepBar roomClosed={traceable} current="matieres" />
      <SaveErrorBanner save={project.local} draftJson={draftJson} />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section aria-label="Vue 3D des matières" className="relative flex h-[44dvh] shrink-0 flex-col p-2 sm:p-3 lg:h-auto lg:min-h-0 lg:flex-1" data-testid="materials-view">
          <p role="status" aria-live="polite" data-testid="materials-message"
            className="pointer-events-none absolute bottom-14 left-1/2 z-10 max-w-[min(90%,560px)] -translate-x-1/2 rounded-full border border-ko-sand bg-ko-surface px-4 py-1.5 text-center text-sm text-ko-ink empty:hidden">{msg}</p>
          <Studio3D scene={scene} digest={digest} flagged={flagged} selected={selected} onSelect={setSelected} {...(pres ? { presentation: pres } : {})} />
        </section>
        <aside aria-label="Choix des matières" data-testid="materials-panel"
          className="min-h-0 flex-1 space-y-3 overflow-y-auto border-t border-ko-sand bg-ko-surface p-3 lg:w-[380px] lg:flex-none lg:border-l lg:border-t-0">
          {scene.modules.length === 0 && (
            <p className="rounded-lg bg-ko-sand-soft px-3 py-2 text-sm" data-testid="materials-empty">
              Aucun meuble placé : seuls le sol et les murs ont un aspect. <Link href="/studio/" className="font-semibold underline">Placer des meubles</Link>
            </p>
          )}

          <section aria-labelledby="mat-start-h" className="space-y-2" data-testid="mat-presets">
            <h2 id="mat-start-h" className="text-base font-semibold">Point de départ</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS.map((p) => {
                const tones = p.assign.filter((x) => x.scope === 'all' || x.scope === 'group:island').slice(0, 4).map((x) => aspectsFor(x.surface).find((a) => a.id === x.choice.appearance)).filter((a): a is Aspect => !!a);
                return (
                  <button key={p.id} type="button" className="btn min-w-0 flex-col !items-start gap-1 px-2.5 py-2 text-left text-sm font-medium" data-testid={`mat-preset-${p.id}`}
                    onClick={() => send('presentation.apply_preset', { presetId: p.id }, 'Point de départ', `Point de départ « ${p.label} » appliqué à la variante active (Annuler pour revenir).`)}>
                    <span aria-hidden="true" className="flex -space-x-1">{tones.map((a, i) => <Swatch key={`${a.id}${i}`} a={a} size="h-5 w-5 rounded-full" />)}</span>
                    <span className="max-w-full truncate leading-tight">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <fieldset className="space-y-1.5" data-testid="mat-light" data-current={pres?.light ?? 'neutral'}>
            <legend className="text-base font-semibold">Lumière</legend>
            <div role="radiogroup" aria-label="Ambiance lumineuse" className="grid grid-cols-3 gap-1.5">
              {LIGHT_MOODS.map((m) => {
                const Icon = MOOD_ICON[m];
                const on = pres?.light === m;
                return (
                  <label key={m} className={`${optionClass} justify-center`} data-testid={`mat-light-${m}`}>
                    <input type="radio" name={ids.light} className={radioClass} checked={on} onChange={() => send('presentation.set_light', { light: m }, 'Lumière', `Lumière : ${MOOD_LABELS[m].toLowerCase()}.`)} />
                    <Icon size={18} aria-hidden="true" className="shrink-0" />
                    <span className="leading-tight">{MOOD_LABELS[m]}</span>
                    {on && <Check size={14} aria-hidden="true" className="shrink-0" />}
                  </label>
                );
              })}
            </div>
            {!pres && <p className="text-xs text-ko-muted">Rendu neutre tant qu’aucun choix n’est fait.</p>}
          </fieldset>

          <section aria-labelledby="mat-surf-h" className="space-y-2">
            <h2 id="mat-surf-h" className="text-base font-semibold">Surfaces</h2>
            <div role="radiogroup" aria-label="Surface à habiller" className="grid grid-cols-3 gap-1.5" data-testid="mat-surfaces">
              {EDITABLE.map((s) => (
                <label key={s} className={`${optionClass} justify-center text-center`} data-testid={`mat-surface-${s}`}>
                  <input type="radio" name={ids.surface} className={radioClass} checked={surface === s} onChange={() => { setSurface(s); setKind('all'); }} />
                  <span className="leading-tight">{SURFACE_LABELS[s]}</span>
                </label>
              ))}
            </div>

            {scopeKinds.length > 1 && (
              <div role="radiogroup" aria-label={`Appliquer ${SURFACE_LABELS[surface].toLowerCase()} à`} className="flex flex-wrap gap-1.5" data-testid="mat-scopes">
                {scopeKinds.map((x) => (
                  <label key={x} className={`${optionClass} px-3`} data-testid={`mat-scope-${x}`}>
                    <input type="radio" name={ids.scope} className={radioClass} checked={k === x} onChange={() => setKind(x)} />
                    <span className="leading-tight">{scopeLabel(x)}</span>
                  </label>
                ))}
              </div>
            )}
            {(surface === 'fronts' || surface === 'handles' || surface === 'worktop') && scene.modules.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="shrink-0 text-ko-muted">Meuble</span>
                {/* Alternative clavier au clic en 3D : la sélection est la même (contour en 3D). */}
                <select className="field" value={selected ?? ''} data-testid="mat-module" onChange={(e) => { const v = e.target.value || null; setSelected(v); if (v) setKind('module'); }}>
                  <option value="">Aucun (cliquer un meuble en 3D)</option>
                  {c.layout.modules.map((m) => <option key={m.id} value={m.id}>{m.id} — {m.label}</option>)}
                </select>
              </label>
            )}
            {k === 'module' && selModule && <p className="text-sm text-ko-muted">Meuble sélectionné : <span className="font-mono">{selModule.id}</span>{selGroup ? ` (groupe ${GROUP_LABELS[selGroup]})` : ''}.</p>}
            {surface === 'fronts' && <p className="text-xs text-ko-muted">Caissons et socles suivent l’aspect des façades lorsqu’il s’y prête.</p>}

            <p className="text-sm" data-testid="mat-current" data-from={resolved?.from ?? 'neutral'}>
              <span className="text-ko-muted">Rendu {k === 'module' ? 'de ce meuble' : k === 'all' ? 'actuel' : `du groupe ${GROUP_LABELS[k]}`} : </span>
              {resolved ? <>{cap(describeAppearance(resolved, surface))}{resolved.from !== 'all' || k !== 'all' ? <span className="text-ko-muted"> — {FROM_LABELS[resolved.from]}</span> : null}</> : 'neutre'}
            </p>

            <div role="radiogroup" aria-label={`Aspect : ${SURFACE_LABELS[surface].toLowerCase()}`} className="grid grid-cols-2 gap-1.5" data-testid="mat-swatches" data-checked={own?.choice.appearance ?? 'none'}>
              <label className={optionClass} data-testid="mat-swatch-none">
                <input type="radio" name={ids.swatch} className={radioClass} checked={!ownAspect} onChange={() => pick(null)} />
                <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-dashed border-ko-line text-xs text-ko-muted">—</span>
                <span className="min-w-0 flex-1 leading-tight">{k === 'all' ? 'Neutre' : k === 'module' ? 'Comme son groupe' : 'Comme l’ensemble'}</span>
                {!ownAspect && <Check size={16} aria-hidden="true" className="shrink-0" />}
              </label>
              {aspectsFor(surface).map((a) => (
                <label key={a.id} className={optionClass} data-testid={`mat-swatch-${a.id}`}>
                  <input type="radio" name={ids.swatch} className={radioClass} checked={ownAspect?.id === a.id} onChange={() => pick(a)} />
                  <Swatch a={a} />
                  <span className="min-w-0 flex-1 leading-tight">{cap(a.label.replace(/^aspect /i, ''))}</span>
                  {ownAspect?.id === a.id && <Check size={16} aria-hidden="true" className="shrink-0" />}
                </label>
              ))}
            </div>
            {ownAspect?.note?.[surface] && <p className="text-xs text-ko-muted" data-testid="mat-aspect-note">{ownAspect.note[surface]}</p>}

            {ownAspect && ownAspect.finishes.length > 1 && (
              <fieldset className="space-y-1" data-testid="mat-finish" data-current={ownFinish ?? ''}>
                <legend className="text-sm font-semibold">Finition</legend>
                <div role="radiogroup" aria-label="Finition" className="grid grid-cols-3 gap-1.5">
                  {ownAspect.finishes.map((f) => (
                    <label key={f} className={`${optionClass} justify-center`} data-testid={`mat-finish-${f}`}>
                      <input type="radio" name={ids.finish} className={radioClass} checked={ownFinish === f} onChange={() => pick(ownAspect, f)} />
                      <span className="leading-tight">{cap(FINISH_LABELS[f])}</span>
                      {ownFinish === f && <Check size={14} aria-hidden="true" className="shrink-0" />}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {ownAspect?.grain && (
              <fieldset className="space-y-1" data-testid="mat-grain" data-current={ownGrain}>
                <legend className="text-sm font-semibold">Veinage</legend>
                <div role="radiogroup" aria-label="Sens du veinage" className="grid grid-cols-2 gap-1.5">
                  {(['vertical', 'horizontal'] as const).map((g) => (
                    <label key={g} className={`${optionClass} justify-center`} data-testid={`mat-grain-${g}`}>
                      <input type="radio" name={ids.grain} className={radioClass} checked={ownGrain === g} onChange={() => pick(ownAspect, ownFinish ?? undefined, g)} />
                      <span className="leading-tight">{surface === 'worktop' ? WORKTOP_GRAIN[g] : GRAIN_LABELS[g]}</span>
                      {ownGrain === g && <Check size={14} aria-hidden="true" className="shrink-0" />}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {surface === 'splashback' && <p className="text-xs text-ko-muted">L’aspect ne crée ni ne retire de crédence : sa présence et son épaisseur se décident avec votre concepteur.</p>}
          </section>

          <section aria-labelledby="mat-var-h" className="space-y-2" data-testid="mat-schemes">
            <h2 id="mat-var-h" className="text-base font-semibold">Variantes</h2>
            {schemes.length > 0 && (
              <div role="radiogroup" aria-label="Variante affichée" className="grid grid-cols-3 gap-1.5">
                {schemes.map((s, i) => (
                  <label key={`${i}-${s.name}`} className={`${optionClass} justify-center text-center`} data-testid={`mat-scheme-${i}`}>
                    <input type="radio" name={ids.scheme} className={radioClass} checked={active === i} onChange={() => send('presentation.scheme_select', { index: i }, 'Variante', `${s.name} affichée.`)} />
                    <span className="min-w-0 truncate leading-tight">{s.name}</span>
                  </label>
                ))}
              </div>
            )}
            {renaming !== null && (
              <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); send('presentation.scheme_rename', { index: active, name: renaming.trim() }, 'Nom de variante'); setRenaming(null); }}>
                <label className="sr-only" htmlFor="mat-rename">Nom de la variante</label>
                <input id="mat-rename" className="field" maxLength={40} value={renaming} autoFocus data-testid="mat-scheme-name"
                  onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(null); }} />
                <button type="submit" className="btn" disabled={!renaming.trim()}>Valider</button>
              </form>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="btn" data-testid="mat-scheme-add" disabled={schemes.length >= MAX_SCHEMES}
                onClick={() => send('presentation.scheme_add', {}, 'Nouvelle variante', 'Nouvelle variante : copie de la variante affichée.')}>
                <Plus size={18} aria-hidden="true" />Nouvelle variante
              </button>
              {schemes.length > 0 && (
                <button type="button" className="btn btn-ghost" data-testid="mat-scheme-rename" onClick={() => setRenaming(schemes[active]?.name ?? '')}>
                  <PencilLine size={18} aria-hidden="true" />Renommer
                </button>
              )}
              {schemes.length > 1 && (
                <button type="button" className="btn btn-ghost" data-testid="mat-scheme-remove"
                  onClick={() => send('presentation.scheme_remove', { index: active }, 'Suppression de variante', `${schemes[active]?.name ?? 'Variante'} supprimée (Annuler pour revenir).`)}>
                  <Trash2 size={18} aria-hidden="true" />Supprimer
                </button>
              )}
            </div>
            <p className="text-xs text-ko-muted">Jusqu’à {MAX_SCHEMES} variantes pour comparer ; la lumière est commune.</p>
          </section>

          <p className="rounded-lg border border-ko-sand bg-ko-paper px-3 py-2 text-sm" data-testid="mat-note">{MATERIALS_NOTE}</p>
        </aside>
      </div>
    </main>
  );
}
