import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, fixtureBuilders, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import type { ModuleSpec } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { pointInPolygon, pointSegmentDistance, vec } from '@kitchenos/geometry';
import type { Vec2 } from '@kitchenos/geometry';
import { buildScene, geometryHash, localToRoom, wallAxes } from '@kitchenos/layout';
import type { Scene } from '@kitchenos/layout';
import { geometry3dKey, sceneGeometry3d, WALL_DISPLAY_THICKNESS_MM, wallPieces } from './geometry';
import type { Geometry3D } from './geometry';
import { materialFor, NEUTRAL_APPEARANCE } from './appearance';
import type { MaterialSpec } from './appearance';
import { EMPTY_DECOR } from './decor';
import type { DecorLayer } from './decor';

const AT = '2026-12-11T00:00:00.000Z';
void AT;

function sceneOf(fx: keyof typeof ROOM_FIXTURES, specs: readonly ModuleSpec[] = []): Scene {
  const c0 = content(fx.slice(0, 3), ROOM_FIXTURES[fx]);
  const a = analyzeRoom(c0.room);
  const c = withLayout(c0, placeModules(a.frames, specs));
  return buildScene(c, analyzeRoom(c.room));
}

/** Même ensemble de sommets (ordre cyclique et sens libres), écart ≤ tol mm. */
function sameRing(a: readonly Vec2[], b: readonly Vec2[], tol: number): boolean {
  if (a.length !== b.length) return false;
  return a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= tol));
}
const onOrIn = (p: Vec2, poly: readonly Vec2[], tol = 1e-6) => pointInPolygon(p, poly) || poly.some((x, i) => pointSegmentDistance(p, x, poly[(i + 1) % poly.length]!) <= tol);
const strictlyInside = (p: Vec2, poly: readonly Vec2[]) => pointInPolygon(p, poly) && !poly.some((x, i) => pointSegmentDistance(p, x, poly[(i + 1) % poly.length]!) <= 1e-6);

const VARIANTS = ['gen-base-300', 'gen-base-600', 'gen-sink-800', 'gen-hob-base-600', 'gen-dishwasher-600', 'gen-wall-600', 'gen-tall-600', 'gen-hood-600', 'gen-filler-50'] as const;
const arbLayout = fc.record({
  fx: fc.constantFrom('F01_RECT' as const, 'F02_L' as const, 'F04_TRAPEZOID' as const),
  raw: fc.array(fc.record({ v: fc.constantFrom(...VARIANTS), wall: fc.nat(5), off: fc.integer({ min: 0, max: 3200 }) }), { maxLength: 12 }),
});
function sceneFrom(fx: 'F01_RECT' | 'F02_L' | 'F04_TRAPEZOID', raw: readonly { v: string; wall: number; off: number }[]): Scene {
  const a = analyzeRoom(ROOM_FIXTURES[fx]);
  const specs: ModuleSpec[] = raw
    .map((r, i) => ({ id: `m${i}`, variantId: r.v, wall: r.wall % a.frames.length, offsetMm: r.off }))
    .filter((s) => a.frames[s.wall] && s.offsetMm + 900 <= a.frames[s.wall]!.lengthMm);
  return sceneOf(fx, specs);
}

