/**
 * Couche 1/3 de la vue 3D : GÉOMÉTRIE MÉTIER, pure (aucune dépendance à three), dérivée de la scène canonique
 * (`buildScene`) et d'elle seule. Jamais une seconde source de vérité : aucune cote saisie, aucune donnée inventée.
 *
 * Séparation stricte (Julien, 11/12, gate P3a1) :
 *   - géométrie (ce fichier) : volumes et surfaces en mm exacts, repère pièce (x, y au sol, z vers le haut) ;
 *   - apparence (`appearance.ts`) : matière par emplacement, sans effet sur la géométrie ;
 *   - décor (`decor.ts`) : objets indicatifs hors projet technique (vide en P3a2).
 *
 * Conventions de représentation (non des données du relevé, consignées D-R11-39) :
 *   - murs extrudés VERS L'EXTÉRIEUR de `WALL_DISPLAY_THICKNESS_MM` depuis la face intérieure canonique : 0 mm d'intrusion ;
 *   - ouverture à hauteur et allège connues : vrai trou (trumeaux, allège, linteau) ; sinon aucun trou inventé, un repère
 *     « à vérifier » sur la face du mur ;
 *   - hauteur sous plafond inconnue : mur en trait au sol (aucune hauteur inventée) ;
 *   - module : UNE enveloppe (emprise × [élévation ; élévation + hauteur]) ; façade et dessus de plan sont des surfaces
 *     posées SUR ses faces (épaisseurs de façade, de socle et de plan de travail non renseignées : rien n'est ajouté) ;
 *   - silhouettes d'appareils : primitives des symboles 2D (`planSymbols`, mêmes étiquettes), posées sur le dessus.
 *
 * Murs à trous : algorithme des trumeaux adapté de openPlan3D (`wallProfiles.ts`, `segmentsAroundOpenings`, MIT, © 2026 theLodgeStudio,
 * SHA c8097c1 ; THIRD_PARTY_NOTICES.md) — sans ses hauteurs par défaut (porte 210, allège 90) : inconnu = pas de trou.
 *
 * Complexité : O(n log n) par mur (tri des bords d'ouvertures), O(modules × primitives) sinon.
 */
import type { Vec2 } from '@kitchenos/geometry';
import { add, scale, sub, vec } from '@kitchenos/geometry';
import type { Scene, SceneModule } from '@kitchenos/layout';
import { localToRoom, planSymbols, wallAxes } from '@kitchenos/layout';

export const GEOMETRY3D_FORMAT = 'kitchenos.geometry3d/1' as const;
/** Épaisseur conventionnelle d'affichage des murs, côté extérieur (représentation, jamais une donnée du relevé). */
export const WALL_DISPLAY_THICKNESS_MM = 50;

export interface Vec3 { readonly x: number; readonly y: number; readonly z: number }
export type OwnerKind = 'room' | 'wall' | 'opening' | 'obstacle' | 'module';
/** Emplacements de matière : l'apparence associe une matière à chacun, sans toucher la géométrie. */
export type SurfaceSlot =
  | 'walls' | 'floor' | 'carcass' | 'fronts' | 'worktop' | 'obstacle' | 'marker' | 'appliance'
  // Pièces paramétriques (P3b1, `parts.ts`) : socle, poignées et gorges, crédence, inox, verre noir.
  | 'plinth' | 'handles' | 'splashback' | 'inox' | 'glass';

/** Prisme vertical : polygone CCW (mm, repère pièce) extrudé de z0 à z1 (mm). */
export interface Prism {
  readonly kind: 'prism';
  readonly id: string;
  readonly ownerId: string;
  readonly ownerKind: OwnerKind;
  readonly slot: SurfaceSlot;
  readonly polygon: readonly Vec2[];
  readonly z0: number;
  readonly z1: number;
}

/** Surface plane (polygone 3D) posée sur une face d'un volume ou au sol. */
export interface Facet {
  readonly kind: 'facet';
  readonly id: string;
  readonly ownerId: string;
  readonly ownerKind: OwnerKind;
  readonly slot: SurfaceSlot;
  readonly corners: readonly Vec3[];
}

/** Tracé (segments 3D) : silhouette d'appareil reprise du symbole 2D. */
export interface Trace {
  readonly id: string;
  readonly ownerId: string;
  readonly segments: readonly (readonly [Vec3, Vec3])[];
}

export interface OpeningMarker {
  readonly openingId: string;
  readonly reason: string;
}

export interface Geometry3D {
  readonly format: typeof GEOMETRY3D_FORMAT;
  readonly prisms: readonly Prism[];
  readonly facets: readonly Facet[];
  readonly traces: readonly Trace[];
  /** Ouvertures sans trou (hauteur ou allège inconnue) : repère « à vérifier », jamais une baie supposée. */
  readonly markers: readonly OpeningMarker[];
  /** Boîte englobante (mm) de tous les volumes et surfaces ; null si rien à représenter. */
  readonly bounds: { readonly min: Vec3; readonly max: Vec3 } | null;
}

