/**
 * Opérations d'édition du Studio (PRD S05), pures et testables : ajouter, déplacer, pivoter, changer de variante,
 * redimensionner, supprimer un module ; débord du plan de travail. Aucune opération ne touche aux murs, ouvertures
 * ou éléments fixes. Toute position est arrondie au mm, toute rotation au centième de degré (contrat du modèle).
 */
import type { CompositionId, HandleSystem, PlacedModule, ProjectContent } from '@kitchenos/domain';
import { known, LIMITS, provenance, unknown } from '@kitchenos/domain';
import type { Catalog, CatalogVariant } from '@kitchenos/catalog';
import { checkComposition, compositionPolicy, frontFromComposition, GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { Vec2, WallFrame } from '@kitchenos/geometry';
import { rigid, sub, vec } from '@kitchenos/geometry';
import { localToRoom, placeOnWall, wallCandidates } from '@kitchenos/layout';

export type Edit = { readonly ok: true; readonly content: ProjectContent; readonly id?: string } | { readonly ok: false; readonly error: string };

const normRot = (r: number): number => {
  const x = Math.round((((r % 360) + 360) % 360) * 100) / 100;
  return x >= 360 ? 0 : x + 0;
};

/** Plus petit identifiant `mod-N` libre. O(n). */
export function nextModuleId(c: ProjectContent): string {
  const taken = new Set(c.layout.modules.map((m) => m.id));
  let n = 1;
  while (taken.has(`mod-${n}`)) n++;
  return `mod-${n}`;
}

const withModules = (c: ProjectContent, modules: readonly PlacedModule[]): ProjectContent => ({ ...c, layout: { ...c.layout, modules } });

/** Ajoute une variante contre un mur à l'abscisse donnée (entier mm, module entièrement sur le mur). */
export function addOnWall(c: ProjectContent, frames: readonly (WallFrame | null)[], variantId: string, wallIndex: number, offsetMm: number, at: string, catalog: Catalog = GENERIC_CATALOG): Edit {
  const v = variantById(catalog, variantId);
  if (!v) return { ok: false, error: 'Variante absente du catalogue.' };
  const f = frames[wallIndex];
  if (!f) return { ok: false, error: 'Mur non traçable : complétez le relevé.' };
  if (!Number.isInteger(offsetMm) || offsetMm < 0) return { ok: false, error: 'Abscisse : entier en mm, positif ou nul.' };
  if (offsetMm + v.widthMm > Math.round(f.lengthMm)) return { ok: false, error: `Le module (${v.widthMm} mm) dépasse la longueur du mur.` };
  const id = nextModuleId(c);
  const m = moduleFromVariant({ catalog, variant: v, id, at, placement: placeOnWall(f, offsetMm, 0, v.widthMm) });
  return { ok: true, content: withModules(c, [...c.layout.modules, m]), id };
}

/** Ajoute une variante à une position libre (îlot, ou dépôt hors mur). */
export function addFree(c: ProjectContent, variantId: string, centre: Vec2, rotationDeg: number, at: string, catalog: Catalog = GENERIC_CATALOG): Edit {
  const v = variantById(catalog, variantId);
  if (!v) return { ok: false, error: 'Variante absente du catalogue.' };
  const id = nextModuleId(c);
  const rot = normRot(rotationDeg);
  const o = sub(centre, rigid(vec(v.widthMm / 2, v.depthMm / 2), rot, vec(0, 0)));
  const m = moduleFromVariant({ catalog, variant: v, id, at, placement: { xMm: Math.round(o.x) + 0, yMm: Math.round(o.y) + 0, rotationDeg: rot } });
  return { ok: true, content: withModules(c, [...c.layout.modules, m]), id };
}

type Pose = Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg'>;
type Dims = Pick<PlacedModule, 'widthMm' | 'depthMm' | 'heightMm' | 'elevationMm'>;

function patch(c: ProjectContent, id: string, fn: (m: PlacedModule) => PlacedModule | string): Edit {
  const i = c.layout.modules.findIndex((m) => m.id === id);
  if (i < 0) return { ok: false, error: 'Module introuvable.' };
  const r = fn(c.layout.modules[i]!);
  if (typeof r === 'string') return { ok: false, error: r };
  const mods = [...c.layout.modules];
  mods[i] = r;
  return { ok: true, content: withModules(c, mods), id };
}

/** Pose explicite (inspecteur, clavier, glisser). */
export function setPose(c: ProjectContent, id: string, pose: Partial<Pose>): Edit {
  return patch(c, id, (m) => {
    const x = pose.xMm ?? m.xMm;
    const y = pose.yMm ?? m.yMm;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > LIMITS.maxLengthMm || Math.abs(y) > LIMITS.maxLengthMm) return 'Position hors limites.';
    return { ...m, xMm: Math.round(x) + 0, yMm: Math.round(y) + 0, rotationDeg: normRot(pose.rotationDeg ?? m.rotationDeg) };
  });
}

