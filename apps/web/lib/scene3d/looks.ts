/**
 * Couche 3/3 de la vue 3D côté présentation : `content.presentation` → aspect de chaque élément (prisme, face).
 * PUR et en lecture seule : ne modifie ni la scène, ni la géométrie, ni les pièces ; changer d'aspect ne change aucune
 * empreinte technique (D-R11-54). O(éléments) après un index O(affectations).
 */
import type { Presentation, PresentationGroup, PresentationSurface } from '@kitchenos/domain';
import type { Scene } from '@kitchenos/layout';
import type { ResolvedAppearance, ResolveNote } from '@kitchenos/materials';
import { activeScheme, groupOf, indexScheme, resolveAppearance } from '@kitchenos/materials';
import type { Facet, Prism } from './geometry';
import type { SurfaceLook } from './mesh';

const MODULE_SURFACES: ReadonlySet<string> = new Set<PresentationSurface>(['fronts', 'carcass', 'worktop', 'splashback', 'plinth', 'handles']);

export interface LookTable {
  /** Aspect d'un élément ; null = rendu neutre de l'emplacement. */
  readonly lookOf: (el: Prism | Facet) => SurfaceLook | null;
  /** Aspects effectivement utilisés, par clé de lot. */
  readonly looks: ReadonlyMap<string, ResolvedAppearance>;
  readonly notes: readonly ResolveNote[];
}

/** Surface de présentation, meuble et groupe d'un élément ; null = hors présentation (inox, verre, repères…). */
export function surfaceOf(el: Prism | Facet, groups: ReadonlyMap<string, PresentationGroup | null>): { surface: PresentationSurface; moduleId: string | null; group: PresentationGroup | null } | null {
  if (el.ownerKind === 'module' && MODULE_SURFACES.has(el.slot)) return { surface: el.slot as PresentationSurface, moduleId: el.ownerId, group: groups.get(el.ownerId) ?? null };
  if (el.ownerKind === 'room' && el.slot === 'floor') return { surface: 'floor', moduleId: null, group: null };
  if (el.ownerKind === 'wall' && el.slot === 'walls') return { surface: 'walls', moduleId: null, group: null };
  return null;
}

export function lookTable(scene: Scene, presentation: Presentation | undefined): LookTable | null {
  if (!presentation) return null;
  const ix = indexScheme(activeScheme(presentation));
  const groups = new Map(scene.modules.map((m) => [m.id, groupOf(m.family)]));
  const looks = new Map<string, ResolvedAppearance>();
  const memo = new Map<string, SurfaceLook | null>();
  const lookOf = (el: Prism | Facet): SurfaceLook | null => {
    const s = surfaceOf(el, groups);
    if (!s) return null;
    const mk = `${s.surface}|${s.moduleId ?? ''}`;
    if (memo.has(mk)) return memo.get(mk)!;
    const r = resolveAppearance(ix, s.surface, s.moduleId, s.group);
    const look = r ? { key: r.key, tileMm: r.aspect.texture?.tileMm ?? null, grain: r.grain } : null;
    if (r) looks.set(r.key, r);
    memo.set(mk, look);
    return look;
  };
  return { lookOf, looks, notes: ix.notes };
}
