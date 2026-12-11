/**
 * Couche 1 bis de la vue 3D : PIÈCES paramétriques universelles d'un module (P3b1). Pure, sans three ni référence
 * fabricant. Chaque module de la scène canonique est décomposé en pièces typées — caisson, socle, portes, tiroirs,
 * coulissants, façades d'appareil, poignées, gorge, plan de travail, crédence, équipements — rangées DANS son enveloppe
 * canonique (emprise × [élévation ; élévation + hauteur]).
 *
 * Sources, par ordre (jamais l'inverse) :
 *   1. modèle canonique : enveloppe, famille, `frontKind`, `frontSpan`, `hasWorktop`, étiquettes ;
 *   2. catalogue universel : `FamilyComposition` (nombre de portes, tiroirs, coulissants) — null = inconnu ;
 *   3. conventions d'affichage (`DISPLAY`, hypothèses H-40 à H-42) : socle, épaisseur de façade, joints, épaisseur du plan ;
 *   4. style (`PartStyle`, H-43 / H-44) : poignée, gorge, crédence — intention esthétique, hors géométrie métier.
 * P3b2a (D-R11-52 / D-R11-54) : une COMPOSITION GÉNÉRIQUE choisie par l'utilisateur (`frontComposition`, canonique,
 * provenance `user_generic`) prime sur le catalogue ; le système de prise (`scene.frontSystem`) donne le style par
 * défaut, l'URL de recette (`?poignee3d=`) garde la priorité. Ni l'un ni l'autre n'entre dans `geometryHash`.
 *
 * Invariants (tests `parts.test.ts`) :
 *   - toute pièce reste dans l'enveloppe, sauf la poignée (saillie ≤ 35 mm) et le plan, les équipements posés et la
 *     crédence (au-dessus de l'enveloppe, sur l'emprise) ;
 *   - le style ne change ni la scène, ni `geometryHash`, ni la nomenclature, ni la W0 : il n'est lu qu'ici ;
 *   - composition inconnue → une seule façade sans poignée et une note lisible, jamais un nombre de tiroirs supposé ;
 *   - charnière des portes de meubles absente du modèle (PRD-G3-04) → poignées centrées horizontales ou boutons centrés :
 *     aucun côté d'ouverture suggéré.
 *
 * Dimensionnel réel (hauteur de socle, épaisseur du plan, débord, joues, nombre de tiroirs, systèmes sans poignée
 * 761 / 798) : jamais un réglage de style — moteur canonique (BR-HEIGHTS-PLINTH, BR-DIM-USAGE, R12 en attente).
 *
 * Repère local d'une pièce : x le long de la largeur [0 ; w], y en profondeur (0 = dos, d = face avant), z depuis le
 * dessous du module [0 ; h]. Complexité : O(n log n + p) pour n modules et p pièces.
 */
import type { Vec2 } from '@kitchenos/geometry';
import { vec } from '@kitchenos/geometry';
import type { CompositionId, HandleSystem } from '@kitchenos/domain';
import { COMPOSITION_ROWS } from '@kitchenos/domain';
import type { FamilyComposition } from '@kitchenos/catalog';
import { familyOfGeneric, GENERIC_CATALOG, GENERIC_PROPORTIONS_NOTE, ROW_WEIGHT, variantById } from '@kitchenos/catalog';
import type { Scene, SceneModule } from '@kitchenos/layout';
import { localToRoom, planSymbols, roomToLocal } from '@kitchenos/layout';
import type { Geometry3D, Prism, SurfaceSlot, Trace, Vec3 } from './geometry';
import { boundsOf, sceneGeometry3d } from './geometry';

export const PARTS_FORMAT = 'kitchenos.parts/1' as const;

/** Conventions d'AFFICHAGE (jamais des données du projet, jamais exportées) : H-40 socle, H-41 façades, H-42 plan. */
export const DISPLAY = Object.freeze({
  plinthMm: 100,
  plinthRecessMm: 50,
  frontThicknessMm: 19,
  jointMm: 3,
  worktopMm: 30,
  splashbackMm: 3,
  basinMm: 2,
  hobGlassMm: 4,
  hobMarginMm: 30,
});