export const nudge = (c: ProjectContent, id: string, dx: number, dy: number): Edit => {
  const m = c.layout.modules.find((x) => x.id === id);
  return m ? setPose(c, id, { xMm: m.xMm + Math.round(dx), yMm: m.yMm + Math.round(dy) }) : { ok: false, error: 'Module introuvable.' };
};

/** Pivote autour du centre de l'emprise (le module ne « saute » pas). */
export function rotate(c: ProjectContent, id: string, deltaDeg: number): Edit {
  return patch(c, id, (m) => {
    const centre = localToRoom(m, vec(m.widthMm / 2, m.depthMm / 2));
    const rot = normRot(m.rotationDeg + deltaDeg);
    const o = sub(centre, rigid(vec(m.widthMm / 2, m.depthMm / 2), rot, vec(0, 0)));
    return { ...m, xMm: Math.round(o.x) + 0, yMm: Math.round(o.y) + 0, rotationDeg: rot };
  });
}

/** Cotes modifiées à la main : acceptées (entiers > 0), signalées « à valider » par la règle R-LAY-009. */
export function setDims(c: ProjectContent, id: string, dims: Partial<Dims>): Edit {
  return patch(c, id, (m) => {
    const next = { widthMm: dims.widthMm ?? m.widthMm, depthMm: dims.depthMm ?? m.depthMm, heightMm: dims.heightMm ?? m.heightMm, elevationMm: dims.elevationMm ?? m.elevationMm };
    for (const [k, v] of Object.entries(next)) {
      const min = k === 'elevationMm' ? 0 : 1;
      if (!Number.isInteger(v) || v < min || v > LIMITS.maxHeightMm) return `${k} : entier en mm attendu (${min} à ${LIMITS.maxHeightMm}).`;
    }
    const spanToMm = Math.min(m.front.spanToMm, next.widthMm);
    const front = { ...m.front, spanFromMm: Math.min(m.front.spanFromMm, spanToMm - 1), spanToMm };
    // Composition choisie : débattement re-dérivé de la nouvelle portée (jamais conservé faux) ; une composition
    // devenue hors plage reste choisie et R-LAY-013 la signale (aucune suppression silencieuse).
    // Une composition n'existe que sur une portée complète (compositionTarget) : la portée suit la largeur.
    const comp = m.front.composition;
    if (!comp) return { ...m, ...next, front };
    const full = { ...m.front, spanFromMm: 0, spanToMm: next.widthMm };
    return { ...m, ...next, front: frontFromComposition({ widthMm: next.widthMm, front: full }, comp.id, m.front.clearanceMm.provenance.enteredAt) };
  });
}

/**
 * Composition générique de façade (D-R11-52) : constructif, passe par le modèle canonique. `null` rend la façade de
 * la variante (ou « non renseignée »). Combinaison incompatible → refus motivé, jamais d'ajustement.
 */
export function setFrontComposition(c: ProjectContent, id: string, compositionId: CompositionId | null, at: string, catalog: Catalog = GENERIC_CATALOG): Edit {
  return patch(c, id, (m) => {
    if (compositionId === null) {
      if (!m.front.composition) return 'Aucune composition choisie sur ce module.';
      const v = m.catalogRef ? variantById(catalog, m.catalogRef.variantId) : null;
      if (v) {
        const base = moduleFromVariant({ catalog, variant: v, id: m.id, at, placement: { xMm: m.xMm, yMm: m.yMm, rotationDeg: m.rotationDeg } });
        if (v.widthMm === m.widthMm) return { ...m, front: base.front };
      }
      const { composition: _c, ...front } = m.front;
      return { ...m, front };
    }
    const check = checkComposition(m, compositionId, compositionPolicy().policy);
    if (!check.ok) return check.reason;
    return { ...m, front: frontFromComposition(m, compositionId, at) };
  });
}

/** Système de prise (constructif, D-R11-54) ; null = non renseigné (convention d'affichage barre, H-43). */
export function setFrontSystem(c: ProjectContent, handle: HandleSystem | null): ProjectContent {
  const { frontSystem: _f, ...layout } = c.layout;
  return { ...c, layout: handle === null ? layout : { ...layout, frontSystem: { handle, source: 'user_generic' } } };
}

