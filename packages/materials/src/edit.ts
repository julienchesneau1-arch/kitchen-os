/**
 * Opérations PURES sur `content.presentation` (commandes `presentation.*` du Studio). Elles ne touchent qu'à la
 * présentation : jamais au relevé, à l'implantation ni à la géométrie (D-R11-54). Un choix hors bibliothèque, hors
 * surface ou hors finition est refusé avec motif et alternatives, jamais ajusté en silence.
 */
import type {
  AppearanceChoice, AssignmentScope, GrainDirection, LightMood, Presentation, PresentationAssignment, PresentationScheme, PresentationSurface,
  ProjectContent, SurfaceFinish,
} from '@kitchenos/domain';
import { GRAIN_DIRECTIONS, LIGHT_MOODS, MAX_SCHEMES, PRESENTATION_GROUPS, PRESENTATION_SURFACES, ROOM_SURFACES, SURFACE_FINISHES } from '@kitchenos/domain';
import { aspectById, aspectsFor } from './aspects';
import { presetById, PRESETS } from './presets';

export type PresentationEdit = { readonly ok: true; readonly content: ProjectContent } | { readonly ok: false; readonly error: string };

export const DEFAULT_SCHEME_NAME = 'Variante 1';
export function emptyPresentation(): Presentation {
  return { version: 1, light: 'day', active: 0, schemes: [{ name: DEFAULT_SCHEME_NAME, assign: [] }] };
}

const fail = (error: string): PresentationEdit => ({ ok: false, error });
const put = (c: ProjectContent, p: Presentation): PresentationEdit => ({ ok: true, content: { ...c, presentation: p } });
const current = (c: ProjectContent): Presentation => c.presentation ?? emptyPresentation();
const withScheme = (p: Presentation, i: number, s: PresentationScheme): Presentation => ({ ...p, schemes: p.schemes.map((x, j) => (j === i ? s : x)) });

export function isSurface(v: unknown): v is PresentationSurface {
  return (PRESENTATION_SURFACES as readonly unknown[]).includes(v);
}

/** Portée valide pour cette surface et ce projet (meuble existant, sol et murs : « all »). */
export function checkScope(c: ProjectContent, surface: PresentationSurface, scope: unknown): scope is AssignmentScope {
  if (scope === 'all') return true;
  if (typeof scope !== 'string' || (ROOM_SURFACES as readonly string[]).includes(surface)) return false;
  if (scope.startsWith('group:')) return (PRESENTATION_GROUPS as readonly string[]).includes(scope.slice(6));
  return scope.startsWith('module:') && c.layout.modules.some((m) => m.id === scope.slice(7));
}

/** Contrôle d'un choix contre la bibliothèque ; message avec alternatives en cas de refus. */
export function checkChoice(surface: PresentationSurface, choice: unknown): { ok: true; choice: AppearanceChoice } | { ok: false; error: string } {
  const o = choice !== null && typeof choice === 'object' && !Array.isArray(choice) ? (choice as Record<string, unknown>) : null;
  if (!o || typeof o.appearance !== 'string' || !Object.keys(o).every((k) => k === 'appearance' || k === 'finish' || k === 'grain')) return { ok: false, error: 'Choix {appearance, finish?, grain?} attendu.' };
  const a = aspectById(o.appearance);
  const alts = aspectsFor(surface).map((x) => x.label).join(', ');
  if (!a) return { ok: false, error: `Aspect inconnu. Aspects possibles : ${alts}.` };
  if (!a.surfaces.includes(surface)) return { ok: false, error: `${a.label} n’est pas proposé pour cette surface. Aspects possibles : ${alts}.` };
  const out: { appearance: string; finish?: SurfaceFinish; grain?: GrainDirection } = { appearance: a.id };
  if (o.finish !== undefined) {
    if (!(SURFACE_FINISHES as readonly unknown[]).includes(o.finish) || !a.finishes.includes(o.finish as SurfaceFinish)) return { ok: false, error: `Finition non proposée pour ${a.label}.` };
    out.finish = o.finish as SurfaceFinish;
  }
  if (o.grain !== undefined) {
    if (!a.grain || !(GRAIN_DIRECTIONS as readonly unknown[]).includes(o.grain)) return { ok: false, error: `${a.label} n’a pas de veinage orientable.` };
    out.grain = o.grain as GrainDirection;
  }
  return { ok: true, choice: out };
}