/** Ouverture projetée sur l'axe du mur : [left ; right] (mm depuis a), [bottom ; top] (mm depuis le sol). */
export interface WallHole { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number }
/** Pièce de mur pleine : [left ; right] × [bottom ; top]. */
export interface WallPiece { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number }

/**
 * Mur plein de longueur `length` et hauteur `height` moins l'UNION des trous (chevauchements soustraits une fois).
 * Découpe à chaque bord de trou ; dans chaque tranche, pièces pleines entre les trous triés par le bas.
 * Adapté de openPlan3D `segmentsAroundOpenings` (MIT), hauteur constante, trous déjà bornés au mur.
 */
export function wallPieces(length: number, height: number, holes: readonly WallHole[]): WallPiece[] {
  if (!(length > 0) || !(height > 0)) return [];
  const hs = holes
    .map((o) => ({ left: Math.max(0, o.left), right: Math.min(length, o.right), bottom: Math.max(0, o.bottom), top: Math.min(height, o.top) }))
    .filter((o) => o.right > o.left && o.top > o.bottom);
  const edges = [...new Set([0, length, ...hs.flatMap((o) => [o.left, o.right])])].sort((a, b) => a - b);
  const out: WallPiece[] = [];
  for (let i = 1; i < edges.length; i++) {
    const left = edges[i - 1]!;
    const right = edges[i]!;
    const cover = hs.filter((o) => o.left < right && o.right > left).sort((a, b) => a.bottom - b.bottom);
    let bottom = 0;
    for (const o of cover) {
      if (o.bottom > bottom) out.push({ left, right, bottom, top: o.bottom });
      bottom = Math.max(bottom, o.top);
    }
    if (height > bottom) out.push({ left, right, bottom, top: height });
  }
  return out;
}

const v3 = (p: Vec2, z: number): Vec3 => ({ x: p.x, y: p.y, z });
const CIRCLE_STEPS = 24;

/** Segments 3D des primitives d'un symbole 2D (texte exclu), posés à l'altitude `z`. */
function symbolSegments(m: SceneModule, z: number): (readonly [Vec3, Vec3])[] {
  const segs: (readonly [Vec3, Vec3])[] = [];
  for (const pr of planSymbols(m).primitives) {
    if (pr.kind === 'line') segs.push([v3(pr.a, z), v3(pr.b, z)]);
    else if (pr.kind === 'poly') pr.pts.forEach((p, i) => segs.push([v3(p, z), v3(pr.pts[(i + 1) % pr.pts.length]!, z)]));
    else if (pr.kind === 'circle') {
      for (let i = 0; i < CIRCLE_STEPS; i++) {
        const t0 = (i / CIRCLE_STEPS) * 2 * Math.PI;
        const t1 = ((i + 1) / CIRCLE_STEPS) * 2 * Math.PI;
        segs.push([v3(add(pr.c, vec(pr.r * Math.cos(t0), pr.r * Math.sin(t0))), z), v3(add(pr.c, vec(pr.r * Math.cos(t1), pr.r * Math.sin(t1))), z)]);
      }
    }
  }
  return segs;
}

