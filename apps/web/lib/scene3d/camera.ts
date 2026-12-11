/**
 * Caméras de la vue 3D, en calcul pur (aucune dépendance à three) : cadrage, préréglages et visibilité des murs.
 * Repère monde three (mètres) : X = x pièce, Y = z pièce (haut), Z = −y pièce.
 *
 * Cadrage perspective adapté de openPlan3D `frameScene` (MIT, © 2026 theLodgeStudio, SHA c8097c1 ;
 * THIRD_PARTY_NOTICES.md) : les 8 coins de la boîte tiennent dans les DEUX angles de champ, avec une réserve
 * verticale pour l'interface. Ajouts KitchenOS : cadrage orthographique, élévation par mur, murs masqués face caméra.
 *
 * Fondation P3d (visite par clics) : `ViewPose` est l'état de caméra commun (préréglages et, plus tard, points de vue
 * à hauteur d'œil calculés depuis le plan) ; aucune visite n'est implémentée ici.
 */
import type { Geometry3D, Vec3 } from './geometry';
import type { Scene, WallAxis } from '@kitchenos/layout';

export type V3 = readonly [number, number, number];
export type ViewPreset = 'dollhouse' | 'perspective' | 'top' | 'elevation';

export interface ViewPose {
  readonly preset: ViewPreset;
  readonly projection: 'orthographic' | 'perspective';
  readonly position: V3;
  readonly target: V3;
  readonly up: V3;
  /** Orthographique : demi-hauteur visible (m). Perspective : non utilisé. */
  readonly halfHeight: number;
  readonly near: number;
  readonly far: number;
  /** Élévation : mur visé. */
  readonly wallId?: string;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addS = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Point pièce (mm, z haut) → monde three (m). */
export const toWorld = (p: Vec3): V3 => [p.x / 1000, p.z / 1000, -p.y / 1000];

export function boxCorners(min: Vec3, max: Vec3): V3[] {
  const out: V3[] = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) out.push(toWorld({ x, y, z }));
  return out;
}

/** Directions de vue (de la cible vers la caméra), repère monde. Juste hors du pôle pour la vue de dessus. */
export const PRESET_DIRECTIONS: Readonly<Record<Exclude<ViewPreset, 'elevation'>, V3>> = {
  dollhouse: [1.2, 1.1, 1.2],
  perspective: [1.2, 0.8, 1.2],
  top: [0, 1, 0.00001],
};

export interface FrameOptions {
  readonly aspect: number;
  readonly fovYDeg: number;
  /** Fraction de hauteur réservée en haut ET en bas à l'interface (0 à 0,45). */
  readonly verticalInset: number;
  readonly near: number;
}

/** Cadre les coins `corners` vus depuis la direction `dir` : pose perspective ou orthographique. */
export function frameCorners(corners: readonly V3[], dir: V3, projection: ViewPose['projection'], o: FrameOptions, preset: ViewPreset): ViewPose {
  const c = corners.length ? corners : boxCorners({ x: -2000, y: -1500, z: 0 }, { x: 2000, y: 1500, z: 2500 });
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of c) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p[i]!); hi[i] = Math.max(hi[i]!, p[i]!); }
  const target: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const outward = norm(dir);
  const right = norm(cross([0, 1, 0], outward));
  const up = norm(cross(outward, right));
  const inset = 1 - 2 * Math.max(0, Math.min(o.verticalInset, 0.45));
  let depthMax = 0;
  let halfW = 0;
  let halfH = 0;
  let distance = 0.4;
  const tanY = Math.tan((o.fovYDeg * Math.PI) / 360);
  const tanX = tanY * o.aspect;
  for (const p of c) {
    const k = sub(p, target);
    const depth = dot(k, outward);
    depthMax = Math.max(depthMax, Math.abs(depth));
    halfW = Math.max(halfW, Math.abs(dot(k, right)));
    halfH = Math.max(halfH, Math.abs(dot(k, up)));
    distance = Math.max(distance, depth + Math.abs(dot(k, right)) / tanX, depth + Math.abs(dot(k, up)) / (tanY * inset), depth + o.near);
  }
  if (projection === 'perspective') {
    const d = distance * 1.15;
    return { preset, projection, position: addS(target, outward, d), target, up, halfHeight: 0, near: o.near, far: (d + depthMax + o.near) * 1.1 };
  }
  const halfHeight = Math.max(halfH / inset, halfW / o.aspect) * 1.08;
  const d = depthMax + 1;
  return { preset, projection, position: addS(target, outward, d), target, up, halfHeight, near: 0.01, far: d + depthMax + 1 };
}

