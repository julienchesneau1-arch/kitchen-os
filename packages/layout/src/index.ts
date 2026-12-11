/**
 * @kitchenos/layout — implantation : repères des modules et SCÈNE unique (PRD S05, DATA-03, OBJ-01, T09).
 *
 * Une seule source géométrique : `buildScene` produit la description que consomment la vue 2D (SVG),
 * la vue 3D (WebGL) et le dossier (PDF/JSON). Toute vue dérive de la scène ; aucune ne recalcule ailleurs.
 *
 * Repères :
 * - Pièce : celui du relevé (mm, vue de dessus, y vers le haut, polygone CCW, intérieur à gauche des murs), z vers le haut.
 * - Module : origine au coin ARRIÈRE GAUCHE, x le long de la largeur, y vers la façade ; rotation θ (CCW) autour de z.
 *   Un module adossé à un mur de direction d a θ = cap(d) : son axe y local = normale intérieure du mur.
 */
import type { CompositionId, FrontKind, HandleSystem, PlacedModule, ProjectContent, Provenance, SwingSpec } from '@kitchenos/domain';
import { canonicalJson, sha256Hex, valueOrNull } from '@kitchenos/domain';
import type { Vec2, WallFrame } from '@kitchenos/geometry';
import { add, dot, placeSpanOnWall, rigid, scale, sub, vec, wallRectangle } from '@kitchenos/geometry';

/** Géométrie de pièce déjà analysée (structurellement compatible avec `RoomAnalysis` de @kitchenos/rules). */
export interface RoomGeometryInput {
  readonly frames: readonly (WallFrame | null)[];
  readonly trace: { readonly status: string; readonly points: readonly Vec2[] };
}

/** scene/2 (P3a1) : modules avec étiquettes fonctionnelles et façade ; ouvertures avec sens d'ouverture connu ou null. */
export const SCENE_FORMAT = 'kitchenos.scene/2' as const;

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const p3 = (p: Vec2): Vec2 => vec(r3(p.x) + 0, r3(p.y) + 0);

/* ------------------------------- Repère module ------------------------------- */

export type ModulePose = Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg' | 'widthMm' | 'depthMm'>;

export const localToRoom = (m: ModulePose, p: Vec2): Vec2 => rigid(p, m.rotationDeg, vec(m.xMm, m.yMm));

export function roomToLocal(m: ModulePose, p: Vec2): Vec2 {
  return rigid(sub(p, vec(m.xMm, m.yMm)), -m.rotationDeg, vec(0, 0));
}

/** Emprise au sol (4 sommets, CCW) : [0;w] × [0;d] dans le repère du module. */
export function footprint(m: ModulePose): Vec2[] {
  return [vec(0, 0), vec(m.widthMm, 0), vec(m.widthMm, m.depthMm), vec(0, m.depthMm)].map((p) => localToRoom(m, p));
}

/** Zone balayée devant la façade : [0;w] × [d; d+profondeur]. */
export function frontZone(m: ModulePose, depthMm: number): Vec2[] {
  return [vec(0, m.depthMm), vec(m.widthMm, m.depthMm), vec(m.widthMm, m.depthMm + depthMm), vec(0, m.depthMm + depthMm)].map((p) => localToRoom(m, p));
}

export function frontEdge(m: ModulePose): { readonly a: Vec2; readonly b: Vec2; readonly normal: Vec2 } {
  const a = localToRoom(m, vec(0, m.depthMm));
  const b = localToRoom(m, vec(m.widthMm, m.depthMm));
  return { a, b, normal: sub(localToRoom(m, vec(0, 1)), localToRoom(m, vec(0, 0))) };
}

/** Cap (degrés [0;360[, au centième) d'une direction. */
export function headingDeg(dir: Vec2): number {
  const deg = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  const r = Math.round((((deg % 360) + 360) % 360) * 100) / 100;
  return r >= 360 ? 0 : r;
}

export interface Placement {
  readonly xMm: number;
  readonly yMm: number;
  readonly rotationDeg: number;
}

