'use client';
/**
 * Choix CONSTRUCTIFS de façade (P3b2a, D-R11-52 / D-R11-54), tous envoyés au modèle canonique par commande :
 *   - `FrontCompositionPicker` (inspecteur) : composition générique du meuble, compositions compatibles seulement ;
 *   - `HandleSystemPicker` (réglages) : système de prise de la cuisine.
 * Pictogrammes dérivés de la même table que la 3D (`COMPOSITION_ROWS`, poids H-44). Sélection = anneau + coche + texte,
 * jamais la couleur seule ; cibles 44 px ; boutons radio natifs (flèches du clavier) couvrant leur libellé.
 */
import { useId } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import type { CompositionId, HandleSystem, PlacedModule } from '@kitchenos/domain';
import { COMPOSITION_ROWS, HANDLE_SYSTEMS } from '@kitchenos/domain';
import { compositionById, compositionPolicy, compositionsFor, compositionTarget, GENERIC_PROPORTIONS_NOTE, HANDLE_SYSTEM_LABELS, ROW_WEIGHT } from '@kitchenos/catalog';

/** Pictogramme 32 × 40 d'une composition : rangées de haut en bas, vantaux côte à côte, trait de prise. */
export function CompositionGlyph({ id }: { id: CompositionId }) {
  const rows = COMPOSITION_ROWS[id];
  const total = rows.reduce((s, r) => s + ROW_WEIGHT[r.kind], 0);
  const W = 32, H = 40, j = 1.5;
  let acc = 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="shrink-0 text-ko-ink">
      {rows.flatMap((r, ri) => {
        const y0 = (acc / total) * H;
        acc += ROW_WEIGHT[r.kind];
        const y1 = (acc / total) * H;
        const lw = W / r.leaves;
        return Array.from({ length: r.leaves }, (_, k) => {
          const x0 = k * lw + j / 2, x1 = (k + 1) * lw - j / 2;
          const top = y0 + j / 2, bot = y1 - j / 2;
          const gy = r.kind === 'door' ? top + 4 : (top + bot) / 2;
          const gx = (x0 + x1) / 2;
          return (
            <g key={`${ri}-${k}`}>
              <rect x={x0} y={top} width={x1 - x0} height={bot - top} rx={1} fill="none" stroke="currentColor" strokeWidth={1.25} />
              <line x1={gx - 3} x2={gx + 3} y1={gy} y2={gy} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
            </g>
          );
        });
      })}
    </svg>
  );
}

export const optionClass = 'relative flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-ko-line bg-ko-surface px-2 py-1.5 text-sm text-ko-ink '
  + 'has-[:checked]:border-2 has-[:checked]:border-ko-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ko-focus';

/** Radio native transparente couvrant tout le libellé : la cible tactile réelle fait la taille du libellé (≥ 44 px, L6-UX-02),
 *  clavier, focus et lecteurs d'écran conservés. `!` requis : `globals.css` fixe les radios à 1,125 rem (sélecteur plus spécifique). */
export const radioClass = 'absolute inset-0 m-0 !h-full !w-full cursor-pointer appearance-none rounded-lg opacity-0';

type SendFront = (compositionId: CompositionId | null) => void;