/** Préréglage cadré sur la géométrie entière. */
export function presetPose(g: Geometry3D, preset: Exclude<ViewPreset, 'elevation'>, o: FrameOptions): ViewPose {
  const corners = g.bounds ? boxCorners(g.bounds.min, g.bounds.max) : [];
  return frameCorners(corners, PRESET_DIRECTIONS[preset], preset === 'perspective' ? 'perspective' : 'orthographic', o, preset);
}

/**
 * Élévation d'un mur : vue orthographique depuis l'intérieur de la pièce, face au mur, cadrée sur sa longueur et sa
 * hauteur (et les meubles qui s'y adossent, profondeur ≤ 1 m).
 */
export function elevationPose(ax: WallAxis, topMm: number, o: FrameOptions): ViewPose {
  const inward = { x: -ax.outward.x, y: -ax.outward.y };
  const pts: V3[] = [];
  for (const p of [ax.a, ax.b]) for (const k of [0, 1000]) for (const z of [0, topMm]) pts.push(toWorld({ x: p.x + inward.x * k, y: p.y + inward.y * k, z }));
  const dir: V3 = [inward.x, 0, -inward.y];
  return { ...frameCorners(pts, dir, 'orthographic', o, 'elevation'), wallId: ax.wallId };
}

/** Données de la pièce pour la règle d'occultation (repère pièce, mm). */
export interface OcclusionInput {
  /** Polygone intérieur de la pièce (relevé fermé) ; vide = règle désactivée. */
  readonly floor: readonly { x: number; y: number }[];
  /** Hauteur affichée de chaque mur (mm) ; absent = mur sans hauteur connue (trait au sol, n'occulte rien). */
  readonly wallHeightMm: ReadonlyMap<string, number>;
}

/** Entrée d'occultation dérivée de la scène canonique : mêmes règles que `sceneGeometry3d` (mur haut seulement si le
 *  relevé est fermé et la hauteur connue). */
export function occlusionInput(scene: Scene): OcclusionInput {
  const closed = scene.traceStatus === 'closed' && scene.walls.length > 2;
  const heights = new Map<string, number>();
  if (closed) for (const w of scene.walls) if (w.heightMm !== null && w.heightMm > 0) heights.set(w.id, w.heightMm);
  return { floor: closed ? scene.walls.map((w) => w.a) : [], wallHeightMm: heights };
}

/** Aire minimale de sol caché (mm²) pour masquer un mur : 0,01 m², au-dessus du bruit numérique des coins partagés. */
export const OCCLUSION_MIN_AREA_MM2 = 10_000;
/** Longueur d'ombre retenue quand la caméra ne domine pas le mur (ombre infinie) : 1 km. */
const SHADOW_FAR_MM = 1_000_000;

type P2 = { x: number; y: number };
const signedArea = (p: readonly P2[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const u = p[i]!;
    const v = p[(i + 1) % p.length]!;
    a += u.x * v.y - v.x * u.y;
  }
  return a / 2;
};

/** Sutherland–Hodgman : polygone quelconque découpé par un polygone CONVEXE orienté CCW. O(n · m). */
function clipConvex(subject: readonly P2[], clip: readonly P2[]): P2[] {
  let out: P2[] = [...subject];
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const inside = (p: P2) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
    const cut = (p: P2, q: P2): P2 => {
      const d1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      const d2 = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
      const t = d1 / (d1 - d2);
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    };
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const p = input[k]!;
      const q = input[(k + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) out.push(cut(p, q));
        out.push(q);
      } else if (inside(p)) out.push(cut(p, q));
    }
  }
  return out;
}