/** Pose (ou retire, `choice === null`) l'aspect d'une surface pour une portée, dans la variante active. */
export function setAppearance(c: ProjectContent, surface: unknown, scope: unknown, choice: unknown): PresentationEdit {
  if (!isSurface(surface)) return fail(`Surface parmi ${PRESENTATION_SURFACES.join('|')} attendue.`);
  if (!checkScope(c, surface, scope)) return fail('Portée invalide : « all », un groupe (bas, hauts, colonnes, îlot) ou un meuble existant ; sol et murs : toute la pièce.');
  const p = current(c);
  const s = p.schemes[p.active] as PresentationScheme;
  const rest = s.assign.filter((x) => !(x.surface === surface && x.scope === scope));
  if (choice === null) return put(c, withScheme(p, p.active, { ...s, assign: rest }));
  const k = checkChoice(surface, choice);
  if (!k.ok) return fail(k.error);
  const at = s.assign.findIndex((x) => x.surface === surface && x.scope === scope);
  const next: PresentationAssignment = { surface, scope, choice: k.choice };
  const assign = at < 0 ? [...s.assign, next] : s.assign.map((x, i) => (i === at ? next : x));
  return put(c, withScheme(p, p.active, { ...s, assign }));
}

/** Point de départ : remplace les affectations de la variante active (annulable). */
export function applyPreset(c: ProjectContent, presetId: unknown): PresentationEdit {
  const pr = typeof presetId === 'string' ? presetById(presetId) : undefined;
  if (!pr) return fail(`Point de départ parmi ${PRESETS.map((x) => x.label).join(', ')} attendu.`);
  const p = current(c);
  return put(c, withScheme(p, p.active, { ...(p.schemes[p.active] as PresentationScheme), assign: pr.assign }));
}

export function setLight(c: ProjectContent, light: unknown): PresentationEdit {
  if (!(LIGHT_MOODS as readonly unknown[]).includes(light)) return fail('Ambiance jour, fin de journée ou soir attendue.');
  return put(c, { ...current(c), light: light as LightMood });
}

/** Nouvelle variante : copie de la variante active, puis sélectionnée. Au plus `MAX_SCHEMES`. */
export function addScheme(c: ProjectContent): PresentationEdit {
  const p = current(c);
  if (p.schemes.length >= MAX_SCHEMES) return fail(`Au plus ${MAX_SCHEMES} variantes.`);
  const taken = new Set(p.schemes.map((s) => s.name));
  let n = p.schemes.length + 1;
  while (taken.has(`Variante ${n}`)) n++;
  const copy: PresentationScheme = { name: `Variante ${n}`, assign: (p.schemes[p.active] as PresentationScheme).assign };
  return put(c, { ...p, schemes: [...p.schemes, copy], active: p.schemes.length });
}

export function selectScheme(c: ProjectContent, index: unknown): PresentationEdit {
  const p = current(c);
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= p.schemes.length) return fail('Variante introuvable.');
  return put(c, { ...p, active: index as number });
}

export function renameScheme(c: ProjectContent, index: unknown, name: unknown): PresentationEdit {
  const p = current(c);
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= p.schemes.length) return fail('Variante introuvable.');
  const t = typeof name === 'string' ? name.trim() : '';
  if (t.length < 1 || t.length > 40) return fail('Nom de 1 à 40 caractères attendu.');
  return put(c, withScheme(p, index as number, { ...(p.schemes[index as number] as PresentationScheme), name: t }));
}

export function removeScheme(c: ProjectContent, index: unknown): PresentationEdit {
  const p = current(c);
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= p.schemes.length) return fail('Variante introuvable.');
  if (p.schemes.length === 1) return fail('Il reste au moins une variante.');
  const i = index as number;
  const active = p.active > i ? p.active - 1 : p.active === i ? Math.min(i, p.schemes.length - 2) : p.active;
  return put(c, { ...p, schemes: p.schemes.filter((_, j) => j !== i), active });
}

/**
 * Purge explicite des choix « ce meuble » des meubles absents de l'implantation (suppression, proposition assistée).
 * Renvoie le contenu inchangé (même référence) si rien n'est à purger. O(meubles + affectations).
 */
export function purgeMissingModules(c: ProjectContent): ProjectContent {
  const p = c.presentation;
  if (!p) return c;
  const ids = new Set(c.layout.modules.map((m) => m.id));
  const keep = (x: PresentationAssignment) => !x.scope.startsWith('module:') || ids.has(x.scope.slice(7));
  if (p.schemes.every((s) => s.assign.every(keep))) return c;
  return { ...c, presentation: { ...p, schemes: p.schemes.map((s) => ({ ...s, assign: s.assign.filter(keep) })) } };
}