/** Style des poignées et gorges (H-43, intention esthétique) : barre saillie ≤ 35 mm, boutons et profils. */
export const HANDLE = Object.freeze({
  barLengthMm: 128,
  barSectionMm: 12,
  projectionMm: 30,
  knobMm: 25,
  edgeMm: 40,
  profileMm: 20,
  gorgeMm: 40,
  gorgeRecessMm: 12,
  /** Hauteur de prise (depuis le sol) d'une porte de colonne : convention d'affichage, non une règle d'ergonomie. */
  tallGripZMm: 1050,
});
export const MAX_PROJECTION_MM = 35;

export type HandleStyle = 'none' | 'bar' | 'knob' | 'profile';
export interface PartStyle {
  readonly handle: HandleStyle;
  /** Intention « sans poignée, à gorge » : dessinée DANS l'enveloppe ; cotes réelles avec le concepteur. */
  readonly gorge: boolean;
  /** Crédence entre le plan et un meuble haut adossé au même mur (jamais au-dessus d'une baie). */
  readonly splashback: boolean;
}
export const DEFAULT_PART_STYLE: PartStyle = Object.freeze({ handle: 'bar', gorge: false, splashback: true });
export const HANDLE_STYLES: readonly HandleStyle[] = ['none', 'bar', 'knob', 'profile'];

export type PartKind =
  | 'carcass' | 'plinth' | 'door' | 'drawer' | 'pullout' | 'front' | 'appliance_front' | 'filler_front'
  | 'handle' | 'gorge' | 'worktop' | 'splashback' | 'basin' | 'hob' | 'hood';
export type PartProvenance = 'canonical' | 'catalogue' | 'user_generic' | 'display_convention' | 'style';
/** Sens du fil / repère de texture (axe local) : façades selon la hauteur, plan et socle selon la longueur. */
export type Grain = 'x' | 'z' | 'none';
/** Hors enveloppe autorisé : saillie de poignée, ou pose au-dessus (plan, équipement, crédence) sur l'emprise. */
export type Outside = 'none' | 'projection' | 'above';

export interface Box3 { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly z0: number; readonly z1: number }

export interface Part {
  readonly id: string;
  readonly moduleId: string;
  readonly kind: PartKind;
  readonly slot: SurfaceSlot;
  readonly box: Box3;
  readonly grain: Grain;
  readonly provenance: PartProvenance;
  readonly outside: Outside;
}

/** `generic` : composition générique choisie par l'utilisateur (proportions non documentées, à valider). */
export type CompositionStatus = 'known' | 'generic' | 'unknown' | 'not_applicable';

export interface ModuleParts {
  readonly moduleId: string;
  readonly parts: readonly Part[];
  readonly composition: CompositionStatus;
  /** Notes lisibles, jamais silencieuses (composition inconnue, poignées masquées par la gorge…). */
  readonly notes: readonly string[];
  /** Cercles des symboles 2D (bonde, foyers), repère pièce, posés à `traceZ` (mm depuis le sol). */
  readonly circles: readonly { readonly c: Vec2; readonly r: number }[];
  readonly traceZ: number;
}

export const NOTE_COMPOSITION = 'Composition de façade non renseignée : à préciser avec votre concepteur';
export const NOTE_APPLIANCE = 'Composition de l’appareil non renseignée (position, portes) : à préciser avec votre concepteur';
export const NOTE_GORGE = 'Gorge choisie : poignées non dessinées ; cotes réelles du système sans poignée avec votre concepteur';
export const NOTE_GENERIC = GENERIC_PROPORTIONS_NOTE;