/** Géométrie 3D de la scène. Déterministe (même scène → même objet), O(n log n). */
export function sceneGeometry3d(scene: Scene): Geometry3D {
  const prisms: Prism[] = [];
  const facets: Facet[] = [];
  const traces: Trace[] = [];
  const markers: OpeningMarker[] = [];
  const closed = scene.traceStatus === 'closed' && scene.walls.length > 2;
  const T = WALL_DISPLAY_THICKNESS_MM;

  // Sol : polygone exact de la pièce (relevé fermé seulement).
  if (closed) facets.push({ kind: 'facet', id: 'room#floor', ownerId: 'room', ownerKind: 'room', slot: 'floor', corners: scene.walls.map((w) => v3(w.a, 0)) });

  const byWall = new Map<string, Scene['openings'][number][]>();
  for (const o of scene.openings) byWall.set(o.wallId, [...(byWall.get(o.wallId) ?? []), o]);

  for (const ax of wallAxes(scene)) {
    const w = scene.walls[ax.wallIndex]!;
    const along = (s: number) => add(ax.a, scale(ax.dir, s));
    const out = scale(ax.outward, T);
    const h = w.heightMm;
    const holes: WallHole[] = [];
    for (const o of byWall.get(w.id) ?? []) {
      const s0 = Math.min(dotDir(sub(o.a, ax.a), ax.dir), dotDir(sub(o.b, ax.a), ax.dir));
      const s1 = Math.max(dotDir(sub(o.a, ax.a), ax.dir), dotDir(sub(o.b, ax.a), ax.dir));
      if (o.zMin !== null && o.zMax !== null && h !== null) holes.push({ left: s0, right: s1, bottom: o.zMin, top: o.zMax });
      else {
        markers.push({ openingId: o.id, reason: h === null ? 'hauteur sous plafond inconnue' : 'hauteur ou allège inconnue : aucun trou supposé' });
        const top = h ?? 0;
        facets.push({ kind: 'facet', id: `${o.id}#marker`, ownerId: o.id, ownerKind: 'opening', slot: 'marker',
          corners: top > 0 ? [v3(along(s0), 0), v3(along(s1), 0), v3(along(s1), top), v3(along(s0), top)] : [v3(along(s0), 0), v3(along(s1), 0), v3(add(along(s1), out), 0), v3(add(along(s0), out), 0)] });
      }
    }
    if (h === null || !closed) {
      // Hauteur inconnue : trait au sol (côté extérieur si connu). Relevé non fermé : côté intérieur indéfini → plan
      // vertical d'épaisseur nulle si la hauteur est connue, sinon trait au sol centré sur la ligne.
      if (h !== null) {
        facets.push({ kind: 'facet', id: `${w.id}#face`, ownerId: w.id, ownerKind: 'wall', slot: 'walls', corners: [v3(ax.a, 0), v3(ax.b, 0), v3(ax.b, h), v3(ax.a, h)] });
      } else {
        const o2 = closed ? out : scale(ax.outward, T / 2);
        const i2 = closed ? vec(0, 0) : scale(ax.outward, -T / 2);
        facets.push({ kind: 'facet', id: `${w.id}#floor_line`, ownerId: w.id, ownerKind: 'wall', slot: 'walls',
          corners: [v3(add(ax.a, i2), 0), v3(add(ax.b, i2), 0), v3(add(ax.b, o2), 0), v3(add(ax.a, o2), 0)] });
      }
      continue;
    }
    wallPieces(ax.lengthMm, h, holes).forEach((p, k) => {
      const a = along(p.left);
      const b = along(p.right);
      // CCW vu de dessus : face intérieure (a → b) puis face extérieure (b + out → a + out) pour une normale sortante
      // vers l'extérieur ; l'orientation suit celle du relevé (wallAxes).
      const poly = ccw([a, b, add(b, out), add(a, out)]);
      prisms.push({ kind: 'prism', id: `${w.id}#${k}`, ownerId: w.id, ownerKind: 'wall', slot: 'walls', polygon: poly, z0: p.bottom, z1: p.top });
    });
  }

  for (const o of scene.obstacles) {
    prisms.push({ kind: 'prism', id: `${o.id}#body`, ownerId: o.id, ownerKind: 'obstacle', slot: 'obstacle', polygon: ccw(o.footprint), z0: o.zMin, z1: o.zMax });
  }

  for (const m of scene.modules) {
    prisms.push({ kind: 'prism', id: `${m.id}#body`, ownerId: m.id, ownerKind: 'module', slot: 'carcass', polygon: ccw(m.footprint), z0: m.zMin, z1: m.zMax });
    if (m.frontKind !== 'none' && m.frontSpan.toMm > m.frontSpan.fromMm) {
      const a = localToRoom(m, vec(m.frontSpan.fromMm, m.depthMm));
      const b = localToRoom(m, vec(m.frontSpan.toMm, m.depthMm));
      facets.push({ kind: 'facet', id: `${m.id}#front`, ownerId: m.id, ownerKind: 'module', slot: 'fronts', corners: [v3(a, m.zMin), v3(b, m.zMin), v3(b, m.zMax), v3(a, m.zMax)] });
    }
    if (m.hasWorktop) facets.push({ kind: 'facet', id: `${m.id}#top`, ownerId: m.id, ownerKind: 'module', slot: 'worktop', corners: ccw(m.footprint).map((p) => v3(p, m.zMax)) });
    const segs = symbolSegments(m, m.zMax);
    if (segs.length) traces.push({ id: `${m.id}#symbol`, ownerId: m.id, segments: segs });
  }

  return { format: GEOMETRY3D_FORMAT, prisms, facets, traces, markers, bounds: boundsOf(prisms, facets) };
}

function dotDir(v: Vec2, d: Vec2): number {
  return v.x * d.x + v.y * d.y;
}

function signedArea(p: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Polygone remis en ordre CCW (normales sortantes de l'extrusion), sans changer ses sommets. */
function ccw(p: readonly Vec2[]): Vec2[] {
  return signedArea(p) >= 0 ? [...p] : [...p].reverse();
}

export function boundsOf(prisms: readonly Prism[], facets: readonly Facet[]): Geometry3D['bounds'] {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const take = (x: number, y: number, z: number) => {
    minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
  };
  for (const p of prisms) for (const q of p.polygon) { take(q.x, q.y, p.z0); take(q.x, q.y, p.z1); }
  for (const f of facets) for (const c of f.corners) take(c.x, c.y, c.z);
  return Number.isFinite(minX) ? { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } } : null;
}

/** Empreinte canonique de la géométrie 3D (JSON trié) : sert à prouver que l'apparence et le décor ne la modifient pas. */
export function geometry3dKey(g: Geometry3D): string {
  return JSON.stringify({ f: g.format, p: g.prisms, fa: g.facets, t: g.traces, m: g.markers });
}