/** Change la variante en conservant l'identifiant et la position du module. */
export function changeVariant(c: ProjectContent, id: string, variantId: string, at: string, catalog: Catalog = GENERIC_CATALOG): Edit {
  const v: CatalogVariant | null = variantById(catalog, variantId);
  if (!v) return { ok: false, error: 'Variante absente du catalogue.' };
  return patch(c, id, (m) => ({ ...moduleFromVariant({ catalog, variant: v, id: m.id, at, placement: { xMm: m.xMm, yMm: m.yMm, rotationDeg: m.rotationDeg } }), state: m.state }));
}

export function removeModule(c: ProjectContent, id: string): Edit {
  if (!c.layout.modules.some((m) => m.id === id)) return { ok: false, error: 'Module introuvable.' };
  return { ok: true, content: withModules(c, c.layout.modules.filter((m) => m.id !== id)) };
}

/** Débord du plan de travail : null = inconnu (passages non certifiés, M03-03). */
export function setOverhang(c: ProjectContent, value: number | null, at: string): ProjectContent {
  const p = provenance({ sourceType: 'user_input', enteredBy: 'client', enteredAt: at });
  return { ...c, layout: { ...c.layout, worktopOverhangMm: value === null ? unknown('client_does_not_know', p) : known(value, p) } };
}

/**
 * Aimantation au mur le plus proche : le dos du module se pose sur la face du mur si le centre est à moins de
 * `maxMm` de sa position adossée. Les îlots ne sont jamais aimantés. O(murs).
 */
export function snapToWall(frames: readonly (WallFrame | null)[], m: Pick<PlacedModule, 'widthMm' | 'depthMm' | 'family'>, centre: Vec2, maxMm = 200): Pose | null {
  // Délègue au calcul de candidats « mur » de @kitchenos/layout (mêmes conditions ; ex aequo : premier mur).
  const c = wallCandidates(frames, { ...m, rotationDeg: 0 }, centre, maxMm).sort((a, b) => a.distanceMm - b.distanceMm || a.order - b.order)[0];
  return c?.pose ?? null;
}

/** Centre d'emprise d'une pose. */
export const centreOf = (m: Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg' | 'widthMm' | 'depthMm'>): Vec2 => localToRoom(m, vec(m.widthMm / 2, m.depthMm / 2));

/** Pose d'un module déposé par glisser : aimanté au mur si proche, sinon position libre, cap conservé. */
export function dropPose(frames: readonly (WallFrame | null)[], m: Pick<PlacedModule, 'widthMm' | 'depthMm' | 'family' | 'rotationDeg'>, centre: Vec2): Pose {
  const s = snapToWall(frames, m, centre);
  if (s) return s;
  const o = sub(centre, rigid(vec(m.widthMm / 2, m.depthMm / 2), m.rotationDeg, vec(0, 0)));
  return { xMm: Math.round(o.x) + 0, yMm: Math.round(o.y) + 0, rotationDeg: m.rotationDeg };
}


/**
 * Modules à signaler sur le plan : un FAIL marque le module sujet ET les modules cités en preuve (un chevauchement
 * est rapporté une fois par paire, les deux modules doivent apparaître en conflit — aucune collision cachée, S05).
 * O(résultats + modules).
 */
export function flaggedModules(c: ProjectContent, results: readonly { readonly ruleId: string; readonly status: string; readonly subject: { readonly kind: string; readonly id: string }; readonly evidence: readonly string[] }[]): Map<string, 'FAIL' | 'UNKNOWN'> {
  const out = new Map<string, 'FAIL' | 'UNKNOWN'>();
  const ids = c.layout.modules.map((m) => m.id);
  const mark = (id: string, s: 'FAIL' | 'UNKNOWN') => {
    if (s === 'FAIL' || !out.has(id)) out.set(id, s);
  };
  for (const r of results) {
    if (!r.ruleId.startsWith('R-LAY-') || (r.status !== 'FAIL' && r.status !== 'UNKNOWN')) continue;
    const s = r.status;
    if (r.subject.kind === 'module') mark(r.subject.id, s);
    if (s !== 'FAIL') continue;
    for (const e of r.evidence) {
      const k = /^layout\.modules\[(\d+)\]/.exec(e);
      const id = k ? ids[Number(k[1])] : undefined;
      if (id) mark(id, s);
    }
  }
  return out;
}