/** Composition du catalogue universel (variante générique), null si inconnue ou variante absente. */
export function catalogComposition(m: Pick<SceneModule, 'variantId'>): FamilyComposition | null {
  const v = m.variantId ? variantById(GENERIC_CATALOG, m.variantId) : null;
  return v ? familyOfGeneric(v).composition : null;
}

interface Row { readonly kind: 'door' | 'drawer' | 'pullout'; readonly weight: number; readonly leaves: number }

/** Rangées de façades, de haut en bas (tiroirs, coulissants, puis zone de portes) ; null = composition inconnue. */
export function frontRows(kind: SceneModule['frontKind'], c: FamilyComposition | null): readonly Row[] | null {
  if (kind !== 'door' && kind !== 'drawers') return null;
  if (!c || c.visibleDrawerCount === null || c.visiblePulloutCount === null) return null;
  const doors = kind === 'door' ? c.doorCount : (c.doorCount ?? 0);
  if (doors === null) return null;
  const rows: Row[] = [];
  for (let i = 0; i < c.visibleDrawerCount; i++) rows.push({ kind: 'drawer', weight: 1, leaves: 1 });
  for (let i = 0; i < c.visiblePulloutCount; i++) rows.push({ kind: 'pullout', weight: 2, leaves: 1 });
  if (doors > 0) rows.push({ kind: 'door', weight: 3, leaves: doors });
  return rows.length ? rows : null;
}

/** Rangées d'une composition générique (table du domaine, poids d'affichage H-44) : même source que la 2D et la W0. */
export function compositionRows(id: CompositionId): readonly Row[] {
  return COMPOSITION_ROWS[id].map((r) => ({ kind: r.kind, weight: ROW_WEIGHT[r.kind], leaves: r.leaves }));
}

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 => ({ x0, x1, y0, y1, z0, z1 });

