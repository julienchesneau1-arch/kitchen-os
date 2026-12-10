/**
 * Aide de test L3 : pose de modules génériques contre un mur (repère du relevé). Données fictives uniquement.
 */
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { known, provenance } from '@kitchenos/domain';
import type { WallFrame } from '@kitchenos/geometry';
import type { Catalog } from '@kitchenos/catalog';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import { placeOnWall } from '@kitchenos/layout';

export const LAYOUT_FIXTURE_TIME = '2026-12-08T10:00:00.000Z';

export type ModuleSpec =
  | { readonly id: string; readonly variantId: string; readonly wall: number; readonly offsetMm: number; readonly gapMm?: number }
  | { readonly id: string; readonly variantId: string; readonly at: { readonly xMm: number; readonly yMm: number; readonly rotationDeg: number } };

/** Instancie les modules demandés ; une variante absente du catalogue lève une erreur (jamais inventée). */
export function placeModules(frames: readonly (WallFrame | null)[], specs: readonly ModuleSpec[], catalog: Catalog = GENERIC_CATALOG): PlacedModule[] {
  return specs.map((s) => {
    const variant = variantById(catalog, s.variantId);
    if (!variant) throw new Error(`variante absente du catalogue : ${s.variantId}`);
    let placement: { xMm: number; yMm: number; rotationDeg: number };
    if ('at' in s) placement = s.at;
    else {
      const f = frames[s.wall];
      if (!f) throw new Error(`mur ${s.wall} non traçable`);
      placement = placeOnWall(f, s.offsetMm, s.gapMm ?? 0, variant.widthMm);
    }
    return moduleFromVariant({ catalog, variant, id: s.id, at: LAYOUT_FIXTURE_TIME, placement });
  });
}

/** Contenu avec modules et débord de plan (null = inconnu, conservé). */
export function withLayout(c: ProjectContent, modules: readonly PlacedModule[], overhangMm: number | null = null): ProjectContent {
  const p = provenance({ sourceType: 'fixture_synthetic', sourceRef: 'fixture:layout', enteredBy: 'fixture', enteredAt: LAYOUT_FIXTURE_TIME });
  return {
    ...c,
    layout: { ...c.layout, modules, worktopOverhangMm: overhangMm === null ? c.layout.worktopOverhangMm : known(overhangMm, p) },
  };
}
