/**
 * Passage scène → maillages 3D, PUR (aucune dépendance à three) : la vue WebGL ne fait qu'instancier ces boîtes.
 * Toute boîte dérive de l'EMPRISE de la scène (même source que le plan 2D et le dossier, PRD T09 / M02-10).
 *
 * Repères : pièce (x, y, z-haut, mm) → three (X = x, Y = z, Z = −y), en mètres.
 * Une rotation θ (CCW vue de dessus) devient rotation.y = θ (rad) : (cos θ, sin θ) ↦ (cos θ, 0, −sin θ).
 */
import type { Scene } from '@kitchenos/layout';
import type { Vec2 } from '@kitchenos/geometry';

export interface MeshSpec {
  readonly id: string;
  readonly kind: 'module' | 'obstacle' | 'wall' | 'opening' | 'floor_line';
  /** Dimensions de boîte (m) : largeur (x local), hauteur, profondeur (y local). */
  readonly size: readonly [number, number, number];
  /** Centre (m) dans le repère three. */
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  readonly family: string | null;
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4 + 0;
const M = 1 / 1000;
/** Épaisseur conventionnelle d'affichage des murs (représentation, pas une donnée du relevé). */
export const WALL_DISPLAY_THICKNESS_MM = 50;

function boxFromQuad(q: readonly Vec2[]): { cx: number; cy: number; w: number; d: number; theta: number } {
  const [p0, p1, , p3] = q as [Vec2, Vec2, Vec2, Vec2];
  const cx = (q[0]!.x + q[1]!.x + q[2]!.x + q[3]!.x) / 4;
  const cy = (q[0]!.y + q[1]!.y + q[2]!.y + q[3]!.y) / 4;
  return { cx, cy, w: Math.hypot(p1.x - p0.x, p1.y - p0.y), d: Math.hypot(p3.x - p0.x, p3.y - p0.y), theta: Math.atan2(p1.y - p0.y, p1.x - p0.x) };
}

/** O(murs + ouvertures + obstacles + modules). */
export function meshSpecs(scene: Scene): MeshSpec[] {
  const out: MeshSpec[] = [];
  for (const w of scene.walls) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const theta = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
    // Hauteur inconnue : trait au sol (jamais une hauteur inventée).
    const h = w.heightMm ?? 0;
    out.push({
      id: w.id, kind: w.heightMm === null ? 'floor_line' : 'wall', family: null,
      size: [r4(len * M), r4(Math.max(h, 10) * M), r4(WALL_DISPLAY_THICKNESS_MM * M)],
      position: [r4(((w.a.x + w.b.x) / 2) * M), r4((Math.max(h, 10) / 2) * M), r4((-(w.a.y + w.b.y) / 2) * M)],
      rotationY: r4(theta),
    });
  }
  for (const o of scene.openings) {
    const len = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
    const z0 = o.zMin ?? 0;
    const z1 = o.zMax ?? z0 + 10;
    out.push({
      id: o.id, kind: 'opening', family: o.type,
      size: [r4(len * M), r4(Math.max(z1 - z0, 10) * M), r4((WALL_DISPLAY_THICKNESS_MM + 10) * M)],
      position: [r4(((o.a.x + o.b.x) / 2) * M), r4(((z0 + z1) / 2) * M), r4((-(o.a.y + o.b.y) / 2) * M)],
      rotationY: r4(Math.atan2(o.b.y - o.a.y, o.b.x - o.a.x)),
    });
  }
  for (const b of [...scene.obstacles, ...scene.modules]) {
    const q = boxFromQuad(b.footprint);
    out.push({
      id: b.id, kind: b.kind, family: b.family,
      size: [r4(q.w * M), r4((b.zMax - b.zMin) * M), r4(q.d * M)],
      position: [r4(q.cx * M), r4(((b.zMin + b.zMax) / 2) * M), r4(-q.cy * M)],
      rotationY: r4(q.theta),
    });
  }
  return out;
}