/** Pièces d'un module, sans voisinage (la crédence se calcule à l'échelle de la scène). O(pièces). */
export function moduleParts(
  m: SceneModule,
  style: PartStyle = DEFAULT_PART_STYLE,
  opts: { readonly composition?: FamilyComposition | null } = {},
): ModuleParts {
  const w = m.widthMm, d = m.depthMm, h = m.heightMm;
  const D = DISPLAY;
  const tags = new Set(m.tags);
  const parts: Part[] = [];
  const notes: string[] = [];
  // Identifiant STABLE (indépendant du style et de l'ordre d'émission) : clé de surcharge de matière en P3b2.
  const push = (key: string, kind: PartKind, slot: SurfaceSlot, b: Box3, grain: Grain, provenance: PartProvenance, outside: Outside = 'none') =>
    parts.push({ id: `${m.id}#${key}`, moduleId: m.id, kind, slot, box: b, grain, provenance, outside });

  const onFloor = m.elevationMm === 0;
  const plinth = onFloor && h > 2 * D.plinthMm && !tags.has('hood') ? D.plinthMm : 0;
  if (plinth > 0) push('plinth', 'plinth', 'plinth', box(0, w, 0, Math.max(0, d - D.plinthRecessMm), 0, plinth), 'x', 'display_convention');

  let composition: CompositionStatus = 'not_applicable';
  if (tags.has('hood')) {
    push('hood', 'hood', 'inox', box(0, w, 0, d, 0, h), 'x', 'canonical');
  } else if (tags.has('filler')) {
    push('filler', 'filler_front', 'fronts', box(0, w, 0, d, plinth, h), 'z', 'canonical');
  } else {
    const from = Math.max(0, m.frontSpan.fromMm);
    const to = Math.min(w, m.frontSpan.toMm);
    const fronted = (m.frontKind === 'door' || m.frontKind === 'drawers' || m.frontKind === 'appliance_door') && to > from && d > D.frontThicknessMm;
    const fy0 = d - D.frontThicknessMm;
    const gorge = fronted && style.gorge && m.hasWorktop && h - plinth > 3 * HANDLE.gorgeMm;
    const zTop = gorge ? h - HANDLE.gorgeMm : h;
    push('carcass', 'carcass', 'carcass', box(0, w, 0, fronted ? fy0 : d, plinth, zTop), 'z', 'canonical');
    if (fronted) {
      const j = D.jointMm;
      if (gorge) {
        // Gorge : caisson en retrait sous le plan, profil sombre devant ; le tout reste dans l'enveloppe.
        const gy = fy0 - HANDLE.gorgeRecessMm;
        push('carcass-gorge', 'carcass', 'carcass', box(0, w, 0, gy, zTop, h), 'z', 'canonical');
        push('gorge', 'gorge', 'handles', box(from, to, gy, d - HANDLE.gorgeRecessMm, zTop, h), 'x', 'style');
        if (style.handle !== 'none') notes.push(NOTE_GORGE);
      }
      const handle: HandleStyle = gorge ? 'none' : style.handle;
      const leaf = (key: string, kind: PartKind, x0: number, x1: number, z0: number, z1: number, grip: boolean, provenance: PartProvenance) => {
        const lx0 = x0 + j / 2, lx1 = x1 - j / 2;
        let lz0 = z0 + j / 2;
        let lz1 = z1 - j / 2;
        if (!(lx1 > lx0) || !(lz1 > lz0)) return;
        if (grip && handle === 'profile' && lz1 - lz0 > 2 * HANDLE.profileMm) {
          // Profil de prise sur le bord qu'on saisit : bas pour un meuble haut, haut sinon.
          const P = HANDLE.profileMm;
          if (m.family === 'wall') { push(`${key}-profile`, 'handle', 'handles', box(lx0, lx1, fy0, d, lz0, lz0 + P), 'x', 'style'); lz0 += P; }
          else { push(`${key}-profile`, 'handle', 'handles', box(lx0, lx1, fy0, d, lz1 - P, lz1), 'x', 'style'); lz1 -= P; }
        }
        push(key, kind, 'fronts', box(lx0, lx1, fy0, d, lz0, lz1), 'z', provenance);
        if (grip && (handle === 'bar' || handle === 'knob')) gripOn(key, lx0, lx1, lz0, lz1);
      };
      const gripOn = (key: string, lx0: number, lx1: number, lz0: number, lz1: number) => {
        const H = HANDLE;
        const lh = lz1 - lz0;
        const tallGrip = m.family === 'tall' && lh > 900;
        let zc = m.family === 'wall' ? lz0 + H.edgeMm : tallGrip ? H.tallGripZMm - m.elevationMm : lz1 - H.edgeMm;
        if (lh < 2 * H.edgeMm) zc = (lz0 + lz1) / 2;
        zc = Math.min(Math.max(zc, lz0 + H.barSectionMm), lz1 - H.barSectionMm);
        const xc = (lx0 + lx1) / 2;
        const s = handle === 'knob' ? H.knobMm : H.barSectionMm;
        if (handle === 'knob') {
          push(`${key}-knob`, 'handle', 'handles', box(xc - s / 2, xc + s / 2, d, d + H.knobMm, zc - s / 2, zc + s / 2), 'none', 'style', 'projection');
          return;
        }
        const len = Math.min(H.barLengthMm, lx1 - lx0 - 2 * H.edgeMm);
        if (!(len > 2 * s)) return;
        const p = H.projectionMm;
        push(`${key}-bar`, 'handle', 'handles', box(xc - len / 2, xc + len / 2, d + p - s, d + p, zc - s / 2, zc + s / 2), 'x', 'style', 'projection');
        [xc - len / 2, xc + len / 2 - s].forEach((x, k) => push(`${key}-post${k}`, 'handle', 'handles', box(x, x + s, d, d + p - s, zc - s / 2, zc + s / 2), 'none', 'style', 'projection'));
      };
      if (m.frontKind === 'appliance_door') {
        const integrated = tags.has('dishwasher');
        composition = integrated ? 'known' : 'unknown';
        if (!integrated) notes.push(NOTE_APPLIANCE);
        leaf('appliance', 'appliance_front', from, to, plinth, zTop, integrated, 'canonical');
      } else {
        // Composition générique choisie (canonique) > catalogue universel > inconnue (aucune rangée inventée).
        const generic = m.frontComposition !== undefined && opts.composition === undefined;
        const rows = generic ? compositionRows(m.frontComposition!) : frontRows(m.frontKind, opts.composition !== undefined ? opts.composition : catalogComposition(m));
        const rowProvenance: PartProvenance = generic ? 'user_generic' : 'catalogue';
        if (!rows) {
          composition = 'unknown';
          notes.push(NOTE_COMPOSITION);
          leaf('front', 'front', from, to, plinth, zTop, false, 'canonical');
        } else {
          composition = generic ? 'generic' : 'known';
          if (generic) notes.push(NOTE_GENERIC);
          const total = rows.reduce((s, r) => s + r.weight, 0);
          const zh = zTop - plinth;
          let acc = 0;
          rows.forEach((r, ri) => {
            // De haut en bas : bornes de rangée sur la zone brute, puis retrait d'un demi-joint de chaque côté.
            const z1 = zTop - (acc / total) * zh;
            acc += r.weight;
            const z0 = zTop - (acc / total) * zh;
            const lw = (to - from) / r.leaves;
            for (let k = 0; k < r.leaves; k++) leaf(`${r.kind}-r${ri}-l${k}`, r.kind, from + k * lw, from + (k + 1) * lw, z0, z1, true, rowProvenance);
          });
        }
      }
    }
  }

  // Plan de travail : présence canonique, épaisseur d'affichage, sans débord (débord non transporté par la scène).
  let top = h;
  if (m.hasWorktop) {
    push('worktop', 'worktop', 'worktop', box(0, w, 0, d, h, h + D.worktopMm), 'x', 'display_convention', 'above');
    top = h + D.worktopMm;
  }
  // Équipements : mêmes primitives que le symbole 2D (`planSymbols`, mêmes étiquettes).
  const circles: { c: Vec2; r: number }[] = [];
  let traceZ = top;
  const sym = planSymbols(m).primitives;
  const local = (p: Vec2) => roomToLocal(m, p);
  if (tags.has('sink')) {
    const poly = sym.find((p) => p.kind === 'poly');
    if (poly && poly.kind === 'poly') {
      const b = bbox(poly.pts.map(local));
      push('basin', 'basin', 'inox', box(b.x0, b.x1, b.y0, b.y1, top, top + D.basinMm), 'x', 'canonical', 'above');
      traceZ = Math.max(traceZ, top + D.basinMm);
    }
  }
  const rings = sym.filter((p): p is Extract<typeof p, { kind: 'circle' }> => p.kind === 'circle');
  if (tags.has('hob') && rings.length) {
    const pts = rings.flatMap((r) => { const c = local(r.c); return [vec(c.x - r.r, c.y - r.r), vec(c.x + r.r, c.y + r.r)]; });
    const b = bbox(pts);
    const g = D.hobMarginMm;
    push('hob', 'hob', 'glass', box(Math.max(0, b.x0 - g), Math.min(w, b.x1 + g), Math.max(0, b.y0 - g), Math.min(d, b.y1 + g), top, top + D.hobGlassMm), 'none', 'canonical', 'above');
    traceZ = Math.max(traceZ, top + D.hobGlassMm);
  }
  for (const r of rings) circles.push({ c: r.c, r: r.r });
  return { moduleId: m.id, parts, composition, notes, circles, traceZ: m.zMin + traceZ + 0.5 };
}