/**
 * Arrondi au mm entier SANS pénétration (D-R11-13) : parmi les points entiers d'une fenêtre 4 × 4 autour de `p`,
 * celui qui respecte (q − p)·n ≥ 0 pour chaque normale `n` (côté libre) et minimise |q − p| ; départage stable par
 * ordre de parcours. Un point déjà entier est conservé tel quel. Repli (aucun candidat) : arrondi simple. O(1).
 */
export function roundAway(p: Vec2, normals: readonly Vec2[]): Vec2 {
  const fx = Math.floor(p.x);
  const fy = Math.floor(p.y);
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (let i = -1; i <= 2; i++) {
    for (let j = -1; j <= 2; j++) {
      const q = vec(fx + i, fy + j);
      const d = sub(q, p);
      if (normals.some((n) => dot(d, n) < -1e-9)) continue;
      const L = d.x * d.x + d.y * d.y;
      if (L < bestD - 1e-12) { bestD = L; best = q; }
    }
  }
  const q = best ?? vec(Math.round(p.x), Math.round(p.y));
  return vec(q.x + 0, q.y + 0);
}

/**
 * Recul (mm, ≥ 0) qui empêche le coin arrière droit d'un module de largeur `widthMm`, tourné au cap arrondi
 * `rotationDeg`, d'entrer dans la ligne de mur `frame` quand son coin arrière gauche est sur cette ligne.
 * L'arrondi au centième de degré décale le coin d'au plus widthMm·sin(0,005°) ≈ 0,09 mm/m (D-R11-13).
 */
export function wallTiltSetbackMm(frame: WallFrame, rotationDeg: number, widthMm: number): number {
  return Math.max(0, -widthMm * dot(rigid(vec(1, 0), rotationDeg, vec(0, 0)), frame.inward));
}

/**
 * Adosse un module au mur : coin arrière gauche à `offsetMm` du début du mur, décalé de `gapMm` vers l'intérieur.
 * Arrondi : x, y au mm entier vers l'intérieur de la pièce, rotation au centième (contrat du modèle). Avec `widthMm`,
 * le coin arrière droit ne traverse pas non plus le mur malgré l'arrondi de cap : un mur oblique donne un jeu
 * ≤ 1,5 mm, jamais une pénétration (D-R11-13).
 */
export function placeOnWall(frame: WallFrame, offsetMm: number, gapMm = 0, widthMm = 0): Placement {
  const rotationDeg = headingDeg(frame.dir);
  const back = gapMm + wallTiltSetbackMm(frame, rotationDeg, widthMm);
  const o = add(add(frame.start, scale(frame.dir, offsetMm)), scale(frame.inward, back));
  const q = roundAway(o, [frame.inward]);
  return { xMm: q.x, yMm: q.y, rotationDeg };
}

/** Le module est-il adossé à un mur (même orientation, dos sur la face du mur à ≤ 1 mm) ? Renvoie l'abscisse le long du mur. */
export function wallAttachment(m: ModulePose, frames: readonly (WallFrame | null)[], tolMm = 1): { wallIndex: number; offsetMm: number } | null {
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f) continue;
    const dh = Math.abs(((headingDeg(f.dir) - m.rotationDeg + 540) % 360) - 180);
    if (dh > 0.01) continue;
    const rel = sub(vec(m.xMm, m.yMm), f.start);
    if (Math.abs(dot(rel, f.inward)) > tolMm) continue;
    const off = dot(rel, f.dir);
    if (off < -tolMm || off + m.widthMm > f.lengthMm + tolMm) continue;
    return { wallIndex: i, offsetMm: Math.round(off) };
  }
  return null;
}

/* ------------------------------- Scène unique ------------------------------- */

export interface SceneWall {
  readonly id: string;
  readonly label: string;
  readonly a: Vec2;
  readonly b: Vec2;
  /** Hauteur sous plafond si connue ; null = inconnue (jamais une valeur d'affichage inventée). */
  readonly heightMm: number | null;
}

export interface SceneOpening {
  readonly id: string;
  readonly type: string;
  readonly wallId: string;
  readonly a: Vec2;
  readonly b: Vec2;
  readonly zMin: number | null;
  readonly zMax: number | null;
  /** Sens d'ouverture tel que saisi ; null = inconnu (aucun sens inventé). */
  readonly swing: SwingSpec | null;
}

