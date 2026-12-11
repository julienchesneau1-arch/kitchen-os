/**
 * Aimantation déterministe (PRD V9 §interaction, scénario S06). PUR, O(murs + modules) par appel.
 *
 * - Candidats : mur (dos adossé), voisin (côte à côte, même cap), axe (centre aligné), grille.
 * - Seuil exprimé en PIXELS écran puis converti en mm selon le zoom courant (même geste, même ressenti).
 * - Choix stable : rang de nature, puis distance, puis ordre de génération (aucun hasard, aucun ex aequo flottant).
 * - Hystérésis : le candidat retenu au pas précédent reste retenu tant qu'il est à moins de seuil + hystérésis.
 * - La pose est TOUJOURS recalculée depuis le point d'ancrage brut (aucun cumul de deltas entre deux pas).
 * - Désactivable ; une saisie millimétrique (inspecteur, clavier) ne passe jamais par l'aimantation.
 */
import type { PlacedModule } from '@kitchenos/domain';
import type { Vec2, WallFrame } from '@kitchenos/geometry';
import { add, dot, rigid, scale, sub, vec } from '@kitchenos/geometry';
import type { Placement } from './index';
import { localToRoom, placeOnWall, roundAway } from './index';

export type SnapKind = 'neighbour' | 'wall' | 'axis' | 'grid';
export const SNAP_RANK: Readonly<Record<SnapKind, number>> = Object.freeze({ neighbour: 0, wall: 1, axis: 2, grid: 3 });

export interface SnapCandidate {
  readonly kind: SnapKind;
  /** Référence stable de la cible (mur, module et côté, axe, grille). */
  readonly ref: string;
  readonly pose: Placement;
  /** Distance (mm) entre la pose brute et la pose aimantée, mesurée sur l'élément qui aimante. */
  readonly distanceMm: number;
  readonly order: number;
}

export interface SnapOptions {
  readonly enabled: boolean;
  /** Seuil en pixels écran (défaut 12 px). */
  readonly thresholdPx?: number;
  /** Échelle courante : millimètres de pièce par pixel écran (> 0). */
  readonly mmPerPx: number;
  /** Hystérésis en pixels (défaut 6 px). */
  readonly hysteresisPx?: number;
  /** Pas de grille (mm) ; 0 ou absent = pas de grille. */
  readonly gridMm?: number;
  /** Candidat retenu au pas précédent du même geste. */
  readonly previous?: Pick<SnapCandidate, 'kind' | 'ref'> | null;
}

export interface SnapResult {
  readonly pose: Placement;
  readonly chosen: SnapCandidate | null;
  readonly candidates: readonly SnapCandidate[];
  readonly thresholdMm: number;
}

type Mod = Pick<PlacedModule, 'widthMm' | 'depthMm' | 'family' | 'rotationDeg'>;
type Other = Pick<PlacedModule, 'id' | 'xMm' | 'yMm' | 'rotationDeg' | 'widthMm' | 'depthMm' | 'family'>;

const r0 = (n: number): number => Math.round(n) + 0;
const normRot = (r: number): number => {
  const x = Math.round((((r % 360) + 360) % 360) * 100) / 100;
  return x >= 360 ? 0 : x + 0;
};
const sameHeading = (a: number, b: number): boolean => Math.abs(normRot(a - b)) < 0.01 || Math.abs(normRot(a - b) - 360) < 0.01;

/** Pose libre (aucune aimantation) d'un module dont le centre d'emprise est `centre`, cap conservé. */
export function freePose(m: Mod, centre: Vec2): Placement {
  const o = sub(centre, rigid(vec(m.widthMm / 2, m.depthMm / 2), m.rotationDeg, vec(0, 0)));
  return { xMm: r0(o.x), yMm: r0(o.y), rotationDeg: normRot(m.rotationDeg) };
}

/** Candidats « mur » : mêmes conditions que l'aimantation historique (centre dans l'étendue du mur, module plus court que le mur). */
export function wallCandidates(frames: readonly (WallFrame | null)[], m: Mod, centre: Vec2, maxMm: number, start = 0): SnapCandidate[] {
  if (m.family === 'island') return [];
  const out: SnapCandidate[] = [];
  frames.forEach((f, i) => {
    if (!f) return;
    const rel = sub(centre, f.start);
    const along = dot(rel, f.dir);
    const d = Math.abs(dot(rel, f.inward) - m.depthMm / 2);
    if (d > maxMm || along < 0 || along > f.lengthMm || m.widthMm > f.lengthMm) return;
    // Mur oblique : `placeOnWall` arrondit l'origine au mm entier vers la pièce, ce qui la décale jusqu'à ~1,5 mm le long
    // du mur ; recalculer `off` depuis ce centre pouvait gagner 1 mm par ré-aimantage (dérive, L6-SNAP-02). On retient,
    // parmi les abscisses voisines, la pose dont le centre est le plus proche du centre brut : une pose déjà adossée se
    // retrouve donc elle-même (point fixe). Départage : écart quantifié au µm, puis abscisse la plus proche de l'idéal.
    const maxOff = Math.floor(f.lengthMm) - m.widthMm;
    const ideal = Math.min(Math.max(along - m.widthMm / 2, 0), maxOff);
    let pose: Placement | null = null;
    let best = Infinity;
    for (let k = -2; k <= 2; k++) {
      const off = Math.min(Math.max(Math.round(ideal) + k, 0), maxOff);
      const p = placeOnWall(f, off, 0, m.widthMm);
      const c = poseCentre(m, p);
      const e = Math.round(Math.hypot(c.x - centre.x, c.y - centre.y) * 1e3) * 1e3 + Math.abs(off - ideal);
      if (e < best) { best = e; pose = p; }
    }
    out.push({ kind: 'wall', ref: `wall:${i}`, pose: pose!, distanceMm: d, order: start + out.length });
  });
  return out;
}