function bbox(pts: readonly Vec2[]): { x0: number; x1: number; y0: number; y1: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x0, x1, y0, y1 };
}

const rotKey = (deg: number) => Math.round((((deg % 360) + 360) % 360) * 100) % 36000;

/**
 * Crédences : entre le dessus du plan d'un module bas et le dessous d'un module haut adossé à la MÊME ligne de mur
 * (même orientation, dos alignés à 1 mm), sur leur recouvrement le long du mur. Sans meuble haut au-dessus : aucune
 * crédence (hauteur inconnue, baie possible). Regroupement par (orientation, ligne de dos) : O(n log n + sorties).
 */
export function splashbacks(scene: Scene, style: PartStyle = DEFAULT_PART_STYLE): Map<string, Part[]> {
  const out = new Map<string, Part[]>();
  if (!style.splashback) return out;
  const groups = new Map<string, SceneModule[]>();
  const lineOf = (m: SceneModule) => {
    // Distance signée de la ligne de dos à l'origine, le long de la normale vers la pièce (y local).
    const o = localToRoom(m, vec(0, 0));
    const ny = localToRoom(m, vec(0, 1));
    return (ny.x - o.x) * o.x + (ny.y - o.y) * o.y;
  };
  const uppers = scene.modules.filter((u) => u.zMin > 0);
  for (const u of uppers) {
    const k = `${rotKey(u.rotationDeg)}|${Math.round(lineOf(u))}`;
    groups.set(k, [...(groups.get(k) ?? []), u]);
  }
  for (const m of scene.modules) {
    if (!m.hasWorktop) continue;
    const top = m.heightMm + DISPLAY.worktopMm;
    const c = Math.round(lineOf(m));
    const cands = [c - 1, c, c + 1].flatMap((x) => groups.get(`${rotKey(m.rotationDeg)}|${x}`) ?? []);
    for (const u of cands) {
      const a = roomToLocal(m, localToRoom(u, vec(0, 0)));
      const b = roomToLocal(m, localToRoom(u, vec(u.widthMm, 0)));
      if (Math.abs(a.y) > 1 || Math.abs(b.y) > 1) continue;
      const x0 = Math.max(0, Math.min(a.x, b.x)), x1 = Math.min(m.widthMm, Math.max(a.x, b.x));
      const z1 = u.zMin - m.zMin;
      if (!(x1 - x0 > 1) || !(z1 > top)) continue;
      const p: Part = { id: `${m.id}#splashback-${u.id}`, moduleId: m.id, kind: 'splashback', slot: 'splashback',
        box: box(x0, x1, 0, DISPLAY.splashbackMm, top, z1), grain: 'x', provenance: 'style', outside: 'above' };
      out.set(m.id, [...(out.get(m.id) ?? []), p]);
    }
  }
  return out;
}