export interface SceneBox {
  readonly id: string;
  readonly label: string;
  readonly kind: 'module' | 'obstacle';
  /** Emprise au sol CCW, coordonnées pièce arrondies au µm (0,001 mm). */
  readonly footprint: readonly Vec2[];
  readonly zMin: number;
  readonly zMax: number;
  readonly family: string | null;
  readonly state: 'existing' | 'projected';
}

export interface SceneModule extends SceneBox {
  readonly kind: 'module';
  readonly front: { readonly a: Vec2; readonly b: Vec2 };
  readonly xMm: number;
  readonly yMm: number;
  readonly rotationDeg: number;
  readonly widthMm: number;
  readonly depthMm: number;
  readonly heightMm: number;
  readonly elevationMm: number;
  readonly variantId: string | null;
  /** Étiquettes fonctionnelles recopiées du module (jamais déduites ni fabricant). */
  readonly tags: readonly string[];
  readonly frontKind: FrontKind;
  /** Partie ouvrante le long de x local [from ; to] (mm). */
  readonly frontSpan: { readonly fromMm: number; readonly toMm: number };
  readonly hasWorktop: boolean;
  /** Composition générique choisie (D-R11-52), recopiée telle quelle ; absente = non renseignée. Hors `geometryHash`. */
  readonly frontComposition?: CompositionId;
}

export interface Unplaced {
  readonly id: string;
  readonly kind: 'opening' | 'obstacle';
  readonly reason: string;
}

export interface Scene {
  readonly format: typeof SCENE_FORMAT;
  readonly units: 'mm';
  readonly frame: string;
  readonly traceStatus: string;
  readonly walls: readonly SceneWall[];
  readonly openings: readonly SceneOpening[];
  readonly obstacles: readonly SceneBox[];
  readonly modules: readonly SceneModule[];
  /** Éléments non représentés faute de données (jamais placés à une position supposée). */
  readonly unplaced: readonly Unplaced[];
  /** Système de prise choisi (D-R11-54), recopié tel quel ; absent = non renseigné. Hors `geometryHash`. */
  readonly frontSystem?: HandleSystem;
}

export function sceneModule(m: PlacedModule): SceneModule {
  const fe = frontEdge(m);
  return {
    id: m.id,
    label: m.label,
    kind: 'module',
    footprint: footprint(m).map(p3),
    zMin: m.elevationMm,
    zMax: m.elevationMm + m.heightMm,
    family: m.family,
    state: m.state,
    front: { a: p3(fe.a), b: p3(fe.b) },
    xMm: m.xMm,
    yMm: m.yMm,
    rotationDeg: m.rotationDeg,
    widthMm: m.widthMm,
    depthMm: m.depthMm,
    heightMm: m.heightMm,
    elevationMm: m.elevationMm,
    variantId: m.catalogRef?.variantId ?? null,
    tags: [...m.tags],
    frontKind: m.front.kind,
    frontSpan: { fromMm: m.front.spanFromMm, toMm: m.front.spanToMm },
    hasWorktop: m.hasWorktop,
    // Clé absente si non choisie : scènes antérieures identiques octet pour octet (D-R11-55).
    ...(m.front.composition ? { frontComposition: m.front.composition.id } : {}),
  };
}

