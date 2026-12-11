/**
 * Chaînes de segments par mur (P3a1, PRD-G2-02) : projection de la scène sur l'axe de chaque mur.
 *
 * Une seule source pour la cotation extérieure (Studio, W0 SVG, PDF) et, en P3a2, le cadrage des élévations 3D.
 * Pur et déterministe. O(n log n) par mur (tri des événements), n = modules + ouvertures adjacents.
 *
 * Conventions (hypothèse métier à valider par des concepteurs, D-R11-33) :
 * - « bas » : meubles posés au sol (familles base, tall, fileur d'élévation nulle) ;
 * - « hauts » : meubles hauts (famille wall, fileur surélevé) + colonnes (tall), qui occupent aussi ce niveau ;
 * - un îlot n'est adossé à aucun mur : il n'entre dans aucune chaîne (ses distances restent les cotes du module sélectionné).
 */
import type { Vec2 } from '@kitchenos/geometry';
import { dot, length, scale, signedArea, sub, vec } from '@kitchenos/geometry';
import type { Scene, SceneModule } from './index';

export type ChainRole = 'base' | 'upper' | 'openings' | 'total';
export type SegmentKind = 'module' | 'gap' | 'overlap' | 'opening' | 'pier' | 'total';

export interface ChainSegment {
  /** Abscisses le long du mur (mm, depuis son sommet de départ), exactes (aucun arrondi). */
  readonly fromMm: number;
  readonly toMm: number;
  readonly kind: SegmentKind;
  /** Modules ou ouvertures couvrant le segment (plusieurs = chevauchement, signalé et jamais masqué). */
  readonly refIds: readonly string[];
}

export interface WallChain {
  readonly wallId: string;
  readonly wallIndex: number;
  readonly role: ChainRole;
  readonly lengthMm: number;
  /** Partition ordonnée et contiguë de [0 ; longueur] : la somme des segments vaut la longueur, exactement. */
  readonly segments: readonly ChainSegment[];
}

export interface WallAxis {
  readonly wallId: string;
  readonly wallIndex: number;
  readonly a: Vec2;
  readonly b: Vec2;
  readonly dir: Vec2;
  /** Normale vers l'extérieur de la pièce. */
  readonly outward: Vec2;
  readonly lengthMm: number;
}

/**
 * Distance au mur (mm) sous laquelle un bord de module est considéré adossé : contact H-12 (≤ 1 mm) et recul
 * d'arrondi de cap sur mur oblique (≤ 1,5 mm, D-R11-13). Association de cotation seulement, jamais un verdict.
 */
export const CHAIN_ON_WALL_TOL_MM = 2;
/** Fusion des abscisses distantes de moins de 2 µm (précision de la scène : 1 µm). */
const MERGE_MM = 0.002;

/** Axes des murs, normale extérieure orientée par le sens du polygone (CCW → extérieur à droite). O(murs). */
export function wallAxes(scene: Scene): WallAxis[] {
  const ccw = signedArea(scene.walls.map((w) => w.a)) >= 0;
  const out: WallAxis[] = [];
  scene.walls.forEach((w, i) => {
    const d = sub(w.b, w.a);
    const L = length(d);
    if (L <= 0) return;
    const dir = scale(d, 1 / L);
    const right = vec(dir.y, -dir.x);
    out.push({ wallId: w.id, wallIndex: i, a: w.a, b: w.b, dir, outward: ccw ? right : scale(right, -1), lengthMm: L });
  });
  return out;
}

interface Interval { readonly from: number; readonly to: number; readonly id: string }

/** Intervalle occupé le long du mur par un module dont un bord est adossé à ce mur ; null sinon. */
function moduleInterval(ax: WallAxis, m: SceneModule): Interval | null {
  const fp = m.footprint;
  const inward = scale(ax.outward, -1);
  let adjacent = false;
  for (let k = 0; k < fp.length && !adjacent; k++) {
    const p = fp[k]!;
    const q = fp[(k + 1) % fp.length]!;
    const dp = dot(sub(p, ax.a), inward);
    const dq = dot(sub(q, ax.a), inward);
    if (Math.abs(dp) > CHAIN_ON_WALL_TOL_MM || Math.abs(dq) > CHAIN_ON_WALL_TOL_MM) continue;
    const sp = dot(sub(p, ax.a), ax.dir);
    const sq = dot(sub(q, ax.a), ax.dir);
    const lo = Math.max(0, Math.min(sp, sq));
    const hi = Math.min(ax.lengthMm, Math.max(sp, sq));
    if (hi - lo > MERGE_MM) adjacent = true;
  }
  if (!adjacent) return null;
  const s = fp.map((p) => dot(sub(p, ax.a), ax.dir));
  const from = Math.max(0, Math.min(...s));
  const to = Math.min(ax.lengthMm, Math.max(...s));
  return to - from > MERGE_MM ? { from, to, id: m.id } : null;
}