/** Pièces de toute la scène (ordre des modules), crédences comprises. */
export function sceneParts(scene: Scene, style: PartStyle = DEFAULT_PART_STYLE): ModuleParts[] {
  const splash = splashbacks(scene, style);
  return scene.modules.map((m) => {
    const mp = moduleParts(m, style);
    const s = splash.get(m.id);
    return s ? { ...mp, parts: [...mp.parts, ...s] } : mp;
  });
}

/** Boîte locale → prisme repère pièce (sommets CCW : transformation rigide sans symétrie). */
export function partPrism(m: SceneModule, p: Part): Prism {
  const b = p.box;
  const poly = [vec(b.x0, b.y0), vec(b.x1, b.y0), vec(b.x1, b.y1), vec(b.x0, b.y1)].map((q) => localToRoom(m, q));
  return { kind: 'prism', id: p.id, ownerId: m.id, ownerKind: 'module', slot: p.slot, polygon: poly, z0: m.zMin + b.z0, z1: m.zMin + b.z1 };
}

const CIRCLE_STEPS = 24;
const at = (p: Vec2, z: number): Vec3 => ({ x: p.x, y: p.y, z });

/**
 * Géométrie de RENDU détaillée : celle de `sceneGeometry3d` (murs, sol, ouvertures, obstacles inchangés) où chaque
 * enveloppe de module est remplacée par ses pièces. L'enveloppe canonique reste la référence de vérification
 * (emprises, IoU, sélection, cadrage) : cette géométrie n'est qu'une représentation.
 */