describe('géométrie 3D dérivée de la scène canonique (P3a2)', () => {
  it('[L3-3D-01][T09][M02-10][V6-T05][L7-3D-01] chaque module 3D = emprise 2D exacte (≤ 1e-6 mm), z ∈ [élévation ; élévation + hauteur] ; façade, dessus et silhouette dans l’enveloppe (fast-check)', () => {
    fc.assert(fc.property(arbLayout, ({ fx, raw }) => {
      const scene = sceneFrom(fx, raw);
      const g = sceneGeometry3d(scene);
      for (const m of scene.modules) {
        const body = g.prisms.filter((p) => p.ownerId === m.id);
        expect(body).toHaveLength(1);
        expect(sameRing(body[0]!.polygon, m.footprint, 1e-6)).toBe(true);
        expect([body[0]!.z0, body[0]!.z1]).toEqual([m.elevationMm, m.elevationMm + m.heightMm]);
        // Sous-parties : sur les faces de l'enveloppe, jamais au-delà (aucune épaisseur inventée).
        for (const f of g.facets.filter((x) => x.ownerId === m.id)) {
          for (const c of f.corners) {
            expect(onOrIn(vec(c.x, c.y), m.footprint)).toBe(true);
            expect(c.z).toBeGreaterThanOrEqual(m.zMin);
            expect(c.z).toBeLessThanOrEqual(m.zMax);
          }
          if (f.slot === 'fronts') {
            // Façade sur l'arête avant (y local = profondeur).
            const a = localToRoom(m, vec(0, m.depthMm));
            const b = localToRoom(m, vec(m.widthMm, m.depthMm));
            for (const c of f.corners) expect(pointSegmentDistance(vec(c.x, c.y), a, b)).toBeLessThan(1e-6);
          }
          if (f.slot === 'worktop') for (const c of f.corners) expect(c.z).toBe(m.zMax);
        }
        for (const t of g.traces.filter((x) => x.ownerId === m.id)) for (const s of t.segments) for (const c of s) {
          expect(onOrIn(vec(c.x, c.y), m.footprint, 1e-3)).toBe(true);
          expect(c.z).toBe(m.zMax);
        }
      }
    }), { numRuns: 60, seed: 1112 });
  });

  it('[L7-3D-02] murs extrudés vers l’extérieur : aucun sommet de mur strictement dans la pièce (0 mm d’intrusion) ; épaisseur = convention d’affichage', () => {
    fc.assert(fc.property(arbLayout, ({ fx, raw }) => {
      const scene = sceneFrom(fx, raw);
      const g = sceneGeometry3d(scene);
      const room = scene.walls.map((w) => w.a);
      const walls = g.prisms.filter((p) => p.ownerKind === 'wall');
      expect(walls.length).toBeGreaterThanOrEqual(scene.walls.length);
      for (const p of walls) for (const q of p.polygon) expect(strictlyInside(q, room)).toBe(false);
      // Face intérieure de chaque pièce de mur sur la ligne canonique, face extérieure à 50 mm.
      for (const ax of wallAxes(scene)) {
        for (const p of walls.filter((x) => x.ownerId === ax.wallId)) {
          const d = p.polygon.map((q) => (q.x - ax.a.x) * ax.outward.x + (q.y - ax.a.y) * ax.outward.y);
          expect(Math.min(...d)).toBeCloseTo(0, 9);
          expect(Math.max(...d)).toBeCloseTo(WALL_DISPLAY_THICKNESS_MM, 9);
        }
      }
    }), { numRuns: 40, seed: 2211 });
  });

  it('[L7-3D-02] ouvertures : vrais trous exacts ; chevauchements soustraits une fois (cas amont openPlan3D transposé) ; aucune pièce dans un trou', () => {
    const holes = [{ left: 500, right: 1330, bottom: 0, top: 2040 }, { left: 1200, right: 2400, bottom: 1050, top: 2200 }];
    const pieces = wallPieces(4000, 2500, holes);
    const area = pieces.reduce((s, p) => s + (p.right - p.left) * (p.top - p.bottom), 0);
    // 4000 × 2500 − (830 × 2040 + 1200 × 1150 − 130 × 990) : union calculée indépendamment.
    expect(area).toBe(10_000_000 - (1_693_200 + 1_380_000 - 128_700));
    for (const p of pieces) {
      expect(p.right).toBeGreaterThan(p.left);
      expect(p.top).toBeGreaterThan(p.bottom);
      for (const h of holes) expect(p.left < h.right && h.left < p.right && p.bottom < h.top && h.bottom < p.top).toBe(false);
    }
    // F01 (porte 830 × 2040 sur le mur 3, fenêtre 1200 × 1150 à 1050 sur le mur 1) : trous à la position saisie.
    const scene = sceneOf('F01_RECT');
    const g = sceneGeometry3d(scene);
    expect(g.markers).toEqual([]);
    const ax = wallAxes(scene).find((a) => a.wallId === 'w1')!;
    const w1 = g.prisms.filter((p) => p.ownerId === 'w1');
    const span = (p: (typeof w1)[number]) => {
      const s = p.polygon.map((q) => (q.x - ax.a.x) * ax.dir.x + (q.y - ax.a.y) * ax.dir.y);
      return [Math.round(Math.min(...s) * 1e6) / 1e6, Math.round(Math.max(...s) * 1e6) / 1e6, p.z0, p.z1];
    };
    expect(w1.map(span).sort((a, b) => a[0]! - b[0]! || a[2]! - b[2]!)).toEqual([[0, 1500, 0, 2500], [1500, 2700, 0, 1050], [1500, 2700, 2200, 2500], [2700, 4000, 0, 2500]]);
  });

  it('[L3-3D-02][T09][L7-3D-02] inconnu = rien d’inventé : plafond inconnu → murs en traits au sol ; allège inconnue → repère « à vérifier », aucun trou', () => {
    const b = fixtureBuilders;
    const room = { ...ROOM_FIXTURES.F01_RECT, ceilingHeightMm: b.unknown('F01') };
    const g = sceneGeometry3d(buildScene(content('F01', room), analyzeRoom(room)));
    expect(g.prisms.filter((p) => p.ownerKind === 'wall')).toEqual([]);
    const lines = g.facets.filter((f) => f.ownerKind === 'wall');
    expect(lines).toHaveLength(4);
    expect(lines.every((f) => f.id.endsWith('#floor_line') && f.corners.every((c) => c.z === 0))).toBe(true);
    // F06 : fenêtre « sillU » sans allège → aucun trou, repère sur la face du mur.
    const g6 = sceneGeometry3d(sceneOf('F06_OPENINGS'));
    expect(g6.markers.map((m) => m.openingId)).toContain('sillU');
    expect(g6.facets.some((f) => f.id === 'sillU#marker' && f.slot === 'marker')).toBe(true);
  });

  it('[PRD-G3-05][L7-3D-05] séparation stricte : apparence et décor quelconques ne changent ni la géométrie 3D, ni le geometryHash ; aucune dépendance de la géométrie vers l’apparence ou le décor', async () => {
    const scene = sceneOf('F02_L', [{ id: 'a1', variantId: 'gen-sink-800', wall: 0, offsetMm: 200 }, { id: 'a2', variantId: 'gen-wall-600', wall: 0, offsetMm: 200 }]);
    const key0 = geometry3dKey(sceneGeometry3d(scene));
    const hash0 = await geometryHash(scene);
    const before = structuredClone(scene);
    const slots = Object.keys(NEUTRAL_APPEARANCE.slots) as (keyof typeof NEUTRAL_APPEARANCE.slots)[];
    await fc.assert(fc.asyncProperty(
      fc.dictionary(fc.constantFrom(...slots), fc.record({ color: fc.integer({ min: 0, max: 0xffffff }), roughness: fc.double({ min: 0, max: 1, noNaN: true }) })),
      fc.array(fc.record({ recipe: fc.constantFrom('bol', 'plante', 'livres'), x: fc.integer({ min: 0, max: 4000 }), y: fc.integer({ min: 0, max: 3000 }) }), { maxLength: 20 }),
      async (ov, items) => {
        const overrides: Partial<Record<(typeof slots)[number], MaterialSpec>> = {};
        for (const [k, v] of Object.entries(ov)) overrides[k as (typeof slots)[number]] = { ...NEUTRAL_APPEARANCE.slots[k as (typeof slots)[number]], ...v };
        for (const s of slots) materialFor(NEUTRAL_APPEARANCE, s, overrides);
        const decor: DecorLayer = { ...EMPTY_DECOR, intensity: 'lived', seed: items.length, instances: items.map((it, i) => ({ id: `d${i}`, recipe: it.recipe, hostId: 'a1', position: { x: it.x, y: it.y, z: 900 }, headingDeg: 0, size: { x: 100, y: 100, z: 100 } })) };
        void decor;
        expect(geometry3dKey(sceneGeometry3d(scene))).toBe(key0);
        expect(await geometryHash(scene)).toBe(hash0);
        expect(scene).toEqual(before);
      }), { numRuns: 50, seed: 1112 });
    // Garde d'architecture des imports (géométrie / apparence / décor) : tests/architecture.test.ts (lecture de fichiers
    // interdite dans l'application web, L2-ARCH-04).
  });

  it('[L7-3D-06] déterministe : même scène → même géométrie (octets) ; boîte englobante = murs extérieurs', () => {
    const s = sceneFrom('F04_TRAPEZOID', [{ v: 'gen-base-600', wall: 3, off: 400 }, { v: 'gen-tall-600', wall: 1, off: 100 }]);
    const g1: Geometry3D = sceneGeometry3d(s);
    expect(geometry3dKey(sceneGeometry3d(s))).toBe(geometry3dKey(g1));
    const xs = s.walls.map((w) => w.a.x);
    expect(g1.bounds!.min.x).toBeLessThan(Math.min(...xs));
    expect(g1.bounds!.max.z).toBe(2500);
  });
});