/** Construit la scène : O(murs + ouvertures + éléments + modules). Déterministe (même entrée → mêmes octets). */
export function buildScene(content: Pick<ProjectContent, 'room' | 'layout'>, geo: RoomGeometryInput): Scene {
  const room = content.room;
  const ceiling = valueOrNull(room.ceilingHeightMm);
  const idx = new Map(room.walls.map((w, i) => [w.id, i]));
  const walls: SceneWall[] = [];
  room.walls.forEach((w, i) => {
    const f = geo.frames[i];
    if (f) walls.push({ id: w.id, label: w.label, a: p3(f.start), b: p3(f.end), heightMm: ceiling });
  });
  const unplaced: Unplaced[] = [];
  const openings: SceneOpening[] = [];
  for (const o of room.openings) {
    const f = geo.frames[idx.get(o.wallId) ?? -1];
    const off = valueOrNull(o.offsetMm);
    const w = valueOrNull(o.widthMm);
    const sp = f && off !== null && w !== null ? placeSpanOnWall(f, off, w) : null;
    if (!sp || !sp.ok) {
      unplaced.push({ id: o.id, kind: 'opening', reason: sp ? 'hors mur' : 'position, largeur ou mur inconnu' });
      continue;
    }
    const sill = valueOrNull(o.sillHeightMm);
    const h = valueOrNull(o.heightMm);
    openings.push({ id: o.id, type: o.type, wallId: o.wallId, a: p3(sp.from), b: p3(sp.to), zMin: sill, zMax: sill !== null && h !== null ? sill + h : null, swing: valueOrNull(o.swing) });
  }
  const obstacles: SceneBox[] = [];
  for (const ob of room.obstacles) {
    const f = geo.frames[idx.get(ob.placement.wallId) ?? -1];
    const off = valueOrNull(ob.placement.offsetMm);
    const w = valueOrNull(ob.widthMm);
    const d = valueOrNull(ob.depthMm);
    const h = valueOrNull(ob.heightMm);
    const e = valueOrNull(ob.elevationMm);
    if (!f || off === null || w === null || d === null || h === null || e === null || !placeSpanOnWall(f, off, w).ok) {
      unplaced.push({ id: ob.id, kind: 'obstacle', reason: 'position ou dimension inconnue (non représenté, jamais supposé)' });
      continue;
    }
    obstacles.push({ id: ob.id, label: ob.label, kind: 'obstacle', footprint: wallRectangle(f, off, w, d).map(p3), zMin: e, zMax: e + h, family: null, state: ob.state });
  }
  return {
    format: SCENE_FORMAT,
    units: 'mm',
    frame: 'pièce : origine = début du mur 1, x le long du mur 1, y vers l’intérieur (vue de dessus), z vers le haut depuis le sol fini',
    traceStatus: geo.trace.status,
    walls,
    openings,
    obstacles,
    modules: content.layout.modules.map(sceneModule),
    unplaced,
    ...(content.layout.frontSystem ? { frontSystem: content.layout.frontSystem.handle } : {}),
  };
}

/** Empreinte de la scène : prouve que 2D, 3D et dossier dérivent des mêmes coordonnées (PRD T09, M02-10). */
export async function sceneDigest(scene: Scene): Promise<string> {
  return `sha256:${await sha256Hex(canonicalJson(scene))}`;
}

/**
 * Projection GÉOMÉTRIQUE seule de la scène : murs, ouvertures, éléments fixes, modules (id, pose, dimensions,
 * élévation, emprise). Exclut libellés, étiquettes, état, présentation (matières, ambiance, décor) : un changement
 * esthétique ne peut pas la modifier (PRD V7-09, V9-S09, CHARTE). O(n).
 */
export function geometryOf(scene: Scene): unknown {
  return {
    units: scene.units,
    walls: scene.walls.map((w) => ({ id: w.id, a: w.a, b: w.b, heightMm: w.heightMm })),
    openings: scene.openings.map((o) => ({ id: o.id, wallId: o.wallId, a: o.a, b: o.b, zMin: o.zMin, zMax: o.zMax })),
    obstacles: scene.obstacles.map((o) => ({ id: o.id, footprint: o.footprint, zMin: o.zMin, zMax: o.zMax })),
    modules: scene.modules.map((m) => ({
      id: m.id, xMm: m.xMm, yMm: m.yMm, rotationDeg: m.rotationDeg, widthMm: m.widthMm, depthMm: m.depthMm,
      heightMm: m.heightMm, elevationMm: m.elevationMm, footprint: m.footprint,
    })),
  };
}

/** Empreinte géométrique (distincte de `sceneDigest`, qui couvre toute la représentation). */
export async function geometryHash(scene: Scene): Promise<string> {
  return `sha256:${await sha256Hex(canonicalJson(geometryOf(scene)))}`;
}