export function detailedGeometry(scene: Scene, style: PartStyle = DEFAULT_PART_STYLE): { readonly geometry: Geometry3D; readonly parts: readonly ModuleParts[] } {
  const base = sceneGeometry3d(scene);
  const prisms = base.prisms.filter((p) => p.ownerKind !== 'module');
  const facets = base.facets.filter((f) => f.ownerKind !== 'module');
  const moduleIds = new Set(scene.modules.map((m) => m.id));
  const traces: Trace[] = base.traces.filter((t) => !moduleIds.has(t.ownerId));
  const parts = sceneParts(scene, style);
  scene.modules.forEach((m, i) => {
    const mp = parts[i]!;
    for (const p of mp.parts) prisms.push(partPrism(m, p));
    const segs: (readonly [Vec3, Vec3])[] = [];
    for (const { c, r } of mp.circles) {
      for (let k = 0; k < CIRCLE_STEPS; k++) {
        const t0 = (k / CIRCLE_STEPS) * 2 * Math.PI, t1 = ((k + 1) / CIRCLE_STEPS) * 2 * Math.PI;
        segs.push([at(vec(c.x + r * Math.cos(t0), c.y + r * Math.sin(t0)), mp.traceZ), at(vec(c.x + r * Math.cos(t1), c.y + r * Math.sin(t1)), mp.traceZ)]);
      }
    }
    if (segs.length) traces.push({ id: `${m.id}#symbol`, ownerId: m.id, segments: segs });
  });
  return { geometry: { ...base, prisms, facets, traces, bounds: boundsOf(prisms, facets) }, parts };
}

/** Empreinte des pièces (JSON) : prouve qu'un changement de style ne touche ni la scène ni la géométrie métier. */
export function partsKey(parts: readonly ModuleParts[]): string {
  return JSON.stringify({ f: PARTS_FORMAT, p: parts });
}

/**
 * Style d'affichage du système de prise CHOISI (`layout.frontSystem`, canonique, D-R11-54) ; absent = convention
 * barre (H-43). `push` (sans poignée apparente) → aucune poignée ; `gorge` → gorge sous plan, aucune poignée.
 */
export function styleFromSystem(system: HandleSystem | undefined): PartStyle {
  switch (system) {
    case 'knob': return { ...DEFAULT_PART_STYLE, handle: 'knob' };
    case 'profile': return { ...DEFAULT_PART_STYLE, handle: 'profile' };
    case 'push': return { ...DEFAULT_PART_STYLE, handle: 'none' };
    case 'gorge': return { ...DEFAULT_PART_STYLE, handle: 'none', gorge: true };
    default: return DEFAULT_PART_STYLE;
  }
}

/** Surcharges de recette lues dans l'URL (`?poignee3d=none|bar|knob|profile&gorge3d=0|1&credence3d=0|1`) ; absentes = {}. */
export function styleOverridesFromSearch(search: string): Partial<PartStyle> {
  const q = new URLSearchParams(search);
  const out: { handle?: HandleStyle; gorge?: boolean; splashback?: boolean } = {};
  const h = HANDLE_STYLES.find((x) => x === q.get('poignee3d'));
  if (h) out.handle = h;
  const g = q.get('gorge3d');
  if (g === '0' || g === '1') out.gorge = g === '1';
  const c = q.get('credence3d');
  if (c === '0' || c === '1') out.splashback = c === '1';
  return out;
}

/** Style effectif : système choisi, puis surcharges de recette (l'URL garde la priorité). */
export function partStyleFor(system: HandleSystem | undefined, overrides: Partial<PartStyle> = {}): PartStyle {
  return { ...styleFromSystem(system), ...overrides };
}

/** Style imposé par l'URL seule (recette, captures, mesures) : `partStyleFor(undefined, …)`. */
export function styleFromSearch(search: string): PartStyle {
  return partStyleFor(undefined, styleOverridesFromSearch(search));
}