export function FrontCompositionPicker({ m, onPick }: { m: PlacedModule; onPick: SendFront }) {
  const name = useId();
  const target = compositionTarget(m);
  if (!target.ok) {
    return (
      <div className="text-sm" data-testid="insp-front" data-front-locked="true">
        <p className="font-semibold">Façade</p>
        <p className="text-ko-muted">{target.reason}</p>
      </div>
    );
  }
  const current = m.front.kind === 'door' || m.front.kind === 'drawers' ? m.front.composition?.id ?? null : null;
  const pol = compositionPolicy();
  const checks = compositionsFor(m, pol.policy);
  const allowed = checks.filter((c) => c.ok);
  const hidden = checks.length - allowed.length;
  return (
    <fieldset className="space-y-1.5" data-testid="insp-front" data-front-current={current ?? 'none'}>
      <legend className="text-sm font-semibold">Façade</legend>
      <div role="radiogroup" aria-label="Composition de façade" className="grid grid-cols-2 gap-1.5">
        <label className={optionClass} data-testid="front-none">
          <input type="radio" name={name} className={radioClass} checked={current === null} onChange={() => { if (current !== null) onPick(null); }} />
          <span className="grid h-10 w-8 shrink-0 place-items-center rounded border border-dashed border-ko-line text-ko-muted" aria-hidden="true">?</span>
          <span className="min-w-0 flex-1 leading-tight">Non renseignée</span>
          {current === null && <Check size={16} aria-hidden="true" className="shrink-0" />}
        </label>
        {allowed.map(({ id }) => (
          <label key={id} className={optionClass} data-testid={`front-${id}`}>
            <input type="radio" name={name} className={radioClass} checked={current === id} onChange={() => onPick(id)} />
            <CompositionGlyph id={id} />
            <span className="min-w-0 flex-1 leading-tight">{compositionById(id).label}</span>
            {current === id && <Check size={16} aria-hidden="true" className="shrink-0" />}
          </label>
        ))}
      </div>
      <p className="text-xs text-ko-muted" data-testid="front-note">
        {GENERIC_PROPORTIONS_NOTE}.{hidden > 0 && <> {hidden} composition(s) non proposée(s) pour ce meuble (famille ou largeur de vantail, {pol.policy.doorLeafMinMm}–{pol.policy.doorLeafMaxMm} mm proposés).</>}
      </p>
    </fieldset>
  );
}

const HANDLE_HELP: Readonly<Record<HandleSystem, string>> = {
  bar: 'Poignée barre sur chaque façade.',
  knob: 'Bouton sur chaque façade.',
  profile: 'Profil de prise sur le chant de la façade.',
  push: 'Ouverture par pression, aucune poignée visible.',
  gorge: 'Prise par une gorge sous le plan de travail.',
};

export function HandleSystemPicker({ value, onPick }: { value: HandleSystem | null; onPick: (h: HandleSystem | null) => void }) {
  const name = useId();
  return (
    <fieldset className="space-y-1.5" data-testid="handle-system" data-handle={value ?? 'none'}>
      <legend className="text-base font-semibold">Poignées</legend>
      <div role="radiogroup" aria-label="Système de prise" className="grid grid-cols-2 gap-1.5">
        <label className={optionClass} data-testid="handle-none">
          <input type="radio" name={name} className={radioClass} checked={value === null} onChange={() => onPick(null)} />
          <span className="min-w-0 flex-1 leading-tight">Non renseigné</span>
          {value === null && <Check size={16} aria-hidden="true" className="shrink-0" />}
        </label>
        {HANDLE_SYSTEMS.map((h) => (
          <label key={h} className={optionClass} data-testid={`handle-${h}`} title={HANDLE_HELP[h]}>
            <input type="radio" name={name} className={radioClass} checked={value === h} onChange={() => onPick(h)} />
            <span className="min-w-0 flex-1 leading-tight">{HANDLE_SYSTEM_LABELS[h]}</span>
            {value === h && <Check size={16} aria-hidden="true" className="shrink-0" />}
          </label>
        ))}
      </div>
      {value === 'gorge' ? (
        <p role="note" className="flex gap-1.5 rounded-lg border border-ko-sand bg-ko-warning-soft px-2 py-1.5 text-sm text-ko-warning" data-testid="handle-gorge-warning">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Incidence possible sur les hauteurs des meubles : à valider avec votre concepteur. Aucune cote n’est modifiée.</span>
        </p>
      ) : (
        <p className="text-xs text-ko-muted">{value ? HANDLE_HELP[value] : 'Non renseigné : poignées barre dessinées par convention d’affichage.'} Choix générique, à valider avec votre concepteur.</p>
      )}
    </fieldset>
  );
}