/**
 * Candidats « voisin » : côté gauche ou droit du module contre le côté opposé d'un module de même cap,
 * dos alignés. Évalué depuis la pose de référence (adossée si un mur aimante, libre sinon).
 */
export function neighbourCandidates(others: readonly Other[], m: Mod, ref: Placement, maxMm: number, start = 0, wall: WallFrame | null = null): SnapCandidate[] {
  if (m.family === 'island') return [];
  const out: SnapCandidate[] = [];
  for (const n of others) {
    if (n.family === 'island' || !sameHeading(n.rotationDeg, ref.rotationDeg)) continue;
    // Repère du voisin : x le long de sa largeur, y vers sa façade.
    const local = rigid(sub(vec(ref.xMm, ref.yMm), vec(n.xMm, n.yMm)), -n.rotationDeg, vec(0, 0));
    const back = Math.abs(local.y);
    if (back > maxMm) continue;
    for (const [side, x] of [['right', n.widthMm], ['left', -m.widthMm]] as const) {
      const d = Math.abs(local.x - x);
      if (d > maxMm) continue;
      const p = localToRoom({ xMm: n.xMm, yMm: n.yMm, rotationDeg: n.rotationDeg, widthMm: n.widthMm, depthMm: n.depthMm }, vec(x, 0));
      // Arrondi sans pénétration : ni dans le voisin (côté choisi), ni derrière la ligne de dos (mur).
      const ax = rigid(vec(side === 'right' ? 1 : -1, 0), n.rotationDeg, vec(0, 0));
      const front = rigid(vec(0, 1), n.rotationDeg, vec(0, 0));
      // Mur d'adossement connu : le dos du module (deux coins) reste du côté pièce malgré l'arrondi de cap.
      let base = p;
      const normals = [ax, front];
      if (wall) {
        const dirN = rigid(vec(1, 0), n.rotationDeg, vec(0, 0));
        const depth = (c: Vec2) => dot(sub(c, wall.start), wall.inward);
        const lack = -Math.min(depth(p), depth(add(p, scale(dirN, m.widthMm))));
        if (lack > 0) base = add(p, scale(wall.inward, lack));
        normals.push(wall.inward);
      }
      const q = roundAway(base, normals);
      out.push({ kind: 'neighbour', ref: `module:${n.id}:${side}`, pose: { xMm: q.x, yMm: q.y, rotationDeg: normRot(n.rotationDeg) }, distanceMm: Math.hypot(d, back), order: start + out.length });
    }
  }
  return out;
}

/** Candidats « axe » : centre aligné (x ou y de la pièce) sur le centre d'un autre module ; l'autre coordonnée est conservée. */
export function axisCandidates(others: readonly Other[], m: Mod, centre: Vec2, maxMm: number, start = 0): SnapCandidate[] {
  const out: SnapCandidate[] = [];
  for (const n of others) {
    const c = localToRoom(n, vec(n.widthMm / 2, n.depthMm / 2));
    const dx = Math.abs(centre.x - c.x);
    const dy = Math.abs(centre.y - c.y);
    if (dx <= maxMm) out.push({ kind: 'axis', ref: `axis:x:${n.id}`, pose: freePose(m, vec(c.x, centre.y)), distanceMm: dx, order: start + out.length });
    if (dy <= maxMm) out.push({ kind: 'axis', ref: `axis:y:${n.id}`, pose: freePose(m, vec(centre.x, c.y)), distanceMm: dy, order: start + out.length });
  }
  return out;
}

export function gridCandidate(m: Mod, centre: Vec2, gridMm: number, order: number): SnapCandidate | null {
  if (!(gridMm > 0)) return null;
  const raw = freePose(m, centre);
  const g = { xMm: r0(Math.round(raw.xMm / gridMm) * gridMm), yMm: r0(Math.round(raw.yMm / gridMm) * gridMm), rotationDeg: raw.rotationDeg };
  return { kind: 'grid', ref: `grid:${gridMm}`, pose: g, distanceMm: Math.hypot(g.xMm - raw.xMm, g.yMm - raw.yMm), order };
}

