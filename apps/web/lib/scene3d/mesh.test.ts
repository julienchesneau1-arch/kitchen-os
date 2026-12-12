import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { pointInPolygon, signedArea } from '@kitchenos/geometry';
import type { Vec2 } from '@kitchenos/geometry';
import { buildScene } from '@kitchenos/layout';
import type { Scene } from '@kitchenos/layout';
import { sceneGeometry3d } from './geometry';
import { meshBatches, moduleEdges, ownerAt, prismEdges, triangulate } from './mesh';
import type { MeshBatch } from './mesh';
import { FRAME_WINDOW, FrameMonitor, forcedTier, pixelRatioFor, SETTLE_FRAMES } from './quality';

const IMPL: readonly ImplantationId[] = ['LIN', 'L', 'U', 'ILOT', 'OBL', 'STRESS100'];
const sceneOf = (id: ImplantationId): Scene => {
  const c = implantationContent(id, (room) => analyzeRoom(room).frames);
  return buildScene(c, analyzeRoom(c.room));
};
const triArea = (a: Vec2, b: Vec2, c: Vec2) => ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
/** Triangles (sommets 3D) d'une plage de lot. */
function trianglesOf(b: MeshBatch, first: number, count: number) {
  const out: [number, number, number][][] = [];
  for (let t = first; t < first + count; t++) {
    const p = b.positions;
    out.push([0, 1, 2].map((k) => [p[t * 9 + k * 3]!, p[t * 9 + k * 3 + 1]!, p[t * 9 + k * 3 + 2]!] as [number, number, number]));
  }
  return out;
}
/** Point dans le polygone ou sur son bord (tolérance 1e-3 mm, arrondi float32). */
function inOrOn(p: Vec2, poly: readonly Vec2[], tol = 1e-3): boolean {
  if (pointInPolygon(p, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)) <= tol) return true;
  }
  return false;
}