/**
 * Ombre au sol d'un mur vue de la caméra : quadrilatère [a, b, b', a'] où a', b' sont les projections au sol (z = 0)
 * des sommets hauts du mur, parallèles à la direction de vue (orthographique) ou depuis le point caméra (perspective).
 * Repère pièce, mm. `null` si la caméra est dans le plan du mur (ombre dégénérée).
 */
export function wallShadow(a: P2, b: P2, heightMm: number, cam: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, perspective: boolean): P2[] | null {
  const proj = (p: P2): P2 => {
    if (perspective) {
      const hx = p.x - cam.x;
      const hy = p.y - cam.y;
      if (cam.z > heightMm + 1e-6) {
        const k = cam.z / (cam.z - heightMm);
        return { x: cam.x + hx * k, y: cam.y + hy * k };
      }
      const l = Math.hypot(hx, hy) || 1;
      return { x: p.x + (hx / l) * SHADOW_FAR_MM, y: p.y + (hy / l) * SHADOW_FAR_MM };
    }
    if (dir.z < -1e-9) return { x: p.x + dir.x * (heightMm / -dir.z), y: p.y + dir.y * (heightMm / -dir.z) };
    const l = Math.hypot(dir.x, dir.y) || 1;
    return { x: p.x + (dir.x / l) * SHADOW_FAR_MM, y: p.y + (dir.y / l) * SHADOW_FAR_MM };
  };
  const q = [a, b, proj(b), proj(a)];
  const area = signedArea(q);
  if (Math.abs(area) < 1e-6) return null;
  return area > 0 ? q : q.reverse();
}

/**
 * Murs masqués (maison de poupée, perspective) :
 * 1. ceux qui se trouvent entre la caméra et l'intérieur de la pièce (normale extérieure tournée vers la caméra) ;
 * 2. avec `occ`, tout autre mur dont l'ombre vue de la caméra recouvre du sol de la pièce (> 0,01 m²) : mur rentrant
 *    d'une pièce en L ou en U qui cacherait un bras de la pièce, bien que la caméra soit de son côté intérieur.
 * Vue de dessus : aucun mur masqué. Une pièce convexe garde ses murs du fond (leur ombre tombe hors de la pièce).
 */
export function hiddenWalls(axes: readonly WallAxis[], pose: Pick<ViewPose, 'position' | 'target' | 'preset'>, roomCenterMm: { x: number; y: number }, occ?: OcclusionInput): Set<string> {
  const out = new Set<string>();
  if (pose.preset === 'top') return out;
  // Direction horizontale de la caméra, repère pièce (x, y).
  const cx = pose.position[0] * 1000 - roomCenterMm.x;
  const cy = -pose.position[2] * 1000 - roomCenterMm.y;
  const l = Math.hypot(cx, cy);
  if (l < 1e-9) return out;
  for (const ax of axes) {
    const mid = { x: (ax.a.x + ax.b.x) / 2, y: (ax.a.y + ax.b.y) / 2 };
    // Mur devant la caméra : sa normale extérieure pointe vers la caméra ET la caméra est du côté extérieur du mur.
    const side = (pose.position[0] * 1000 - mid.x) * ax.outward.x + (-pose.position[2] * 1000 - mid.y) * ax.outward.y;
    if (side > 0 && (ax.outward.x * cx + ax.outward.y * cy) / l > 0.2) out.add(ax.wallId);
  }
  if (!occ || occ.floor.length < 3) return out;
  const cam = { x: pose.position[0] * 1000, y: -pose.position[2] * 1000, z: pose.position[1] * 1000 };
  const dir = { x: pose.target[0] * 1000 - cam.x, y: -pose.target[2] * 1000 - cam.y, z: pose.target[1] * 1000 - cam.z };
  const floor = signedArea(occ.floor) >= 0 ? occ.floor : [...occ.floor].reverse();
  for (const ax of axes) {
    if (out.has(ax.wallId)) continue;
    const h = occ.wallHeightMm.get(ax.wallId);
    if (h === undefined || !(h > 0)) continue;
    const shadow = wallShadow(ax.a, ax.b, h, cam, dir, pose.preset === 'perspective');
    if (shadow && Math.abs(signedArea(clipConvex(floor, shadow))) > OCCLUSION_MIN_AREA_MM2) out.add(ax.wallId);
  }
  return out;
}
