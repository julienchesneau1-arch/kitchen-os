/**
 * Repli SANS WebGL : vue axonométrique SVG statique (4 orientations), projetée depuis la MÊME géométrie 3D que la vue
 * WebGL. Faces triées par l'algorithme du peintre (de la plus lointaine à la plus proche) ; murs situés entre
 * l'observateur et la pièce masqués (comme la vue « maison de poupée »).
 *
 * Vue indicative, non cotée : les cotes du plan font foi. O(F log F), F = nombre de faces.
 */
import type { Vec2 } from '@kitchenos/geometry';
import type { Geometry3D, SurfaceSlot, Vec3 } from './geometry';

export interface AxoFace {
  readonly key: string;
  readonly ownerId: string;
  readonly slot: SurfaceSlot;
  readonly points: readonly Vec2[];
  /** Ombrage relatif (0 = dessus, 1 = face sombre), pour un relief lisible sans éclairage. */
  readonly shade: number;
}

export interface AxoView {
  readonly angleIndex: number;
  readonly faces: readonly AxoFace[];
  readonly viewBox: readonly [number, number, number, number];
}

const COS30 = Math.cos(Math.PI / 6);

/** Projection : rotation autour de z puis axonométrie isométrique. Renvoie (écran x, écran y, profondeur). */
function projector(angleIndex: number, cx: number, cy: number) {
  const th = Math.PI / 4 + (angleIndex % 4) * (Math.PI / 2);
  const c = Math.cos(th);
  const s = Math.sin(th);
  return (p: Vec3) => {
    const x = (p.x - cx) * c - (p.y - cy) * s;
    const y = (p.x - cx) * s + (p.y - cy) * c;
    // Observateur du côté y' négatif, en hauteur : plus loin (y' grand) = plus haut à l'écran ; z vers le haut.
    return { sx: x * COS30, sy: -y * 0.5 - p.z, depth: y - p.z * 0.001 };
  };
}

export function axonometricView(g: Geometry3D, angleIndex: number, hidden: ReadonlySet<string> = new Set()): AxoView {
  if (!g.bounds) return { angleIndex, faces: [], viewBox: [0, 0, 1, 1] };
  const cx = (g.bounds.min.x + g.bounds.max.x) / 2;
  const cy = (g.bounds.min.y + g.bounds.max.y) / 2;
  const P = projector(angleIndex, cx, cy);
  const th = Math.PI / 4 + (angleIndex % 4) * (Math.PI / 2);
  // Vecteur « vers l'observateur » dans le plan de la pièce (y' négatif).
  const toViewer = { x: -Math.sin(th), y: -Math.cos(th) };
  const faces: { f: AxoFace; depth: number; order: number }[] = [];
  const push = (key: string, ownerId: string, slot: SurfaceSlot, pts3: readonly Vec3[], shade: number, order: number) => {
    const pr = pts3.map(P);
    const depth = pr.reduce((acc, q) => acc + q.depth, 0) / pr.length;
    faces.push({ f: { key, ownerId, slot, points: pr.map((q) => ({ x: q.sx, y: q.sy })), shade }, depth, order });
  };
  for (const f of g.facets) if (f.slot === 'floor') push(f.id, f.ownerId, f.slot, f.corners, 0, 0);
  for (const p of g.prisms) {
    if (p.ownerKind === 'wall' && hidden.has(p.ownerId)) continue;
    const n = p.polygon.length;
    for (let i = 0; i < n; i++) {
      const a = p.polygon[i]!;
      const b = p.polygon[(i + 1) % n]!;
      // Normale sortante d'une arête CCW : (dy, −dx).
      const nx = b.y - a.y;
      const ny = -(b.x - a.x);
      const facing = nx * toViewer.x + ny * toViewer.y;
      if (facing <= 0) continue;
      const shade = 0.25 + 0.5 * (1 - facing / (Math.hypot(nx, ny) || 1));
      push(`${p.id}#s${i}`, p.ownerId, p.slot, [{ x: a.x, y: a.y, z: p.z0 }, { x: b.x, y: b.y, z: p.z0 }, { x: b.x, y: b.y, z: p.z1 }, { x: a.x, y: a.y, z: p.z1 }], shade, 1);
    }
    push(`${p.id}#top`, p.ownerId, p.slot, p.polygon.map((q) => ({ x: q.x, y: q.y, z: p.z1 })), 0, 2);
  }
  for (const f of g.facets) {
    if (f.slot === 'floor') continue;
    if (f.ownerKind === 'wall' && hidden.has(f.ownerId)) continue;
    push(f.id, f.ownerId, f.slot, f.corners, 0.1, 3);
  }
  // Peintre : du plus loin au plus proche ; à profondeur égale, sol < côtés < dessus < surfaces posées.
  faces.sort((u, v) => (u.f.slot === 'floor' ? -1 : 0) - (v.f.slot === 'floor' ? -1 : 0) || v.depth - u.depth || u.order - v.order || (u.f.key < v.f.key ? -1 : 1));
  const xs = faces.flatMap((q) => q.f.points.map((p) => p.x));
  const ys = faces.flatMap((q) => q.f.points.map((p) => p.y));
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const pad = Math.max(w, h) * 0.04;
  return { angleIndex, faces: faces.map((q) => q.f), viewBox: [minX - pad, minY - pad, w + 2 * pad, h + 2 * pad] };
}
