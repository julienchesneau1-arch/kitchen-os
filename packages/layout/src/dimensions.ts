/**
 * Cotes d'implantation (P2, V9-S01, V11-UX02) : distance libre entre un module et ce qui l'arrête, sur ses quatre côtés
 * (gauche, droite, arrière, façade), calculée sur la SCÈNE unique (même source que le plan, la 3D et le dossier).
 *
 * Définition (exacte, sans échantillonnage) : la cote d'un côté est la plus petite translation du module dans la
 * direction de ce côté avant contact avec un mur, un élément fixe ou un autre module de la même tranche de hauteur.
 * Pour un polygone convexe P translaté selon d et un segment S, le premier contact a lieu soit quand un sommet de P
 * atteint S, soit quand une extrémité de S atteint une arête de P : on lance donc ces deux familles de rayons, O(|P|·|S|).
 * Un segment parallèle à d (glisser le long d'un mur) n'arrête pas le module.
 *
 * Aucune cote n'est inventée : sans obstacle dans une direction (relevé ouvert), la cote est absente (null), jamais 0.
 * Édition au clavier : `poseForClearance` translate le module pour obtenir la cote demandée, position au mm entier
 * (contrat du modèle) sans aller plus près de la cible que demandé ; la cote obtenue est recalculée et rendue.
 */
import type { Vec2 } from '@kitchenos/geometry';
import { add, cross, dot, length, scale, sub, vec } from '@kitchenos/geometry';
import type { ModulePose, Placement, Scene, SceneBox, SceneModule } from './index';
import { localToRoom } from './index';

export type DimSide = 'left' | 'right' | 'back' | 'front';
export const DIM_SIDES: readonly DimSide[] = ['left', 'right', 'back', 'front'];

export interface DimTarget {
  readonly kind: 'wall' | 'module' | 'obstacle';
  readonly id: string;
}

export interface Clearance {
  readonly side: DimSide;
  /** Translation libre avant contact (mm, ≥ 0, au µm). 0 = contact. */
  readonly distanceMm: number;
  /** Direction unitaire du côté, repère pièce. */
  readonly dir: Vec2;
  /** Segment de cote : point du module → point de contact sur la cible. */
  readonly from: Vec2;
  readonly to: Vec2;
  readonly target: DimTarget;
}

interface Seg {
  readonly a: Vec2;
  readonly b: Vec2;
  readonly target: DimTarget;
}

const EPS = 1e-9;
const um = (n: number): number => Math.round(n * 1000) / 1000 + 0;

/** Paramètre t ≥ 0 où le rayon o + t·d coupe le segment [a, b] (bornes incluses) ; null si parallèle ou sans impact. */
function rayHit(o: Vec2, d: Vec2, a: Vec2, b: Vec2): number | null {
  const e = sub(b, a);
  const den = cross(d, e);
  if (Math.abs(den) < EPS * Math.max(1, length(e))) return null;
  const ao = sub(a, o);
  const t = cross(ao, e) / den;
  const s = cross(ao, d) / den;
  if (s < -EPS || s > 1 + EPS || t < -1e-6) return null;
  return Math.max(0, t);
}

/** Les tranches de hauteur [z0, z1] se recouvrent-elles (contact seul = non) ? */
const zOverlap = (a: SceneBox, b: SceneBox): boolean => Math.min(a.zMax, b.zMax) - Math.max(a.zMin, b.zMin) > EPS;

const edges = (poly: readonly Vec2[], target: DimTarget): Seg[] => poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length]!, target }));

/** Directions unitaires des côtés d'un module, repère pièce. */
export function sideDirections(m: Pick<ModulePose, 'rotationDeg'>): Record<DimSide, Vec2> {
  const o = { xMm: 0, yMm: 0, rotationDeg: m.rotationDeg, widthMm: 1, depthMm: 1 };
  const u = localToRoom(o, vec(1, 0));
  const n = localToRoom(o, vec(0, 1));
  return { left: scale(u, -1), right: u, back: scale(n, -1), front: n };
}

/**
 * Cotes du module `moduleId` dans la scène. Ignore les modules d'une autre tranche de hauteur (meuble haut au-dessus
 * d'un meuble bas) ; les murs arrêtent toujours. O(côtés × (sommets × segments)).
 */
export function moduleClearances(scene: Scene, moduleId: string): Clearance[] {
  const m = scene.modules.find((x) => x.id === moduleId);
  if (!m) return [];
  const segs = obstaclesFor(scene, m);
  const out: Clearance[] = [];
  for (const side of DIM_SIDES) {
    const c = sideClearance(m, segs, side);
    if (c) out.push(c);
  }
  return out;
}

function obstaclesFor(scene: Scene, m: SceneBox & { readonly id: string }): Seg[] {
  return [
    ...scene.walls.map((w) => ({ a: w.a, b: w.b, target: { kind: 'wall' as const, id: w.id } })),
    ...scene.obstacles.filter((o) => zOverlap(m, o)).flatMap((o) => edges(o.footprint, { kind: 'obstacle', id: o.id })),
    ...scene.modules.filter((o) => o.id !== m.id && zOverlap(m, o)).flatMap((o) => edges(o.footprint, { kind: 'module', id: o.id })),
  ];
}

/**
 * Cote d'un côté. Un contact déjà établi (t = 0) n'arrête que si le mouvement pénètre la cible : sommet posé sur un
 * segment → seulement vers l'autre côté du segment ; extrémité posée sur une arête → seulement si l'arête fait face au
 * mouvement. À distance égale, la cible la plus perpendiculaire au mouvement est nommée (angle de deux murs : le mur
 * qui arrête, pas celui le long duquel on glisse), puis l'impact le plus proche du milieu du côté.
 */