describe('maillage 3D pur : triangulation, lots, propriétaires (P3a2)', () => {
  it('[L7-3D-07] triangulation par oreilles : n − 2 triangles, aire exacte, orientation conservée (pièces L, U, oblique, polygones aléatoires en étoile)', () => {
    for (const id of ['L', 'U', 'OBL'] as const) {
      const poly = sceneOf(id).walls.map((w) => w.a);
      const tris = triangulate(poly);
      expect(tris).toHaveLength(poly.length - 2);
      const sum = tris.reduce((s, [i, j, k]) => s + triArea(poly[i]!, poly[j]!, poly[k]!), 0);
      expect(Math.abs(sum - signedArea(poly))).toBeLessThan(1e-6 * Math.abs(signedArea(poly)));
      for (const [i, j, k] of tris) expect(Math.sign(triArea(poly[i]!, poly[j]!, poly[k]!))).toBe(Math.sign(signedArea(poly)));
    }
    // Polygones étoilés simples (rayons aléatoires, angles croissants), dans les deux sens de parcours.
    fc.assert(fc.property(fc.array(fc.integer({ min: 200, max: 3000 }), { minLength: 3, maxLength: 24 }), fc.boolean(), (radii, cw) => {
      let poly: Vec2[] = radii.map((r, i) => ({ x: r * Math.cos((2 * Math.PI * i) / radii.length), y: r * Math.sin((2 * Math.PI * i) / radii.length) }));
      if (cw) poly = poly.reverse();
      const tris = triangulate(poly);
      const sum = tris.reduce((s, [i, j, k]) => s + triArea(poly[i]!, poly[j]!, poly[k]!), 0);
      return tris.length === poly.length - 2 && Math.abs(sum - signedArea(poly)) <= 1e-6 * Math.abs(signedArea(poly)) + 1e-6;
    }), { numRuns: 300, seed: 1211 });
  });

  it('[L7-3D-01][L7-3D-08] chaque triangle d’un module reste DANS son enveloppe canonique (emprise × [zMin ; zMax]) ; dessus = aire de l’emprise', () => {
    for (const id of IMPL) {
      const scene = sceneOf(id);
      const { meshes } = meshBatches(sceneGeometry3d(scene));
      const byId = new Map(scene.modules.map((m) => [m.id, m]));
      const topArea = new Map<string, number>();
      for (const b of meshes) for (const r of b.owners) {
        const m = byId.get(r.ownerId);
        if (!m) continue;
        for (const tri of trianglesOf(b, r.firstTriangle, r.triangleCount)) {
          for (const [x, y, z] of tri) {
            expect(inOrOn({ x, y }, m.footprint), `${id} ${m.id} (${x};${y}) hors emprise`).toBe(true);
            expect(z).toBeGreaterThanOrEqual(m.zMin - 1e-3);
            expect(z).toBeLessThanOrEqual(m.zMax + 1e-3);
          }
          if (b.slot === 'carcass' && tri.every((v) => Math.abs(v[2] - m.zMax) < 1e-3)) {
            topArea.set(m.id, (topArea.get(m.id) ?? 0) + Math.abs(triArea({ x: tri[0]![0], y: tri[0]![1] }, { x: tri[1]![0], y: tri[1]![1] }, { x: tri[2]![0], y: tri[2]![1] })));
          }
        }
      }
      for (const m of scene.modules) expect(Math.abs((topArea.get(m.id) ?? 0) - Math.abs(signedArea(m.footprint)))).toBeLessThan(1);
    }
  });

  it('[L7-3D-02] normales des côtés de prismes sortantes ; murs : aucun triangle à l’intérieur de la pièce', () => {
    for (const id of ['LIN', 'L', 'U', 'OBL'] as const) {
      const scene = sceneOf(id);
      const room = scene.walls.map((w) => w.a);
      const { meshes } = meshBatches(sceneGeometry3d(scene));
      for (const b of meshes.filter((x) => !x.doubleSided)) {
        for (let t = 0; t < b.positions.length / 9; t++) {
          const nz = b.normals[t * 9 + 2]!;
          if (Math.abs(nz) > 0.5) continue;
          const c = { x: (b.positions[t * 9]! + b.positions[t * 9 + 3]! + b.positions[t * 9 + 6]!) / 3, y: (b.positions[t * 9 + 1]! + b.positions[t * 9 + 4]! + b.positions[t * 9 + 7]!) / 3 };
          const n = { x: b.normals[t * 9]!, y: b.normals[t * 9 + 1]! };
          const o = ownerAt(b, t)!;
          const body = sceneGeometry3d(scene).prisms.find((p) => p.ownerId === o.ownerId && p.polygon.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 1e6))!;
          // Un pas de 1 mm le long de la normale sort du prisme.
          const inside = (p: Vec2) => pointInPolygon(p, body.polygon);
          if (o.ownerKind === 'module') expect(inside({ x: c.x + n.x, y: c.y + n.y })).toBe(false);
          if (b.slot === 'walls') expect(pointInPolygon({ x: c.x + n.x * 0.5, y: c.y + n.y * 0.5 }, room) && pointInPolygon({ x: c.x - n.x * 0.5, y: c.y - n.y * 0.5 }, room)).toBe(false);
        }
      }
    }
  });

  it('[L7-3D-04] table triangle → propriétaire : recherche dichotomique = parcours linéaire sur chaque triangle', () => {
    const { meshes } = meshBatches(sceneGeometry3d(sceneOf('STRESS100')));
    for (const b of meshes) {
      const linear = (t: number) => b.owners.find((r) => t >= r.firstTriangle && t < r.firstTriangle + r.triangleCount) ?? null;
      for (let t = -1; t <= b.positions.length / 9; t++) expect(ownerAt(b, t)).toBe(linear(t));
    }
  });

  it('[L7-PERF-02] nombre de lots borné indépendamment du nombre de modules (100 modules : même ordre que 10) ; conflits dans un lot distinct', () => {
    const lots = (id: ImplantationId) => {
      const s = sceneOf(id);
      const r = meshBatches(sceneGeometry3d(s));
      return { s, n: r.meshes.length + r.lines.length };
    };
    const u = lots('U');
    const stress = lots('STRESS100');
    expect(stress.s.modules.length).toBeGreaterThanOrEqual(100);
    // Lots : par mur (≤ 2 : volumes, surfaces) + emplacements (sol, caissons, façades, plan, élément fixe, repère) + traits.
    expect(stress.n).toBeLessThanOrEqual(2 * stress.s.walls.length + 8);
    expect(u.n).toBeLessThanOrEqual(2 * u.s.walls.length + 8);
    const s = sceneOf('L');
    const victim = s.modules[1]!.id;
    const { meshes } = meshBatches(sceneGeometry3d(s), { conflicted: new Set([victim]) });
    const owners = (c: boolean) => new Set(meshes.filter((b) => b.conflict === c).flatMap((b) => b.owners.map((r) => r.ownerId)));
    expect([...owners(true)]).toEqual([victim]);
    expect(owners(false).has(victim)).toBe(false);
    // Contour du prisme : 3 arêtes par côté (bas, haut, montant), 6 flottants chacune.
    const body = sceneGeometry3d(s).prisms.find((p) => p.id === `${victim}#body`)!;
    expect(prismEdges(body).length).toBe(body.polygon.length * 3 * 6);
    // Joints : un seul tampon pour tous les meubles (somme exacte des contours), restriction aux conflits.
    const gS = sceneGeometry3d(stress.s);
    const bodies = gS.prisms.filter((p) => p.ownerKind === 'module' && p.id === `${p.ownerId}#body`);
    expect(bodies.length).toBe(stress.s.modules.length);
    expect(moduleEdges(gS).length).toBe(bodies.reduce((n, p) => n + p.polygon.length * 18, 0));
    expect(moduleEdges(sceneGeometry3d(s), new Set([victim]))).toEqual(prismEdges(body));
    expect(moduleEdges(sceneGeometry3d(s), new Set())).toHaveLength(0);
  });

  it('[L7-PERF-03] qualité adaptative : descente d’un cran si p95 > 33 ms sur 60 images, jamais de remontée, pauses ignorées ; palier imposé par l’URL', () => {
    expect(pixelRatioFor(0, 3)).toBe(2);
    expect(pixelRatioFor(0, 1)).toBe(1);
    expect(pixelRatioFor(1, 3)).toBe(1);
    expect(pixelRatioFor(2, 3)).toBe(0.75);
    const m = new FrameMonitor();
    for (let i = 0; i < 200; i++) expect(m.push(16.7)).toBe(0);
    // 3 images lentes sur 60 : p95 encore sous le budget ; la 4e fait descendre d'un cran.
    for (let i = 0; i < 3; i++) expect(m.push(45)).toBe(0);
    expect(m.push(45)).toBe(1);
    // Fenêtre remise à zéro : il faut une nouvelle fenêtre complète pour descendre encore.
    for (let i = 0; i < FRAME_WINDOW - 1; i++) expect(m.push(45)).toBe(1);
    expect(m.push(45)).toBe(2);
    for (let i = 0; i < 200; i++) m.push(80);
    expect(m.tier).toBe(2);
    for (let i = 0; i < 200; i++) m.push(5);
    expect(m.tier).toBe(2);
    // À-coups isolés (1 image sur 30) et pauses > 500 ms (onglet masqué) : aucune descente.
    const k = new FrameMonitor();
    for (let i = 0; i < 600; i++) k.push(i % 30 === 0 ? 60 : 16);
    for (let i = 0; i < 100; i++) k.push(900);
    expect(k.tier).toBe(0);
    expect(forcedTier('?tier3d=2&verif3d=1')).toBe(2);
    expect(forcedTier('?tier3d=7')).toBeNull();
    expect(forcedTier('')).toBeNull();
  });

  it('[L7-PERF-03][PRD-G5-12] transition (changement de palier, textures en chargement) : images écartées, pas de descente en cascade', () => {
    const m = new FrameMonitor();
    for (let i = 0; i < FRAME_WINDOW; i++) m.push(16.7);
    for (let i = 0; i < 4; i++) m.push(45);
    expect(m.tier).toBe(1);
    // Reconstruction des matières au palier 1 : coûts ponctuels écartés, fenêtre repartie de zéro.
    m.settle();
    for (let i = 0; i < SETTLE_FRAMES; i++) expect(m.push(120)).toBe(1);
    // Ensuite, scène fluide : aucune seconde descente.
    for (let i = 0; i < 4 * FRAME_WINDOW; i++) expect(m.push(16.7)).toBe(1);
    // Une lenteur durable après la transition fait toujours descendre (la pause ne masque pas une scène trop lourde).
    for (let i = 0; i < FRAME_WINDOW; i++) m.push(45);
    expect(m.tier).toBe(2);
    // Textures en chargement : pause renouvelée à chaque image, fenêtre vide, aucune décision.
    const k = new FrameMonitor();
    for (let i = 0; i < 5 * FRAME_WINDOW; i++) { k.settle(); k.push(90); }
    expect(k.tier).toBe(0);
    // `settle` ne raccourcit jamais une pause en cours.
    const j = new FrameMonitor();
    j.settle(100);
    j.settle(5);
    for (let i = 0; i < 99; i++) j.push(90);
    for (let i = 0; i < FRAME_WINDOW; i++) j.push(16.7);
    expect(j.tier).toBe(0);
  });
});