const isUpper = (m: SceneModule): boolean => m.family === 'wall' || m.family === 'tall' || (m.family === 'filler' && m.elevationMm > 0);
const isBase = (m: SceneModule): boolean => m.family === 'base' || m.family === 'tall' || (m.family === 'filler' && m.elevationMm === 0);

/**
 * Partition de [0 ; L] par balayage d'événements. Segments non couverts = `free`, couverts une fois = `one`,
 * plusieurs fois = `overlap`. O(k log k).
 */
function partition(L: number, iv: readonly Interval[], one: SegmentKind, free: SegmentKind): ChainSegment[] {
  const ev: { x: number; d: 1 | -1; id: string }[] = [];
  for (const i of iv) ev.push({ x: i.from, d: 1, id: i.id }, { x: i.to, d: -1, id: i.id });
  ev.sort((p, q) => p.x - q.x || p.d - q.d || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  const active = new Set<string>();
  const segs: ChainSegment[] = [];
  let x = 0;
  const emit = (to: number) => {
    if (to - x <= MERGE_MM) return;
    const ids = [...active].sort();
    segs.push({ fromMm: x, toMm: to, kind: ids.length === 0 ? free : ids.length === 1 ? one : 'overlap', refIds: ids });
    x = to;
  };
  for (const e of ev) {
    emit(e.x);
    if (e.d === 1) active.add(e.id);
    else active.delete(e.id);
  }
  emit(L);
  // Le dernier segment se termine exactement à L ; les bornes sont partagées (somme exacte = L).
  if (segs.length === 0) return [{ fromMm: 0, toMm: L, kind: free, refIds: [] }];
  const last = segs[segs.length - 1]!;
  if (last.toMm !== L) segs[segs.length - 1] = { ...last, toMm: L };
  return segs;
}

const sameSegments = (a: readonly ChainSegment[], b: readonly ChainSegment[]): boolean =>
  a.length === b.length && a.every((s, i) => {
    const t = b[i]!;
    return Math.abs(s.fromMm - t.fromMm) <= MERGE_MM && Math.abs(s.toMm - t.toMm) <= MERGE_MM && s.kind === t.kind;
  });

/**
 * Chaînes de chaque mur, de l'intérieur vers l'extérieur : bas, hauts (si différente des bas), ouvertures (si le mur
 * en porte), total. Relevé non fermé → aucune chaîne (jamais de cote sur un plan non traçable).
 */
export function wallChains(scene: Scene): WallChain[] {
  if (scene.traceStatus !== 'closed' || scene.walls.length < 3) return [];
  const out: WallChain[] = [];
  for (const ax of wallAxes(scene)) {
    const L = ax.lengthMm;
    const base: Interval[] = [];
    const upper: Interval[] = [];
    for (const m of scene.modules) {
      const iv = moduleInterval(ax, m);
      if (!iv) continue;
      if (isBase(m)) base.push(iv);
      if (isUpper(m)) upper.push(iv);
    }
    const ops: Interval[] = [];
    for (const o of scene.openings) {
      if (o.wallId !== ax.wallId) continue;
      const s0 = dot(sub(o.a, ax.a), ax.dir);
      const s1 = dot(sub(o.b, ax.a), ax.dir);
      ops.push({ from: Math.max(0, Math.min(s0, s1)), to: Math.min(L, Math.max(s0, s1)), id: o.id });
    }
    const push = (role: ChainRole, segments: ChainSegment[]) => out.push({ wallId: ax.wallId, wallIndex: ax.wallIndex, role, lengthMm: L, segments });
    const baseSegs = base.length ? partition(L, base, 'module', 'gap') : null;
    if (baseSegs) push('base', baseSegs);
    if (upper.length) {
      const up = partition(L, upper, 'module', 'gap');
      if (!baseSegs || !sameSegments(up, baseSegs)) push('upper', up);
    }
    if (ops.length) push('openings', partition(L, ops, 'opening', 'pier'));
    push('total', [{ fromMm: 0, toMm: L, kind: 'total', refIds: [] }]);
  }
  return out;
}
