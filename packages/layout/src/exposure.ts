/**
 * Faces visibles d'un module (catalogue universel R9) : SUGGESTION par voisinage, jamais une décision.
 * Une face est couverte si une bande de 1 mm contre elle recoupe un autre module de hauteur commune, ou sort de la pièce (mur).
 * Le résultat porte `confirmed: false` : l'utilisateur ou le professionnel confirme, puis seulement une joue peut être proposée.
 * O(n²) sur les modules (n petit), O(n·p) pour le contour.
 */
import type { PlacedModule } from '@kitchenos/domain';
import type { Vec2 } from '@kitchenos/geometry';
import { convexPenetrationMm, intervalsOverlap, pointInPolygon, vec } from '@kitchenos/geometry';
import { footprint, localToRoom } from './index';

export type ExposedSide = 'left' | 'right' | 'back';
export interface ExposureSuggestion {
  readonly moduleId: string;
  readonly side: ExposedSide;
  readonly exposed: boolean;
  readonly coveredBy: string | null;
  readonly confirmed: false;
}

const STRIP_MM = 1;
const EPS = 1e-6;

export function suggestExposedSides(modules: readonly PlacedModule[], roomPolygon: readonly Vec2[] | null): ExposureSuggestion[] {
  const fps = modules.map((m) => ({ m, fp: footprint(m), z0: m.elevationMm, z1: m.elevationMm + m.heightMm }));
  const out: ExposureSuggestion[] = [];
  for (const { m, z0, z1 } of fps) {
    const strips: [ExposedSide, readonly Vec2[]][] = [
      ['left', [vec(-STRIP_MM, 0), vec(0, 0), vec(0, m.depthMm), vec(-STRIP_MM, m.depthMm)]],
      ['right', [vec(m.widthMm, 0), vec(m.widthMm + STRIP_MM, 0), vec(m.widthMm + STRIP_MM, m.depthMm), vec(m.widthMm, m.depthMm)]],
      ['back', [vec(0, -STRIP_MM), vec(m.widthMm, -STRIP_MM), vec(m.widthMm, 0), vec(0, 0)]],
    ];
    for (const [side, local] of strips) {
      const strip = local.map((p) => localToRoom(m, p));
      const c = localToRoom(m, vec((local[0]!.x + local[2]!.x) / 2, (local[0]!.y + local[2]!.y) / 2));
      let coveredBy: string | null = roomPolygon !== null && !pointInPolygon(c, roomPolygon) ? 'wall' : null;
      for (const o of fps) {
        if (coveredBy !== null) break;
        if (o.m.id === m.id || intervalsOverlap(z0, z1, o.z0, o.z1) <= EPS) continue;
        if (convexPenetrationMm(strip, o.fp) > EPS) coveredBy = o.m.id;
      }
      out.push({ moduleId: m.id, side, exposed: coveredBy === null, coveredBy, confirmed: false });
    }
  }
  return out;
}
