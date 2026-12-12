/**
 * Résolution pure d'un aspect pour (surface, meuble) : meuble → groupe → tout → neutre (`null`).
 * Caisson et socle sans choix propre héritent de la façade du même meuble si l'aspect le permet (convention H-47).
 * Un choix illisible (aspect inconnu, surface ou finition non permise) n'est jamais corrigé en silence :
 * rendu neutre + note. Index O(affectations) une fois, puis O(1) par pièce.
 */
import type { GrainDirection, ModuleFamily, Presentation, PresentationAssignment, PresentationGroup, PresentationScheme, PresentationSurface, SurfaceFinish } from '@kitchenos/domain';
import { PRESENTATION_GROUPS } from '@kitchenos/domain';
import { aspectById, FINISH_LABELS } from './aspects';
import type { Aspect } from './types';

export type ResolvedFrom = 'module' | 'group' | 'all' | 'inherited';
export interface ResolvedAppearance {
  readonly aspect: Aspect;
  readonly finish: SurfaceFinish;
  /** Toujours défini ; sans effet si l'aspect n'a pas de veinage. */
  readonly grain: GrainDirection;
  readonly from: ResolvedFrom;
  /** Clé de lot et de cache GPU : (aspect, finition, veinage). */
  readonly key: string;
}
export interface ResolveNote {
  readonly surface: PresentationSurface;
  readonly scope: string;
  readonly reason: 'unknown_appearance' | 'surface_not_allowed' | 'finish_not_allowed';
}

/** Groupe de présentation d'une famille de meuble ; un fileur n'appartient à aucun groupe (pas d'invention). */
export function groupOf(family: ModuleFamily | string | null): PresentationGroup | null {
  return family !== null && (PRESENTATION_GROUPS as readonly string[]).includes(family) ? (family as PresentationGroup) : null;
}

export function activeScheme(p: Presentation | undefined): PresentationScheme | undefined {
  return p ? p.schemes[p.active] : undefined;
}

/** Grain par défaut : vertical sur les façades, dans la longueur sur le plan de travail. */
export function defaultGrain(surface: PresentationSurface): GrainDirection {
  return surface === 'worktop' ? 'horizontal' : 'vertical';
}

export function appearanceKey(a: Aspect, finish: SurfaceFinish, grain: GrainDirection): string {
  return `${a.id}|${finish}|${a.grain ? grain : '-'}`;
}

export interface SchemeIndex {
  readonly get: (surface: PresentationSurface, scope: string) => PresentationAssignment | undefined;
  readonly notes: readonly ResolveNote[];
}

export function indexScheme(scheme: PresentationScheme | undefined): SchemeIndex {
  const m = new Map<string, PresentationAssignment>();
  const notes: ResolveNote[] = [];
  for (const x of scheme?.assign ?? []) {
    const a = aspectById(x.choice.appearance);
    const reason = !a ? 'unknown_appearance' : !a.surfaces.includes(x.surface) ? 'surface_not_allowed' : x.choice.finish && !a.finishes.includes(x.choice.finish) ? 'finish_not_allowed' : null;
    if (reason) notes.push({ surface: x.surface, scope: x.scope, reason });
    else m.set(`${x.surface}|${x.scope}`, x);
  }
  return { get: (s, sc) => m.get(`${s}|${sc}`), notes };
}

function toResolved(x: PresentationAssignment, surface: PresentationSurface, from: ResolvedFrom): ResolvedAppearance {
  const aspect = aspectById(x.choice.appearance) as Aspect;
  const finish = x.choice.finish ?? aspect.defaultFinish;
  const grain = x.choice.grain ?? defaultGrain(surface);
  return { aspect, finish, grain, from, key: appearanceKey(aspect, finish, grain) };
}

function lookup(ix: SchemeIndex, surface: PresentationSurface, moduleId: string | null, group: PresentationGroup | null): ResolvedAppearance | null {
  const m = moduleId !== null ? ix.get(surface, `module:${moduleId}`) : undefined;
  if (m) return toResolved(m, surface, 'module');
  const g = group ? ix.get(surface, `group:${group}`) : undefined;
  if (g) return toResolved(g, surface, 'group');
  const all = ix.get(surface, 'all');
  return all ? toResolved(all, surface, 'all') : null;
}

/** Aspect résolu, ou `null` = rendu neutre (P3b1). Sol et murs : `moduleId` et `group` nuls. */
export function resolveAppearance(ix: SchemeIndex, surface: PresentationSurface, moduleId: string | null, group: PresentationGroup | null): ResolvedAppearance | null {
  const own = lookup(ix, surface, moduleId, group);
  if (own || (surface !== 'carcass' && surface !== 'plinth')) return own;
  const front = lookup(ix, 'fronts', moduleId, group);
  if (!front || !front.aspect.surfaces.includes(surface)) return null;
  return { ...front, from: 'inherited', grain: front.grain };
}

/** Libellé lisible : « Aspect chêne clair, mat, veinage vertical ». */
export function describeAppearance(r: ResolvedAppearance, surface: PresentationSurface): string {
  const parts = [r.aspect.label, FINISH_LABELS[r.finish]];
  if (r.aspect.grain) parts.push(surface === 'worktop' ? (r.grain === 'horizontal' ? 'veinage dans la longueur' : 'veinage dans la profondeur') : `veinage ${r.grain}`);
  return parts.join(', ');
}

export const SURFACE_LABELS: Readonly<Record<PresentationSurface, string>> = {
  fronts: 'Façades', carcass: 'Caissons', worktop: 'Plan de travail', splashback: 'Crédence', plinth: 'Socles', handles: 'Poignées', floor: 'Sol', walls: 'Murs',
};
export const GROUP_LABELS: Readonly<Record<PresentationGroup, string>> = { base: 'Bas', wall: 'Hauts', tall: 'Colonnes', island: 'Îlot' };
export const FROM_LABELS: Readonly<Record<ResolvedFrom, string>> = { module: 'ce meuble', group: 'groupe', all: 'toute la cuisine', inherited: 'comme les façades' };