/* ------------------------------- Objets spatiaux (OBJ-01) ------------------------------- */

export type Confidence = 'verified' | 'declared' | 'assumed' | 'synthetic' | 'unknown';

export interface SpatialObject {
  readonly id: string;
  readonly kind: 'opening' | 'obstacle' | 'module';
  readonly label: string;
  /** Position (mm) du point de référence ; null si inconnue. */
  readonly positionMm: { readonly x: number; readonly y: number; readonly z: number | null } | null;
  readonly dimensionsMm: { readonly width: number | null; readonly depth: number | null; readonly height: number | null };
  readonly source: { readonly type: string; readonly ref: string | null };
  readonly state: 'existing' | 'projected';
  readonly confidence: Confidence;
  readonly mobility: 'fixed' | 'movable' | 'unknown';
  readonly verification: string;
}

export function confidenceOf(p: Provenance, isUnknown = false): Confidence {
  if (isUnknown) return 'unknown';
  if (p.verificationStatus === 'verified_by_professional') return 'verified';
  if (p.sourceType === 'preset_assumption') return 'assumed';
  if (p.sourceType === 'fixture_synthetic') return 'synthetic';
  return 'declared';
}

/** Vue « objet spatial » commune (Atelier 02 §2). O(n). */
export function spatialObjects(content: Pick<ProjectContent, 'room' | 'layout'>, geo: RoomGeometryInput): SpatialObject[] {
  const scene = buildScene(content, geo);
  const openingAt = new Map(scene.openings.map((o) => [o.id, o]));
  const obstacleAt = new Map(scene.obstacles.map((o) => [o.id, o]));
  const out: SpatialObject[] = [];
  for (const o of content.room.openings) {
    const s = openingAt.get(o.id);
    const anyUnknown = [o.offsetMm, o.widthMm, o.heightMm, o.sillHeightMm].some((x) => x.kind === 'unknown');
    out.push({
      id: o.id, kind: 'opening', label: o.type,
      positionMm: s ? { x: s.a.x, y: s.a.y, z: s.zMin } : null,
      dimensionsMm: { width: valueOrNull(o.widthMm), depth: null, height: valueOrNull(o.heightMm) },
      source: { type: o.widthMm.provenance.sourceType, ref: o.widthMm.provenance.sourceRef },
      state: 'existing', confidence: confidenceOf(o.widthMm.provenance, anyUnknown), mobility: 'fixed',
      verification: o.widthMm.provenance.verificationStatus,
    });
  }
  for (const ob of content.room.obstacles) {
    const s = obstacleAt.get(ob.id);
    const anyUnknown = [ob.placement.offsetMm, ob.widthMm, ob.depthMm, ob.heightMm, ob.elevationMm].some((x) => x.kind === 'unknown');
    out.push({
      id: ob.id, kind: 'obstacle', label: ob.label,
      positionMm: s ? { x: s.footprint[0]!.x, y: s.footprint[0]!.y, z: s.zMin } : null,
      dimensionsMm: { width: valueOrNull(ob.widthMm), depth: valueOrNull(ob.depthMm), height: valueOrNull(ob.heightMm) },
      source: { type: ob.widthMm.provenance.sourceType, ref: ob.widthMm.provenance.sourceRef },
      state: ob.state, confidence: confidenceOf(ob.widthMm.provenance, anyUnknown), mobility: ob.mobility,
      verification: ob.widthMm.provenance.verificationStatus,
    });
  }
  for (const m of content.layout.modules) {
    out.push({
      id: m.id, kind: 'module', label: m.label,
      positionMm: { x: m.xMm, y: m.yMm, z: m.elevationMm },
      dimensionsMm: { width: m.widthMm, depth: m.depthMm, height: m.heightMm },
      source: { type: m.provenance.sourceType, ref: m.provenance.sourceRef },
      state: m.state, confidence: confidenceOf(m.provenance), mobility: m.mobility,
      verification: m.provenance.verificationStatus,
    });
  }
  return out;
}
export * from './snap';
export * from './exposure';
export * from './dimensions';
export * from './chains';
export * from './exterior-dims';
export * from './symbols';
export * from './swing';