function sideClearance(m: SceneModule, segs: readonly Seg[], side: DimSide): Clearance | null {
  const P = m.footprint;
  const own = edges(P, { kind: 'module', id: m.id });
  const d = sideDirections(m)[side];
  const back = scale(d, -1);
  const mid = sideMidpoint(m, side);
  const centroid = scale(P.reduce((acc, p) => add(acc, p), vec(0, 0)), 1 / P.length);
  let best: { t: number; from: Vec2; to: Vec2; target: DimTarget; perp: number; w: number } | null = null;
  const consider = (t: number, from: Vec2, to: Vec2, target: DimTarget, seg: Vec2) => {
    const perp = Math.abs(cross(d, seg)) / Math.max(EPS, length(seg));
    const w = length(sub(from, mid));
    if (!best || t < best.t - 1e-6 || (Math.abs(t - best.t) <= 1e-6 && (perp > best.perp + 1e-9 || (Math.abs(perp - best.perp) <= 1e-9 && w < best.w - 1e-6)))) {
      best = { t, from, to, target, perp, w };
    }
  };
  for (const s of segs) {
    const e = sub(s.b, s.a);
    for (const p of P) {
      const t = rayHit(p, d, s.a, s.b);
      if (t === null) continue;
      // Contact au départ : bloque seulement si le mouvement passe de l'autre côté du segment.
      if (t <= 1e-6 && Math.sign(cross(e, d)) === Math.sign(cross(e, sub(centroid, s.a)))) continue;
      consider(t, p, add(p, scale(d, t)), s.target, e);
    }
    for (const q of [s.a, s.b]) {
      for (const f of own) {
        const t = rayHit(q, back, f.a, f.b);
        if (t === null) continue;
        const fe = sub(f.b, f.a);
        // Contact au départ : l'arête (CCW, normale extérieure (e.y, −e.x)) doit faire face au mouvement.
        if (t <= 1e-6 && dot(d, vec(fe.y, -fe.x)) <= EPS) continue;
        consider(t, add(q, scale(back, t)), q, s.target, e);
      }
    }
  }
  if (!best) return null;
  const b: { t: number; from: Vec2; to: Vec2; target: DimTarget } = best;
  return { side, distanceMm: um(b.t), dir: d, from: b.from, to: b.to, target: b.target };
}

function sideMidpoint(m: ModulePose, side: DimSide): Vec2 {
  const w = m.widthMm;
  const dp = m.depthMm;
  const local = side === 'left' ? vec(0, dp / 2) : side === 'right' ? vec(w, dp / 2) : side === 'back' ? vec(w / 2, 0) : vec(w / 2, dp);
  return localToRoom(m, local);
}

export type ClearanceEdit =
  | { readonly ok: true; readonly pose: Placement; /** Cote obtenue (recalculée) après arrondi de la position au mm entier. */ readonly expectedMm: number }
  | { readonly ok: false; readonly reason: string };

/**
 * Pose qui donne la cote `valueMm` sur le côté `side` du module : translation de (cote actuelle − valeur) selon la
 * direction du côté, puis position au mm entier (contrat du modèle). Parmi les 16 points entiers voisins, on retient
 * celui dont la cote RECALCULÉE est la plus proche de la valeur sans lui être inférieure (jamais plus près de la cible
 * que demandé), départage par proximité. Refus explicites (valeur négative ou non finie, aucune cible de ce côté,
 * aucun point entier admissible) ; aucune correction silencieuse.
 */
export function poseForClearance(scene: Scene, moduleId: string, side: DimSide, valueMm: number): ClearanceEdit {
  if (!Number.isFinite(valueMm)) return { ok: false, reason: 'cote non numérique' };
  if (valueMm < 0) return { ok: false, reason: 'cote négative : le module traverserait la cible' };
  const m = scene.modules.find((x) => x.id === moduleId);
  if (!m) return { ok: false, reason: 'module absent de la scène' };
  const segs = obstaclesFor(scene, m);
  const c = sideClearance(m, segs, side);
  if (!c) return { ok: false, reason: 'aucune cible de ce côté : cote non définie' };
  const raw = add(vec(m.xMm, m.yMm), scale(c.dir, c.distanceMm - valueMm));
  let best: { q: Vec2; got: number; dist: number } | null = null;
  for (let i = -1; i <= 2; i++) {
    for (let j = -1; j <= 2; j++) {
      const q = vec(Math.floor(raw.x) + i, Math.floor(raw.y) + j);
      const shift = sub(q, vec(m.xMm, m.yMm));
      const moved: SceneModule = { ...m, xMm: q.x, yMm: q.y, footprint: m.footprint.map((p) => add(p, shift)) };
      const got = sideClearance(moved, segs, side)?.distanceMm;
      if (got === undefined || got < valueMm - 1e-6) continue;
      const dist = length(sub(q, raw));
      if (!best || got < best.got - 1e-6 || (Math.abs(got - best.got) <= 1e-6 && dist < best.dist - 1e-9)) best = { q, got, dist };
    }
  }
  if (!best) return { ok: false, reason: 'aucune position au mm entier ne donne cette cote sans la dépasser' };
  const b: { q: Vec2; got: number } = best;
  return { ok: true, pose: { xMm: b.q.x + 0, yMm: b.q.y + 0, rotationDeg: m.rotationDeg }, expectedMm: b.got };
}