/**
 * Ordre total : rang de nature, distance, puis conservation du cap courant (angle : deux murs à égale distance donnent
 * la même emprise avec deux caps — on ne fait jamais pivoter un meuble sur une égalité), puis ordre de génération.
 */
// Distances quantifiées au micromètre : le bruit flottant d'une rotation (1e-13 mm) ne départage jamais deux candidats.
const qd = (d: number): number => Math.round(d * 1e3);
const beforeFor = (rotationDeg: number) => (a: SnapCandidate, b: SnapCandidate): number =>
  SNAP_RANK[a.kind] - SNAP_RANK[b.kind] ||
  qd(a.distanceMm) - qd(b.distanceMm) ||
  Number(!sameHeading(a.pose.rotationDeg, rotationDeg)) - Number(!sameHeading(b.pose.rotationDeg, rotationDeg)) ||
  a.order - b.order;

/** Centre d'emprise d'une pose (inverse de `freePose`). */
export function poseCentre(m: Pick<Mod, 'widthMm' | 'depthMm'>, pose: Placement): Vec2 {
  return localToRoom({ ...pose, widthMm: m.widthMm, depthMm: m.depthMm }, vec(m.widthMm / 2, m.depthMm / 2));
}

const samePlacement = (a: Placement, b: Placement): boolean => a.xMm === b.xMm && a.yMm === b.yMm && a.rotationDeg === b.rotationDeg;

/**
 * Pose aimantée d'un module dont le centre d'emprise BRUT (ancrage du geste + déplacement du pointeur) est `centre`.
 * `others` = modules déjà posés, hors module déplacé.
 *
 * Point fixe (D-R11-18) : une pose aimantée sur une grille ou un axe peut tomber dans le seuil d'une cible plus forte
 * (mur, voisin). On ré-aimante donc depuis la pose obtenue jusqu'à stabilité : à rang égal le candidat précédent est
 * conservé, sinon seul un rang plus fort peut le remplacer → au plus 3 promotions + 1 confirmation (4 rangs).
 * Garantie testée : ré-aimanter la pose retournée, avec ou sans candidat précédent, la laisse inchangée.
 */
export function snapPose(frames: readonly (WallFrame | null)[], others: readonly Other[], m: Mod, centre: Vec2, opts: SnapOptions): SnapResult {
  let r = snapOnce(frames, others, m, centre, opts);
  for (let i = 0; i < 4 && r.chosen; i++) {
    // Ré-aimantage du meuble tel qu'il serait posé : cap de la pose obtenue.
    const placed = { ...m, rotationDeg: r.pose.rotationDeg };
    const next = snapOnce(frames, others, placed, poseCentre(placed, r.pose), { ...opts, previous: r.chosen });
    if (!next.chosen || samePlacement(next.pose, r.pose)) break;
    r = next;
  }
  return r;
}

function snapOnce(frames: readonly (WallFrame | null)[], others: readonly Other[], m: Mod, centre: Vec2, opts: SnapOptions): SnapResult {
  const raw = freePose(m, centre);
  const thresholdMm = Math.max(0, (opts.thresholdPx ?? 12) * opts.mmPerPx);
  if (!opts.enabled || !(opts.mmPerPx > 0)) return { pose: raw, chosen: null, candidates: [], thresholdMm };
  const wide = thresholdMm + Math.max(0, (opts.hysteresisPx ?? 6) * opts.mmPerPx);
  const walls = wallCandidates(frames, m, centre, wide);
  const bestWall = walls.filter((c) => c.distanceMm <= thresholdMm || (opts.previous?.kind === 'wall' && opts.previous.ref === c.ref)).sort(beforeFor(m.rotationDeg))[0];
  const ref = bestWall?.pose ?? raw;
  const all = [
    ...neighbourCandidates(others, m, ref, wide, walls.length, bestWall ? (frames[Number(bestWall.ref.slice(5))] ?? null) : null),
    ...walls,
  ];
  all.push(...axisCandidates(others, m, centre, wide, all.length));
  const g = gridCandidate(m, centre, opts.gridMm ?? 0, all.length);
  if (g) all.push(g);
  const prev = opts.previous ?? null;
  const isPrev = (c: SnapCandidate): boolean => prev !== null && c.kind === prev.kind && c.ref === prev.ref;
  // Hystérésis : le candidat précédent reste admis jusqu'à seuil + hystérésis ; les autres jusqu'au seuil.
  const allowed = all.filter((c) => c.distanceMm <= thresholdMm || isPrev(c)).sort(beforeFor(m.rotationDeg));
  const keep = allowed.find(isPrev);
  // Stabilité : le précédent l'emporte sur tout candidat de même nature ; une nature plus forte le remplace.
  const best = allowed[0] ?? null;
  const chosen = keep && best && SNAP_RANK[best.kind] >= SNAP_RANK[keep.kind] ? keep : best;
  return { pose: chosen?.pose ?? raw, chosen, candidates: allowed, thresholdMm };
}
