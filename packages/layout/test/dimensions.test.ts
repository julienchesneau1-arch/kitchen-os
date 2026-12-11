import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import type { Vec2 } from '@kitchenos/geometry';
import { add, scale, segmentsIntersect, vec } from '@kitchenos/geometry';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { PlacedModule } from '@kitchenos/domain';
import type { Clearance, Scene } from '../src/index';
import { buildScene, footprint, moduleClearances, poseForClearance } from '../src/index';

// F01 : rectangle 4000 × 3000 (mur 1 = y 0 de x 0 à 4000, mur 2 = x 4000, mur 3 = y 3000, mur 4 = x 0).
const F01 = content('F01', ROOM_FIXTURES.F01_RECT);
const geo01 = analyzeRoom(F01.room);
const sceneOf = (mods: readonly PlacedModule[], c = F01, geo = geo01): Scene => buildScene(withLayout(c, mods), geo);
const bySide = (cs: readonly Clearance[]) => Object.fromEntries(cs.map((c) => [c.side, c]));
const free = (id: string, variantId: string, xMm: number, yMm: number, rotationDeg: number): PlacedModule =>
  moduleFromVariant({ catalog: GENERIC_CATALOG, variant: variantById(GENERIC_CATALOG, variantId)!, id, at: '2026-12-10T00:00:00.000Z', placement: { xMm, yMm, rotationDeg } });

/** Oracle indépendant : premier t (pas 1 mm puis dichotomie 1e-4) où l'emprise translatée coupe un segment. */
function oracle(poly: readonly Vec2[], d: Vec2, segs: readonly (readonly [Vec2, Vec2])[], max = 9000): number | null {
  const hits = (t: number) => {
    const q = poly.map((p) => add(p, scale(d, t)));
    return q.some((a, i) => segs.some(([s0, s1]) => segmentsIntersect(a, q[(i + 1) % q.length]!, s0, s1)));
  };
  if (hits(0)) return 0;
  let prev = 0;
  for (let t = 1; t <= max; t += 1) {
    if (hits(t)) {
      let lo = prev;
      let hi = t;
      while (hi - lo > 1e-4) { const m = (lo + hi) / 2; if (hits(m)) hi = m; else lo = m; }
      return hi;
    }
    prev = t;
  }
  return null;
}

describe('cotes d’implantation', () => {
  it('[L6-DIM-01][V9-S01] module adossé : cotes aux murs et au voisin exactes, cible nommée ; meuble haut ignoré par le meuble bas', () => {
    const mods = placeModules(geo01.frames, [
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 1000 },
      { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 2000 },
      { id: 'h1', variantId: 'gen-wall-600', wall: 0, offsetMm: 1000 },
    ]);
    const s = sceneOf(mods);
    const b1 = bySide(moduleClearances(s, 'b1'));
    expect(b1.left).toMatchObject({ distanceMm: 1000, target: { kind: 'wall', id: s.walls[3]!.id } });
    expect(b1.right).toMatchObject({ distanceMm: 400, target: { kind: 'module', id: 'b2' } });
    expect(b1.back).toMatchObject({ distanceMm: 0, target: { kind: 'wall', id: s.walls[0]!.id } });
    expect(b1.front).toMatchObject({ distanceMm: 2400, target: { kind: 'wall', id: s.walls[2]!.id } });
    // Angle : la cote gauche nomme le mur qui arrête (mur 4), pas celui le long duquel le module glisse (mur 1).
    // Segment de cote : longueur = cote, porté par la direction du côté.
    const L = Math.hypot(b1.right!.to.x - b1.right!.from.x, b1.right!.to.y - b1.right!.from.y);
    expect(L).toBeCloseTo(400, 6);
    // Le meuble haut, au-dessus de b1, ne compte pas pour le meuble bas (et réciproquement) ; il voit les murs.
    const h1 = bySide(moduleClearances(s, 'h1'));
    expect(h1.right).toMatchObject({ distanceMm: 2400, target: { kind: 'wall' } });
    expect(bySide(moduleClearances(s, 'b2')).left).toMatchObject({ distanceMm: 400, target: { kind: 'module', id: 'b1' } });
    // Module inconnu → aucune cote.
    expect(moduleClearances(s, 'absent')).toEqual([]);
  });

  it('[L6-DIM-02][V9-S01] sans obstacle dans une direction (relevé ouvert) : cote absente, jamais 0', () => {
    const s = sceneOf([free('x', 'gen-base-600', 1000, 1000, 0)]);
    const open: Scene = { ...s, walls: s.walls.slice(0, 1) };
    const c = bySide(moduleClearances(open, 'x'));
    expect(c.back).toMatchObject({ distanceMm: 1000 });
    expect(c.left).toBeUndefined();
    expect(c.right).toBeUndefined();
    expect(c.front).toBeUndefined();
  });

  it('[L6-DIM-03] cotes = premier contact d’un oracle indépendant (balayage + dichotomie), pièces droite et trapèze, caps quelconques', () => {
    const rooms = [
      { c: F01, geo: geo01 },
      { c: content('F04', ROOM_FIXTURES.F04_TRAPEZOID), geo: analyzeRoom(ROOM_FIXTURES.F04_TRAPEZOID) },
    ];
    fc.assert(fc.property(
      fc.integer({ min: 0, max: 1 }), fc.integer({ min: 900, max: 2600 }), fc.integer({ min: 900, max: 2000 }), fc.constantFrom(0, 90, 180, 270, 37, 123.45),
      (ri, x, y, rot) => {
        const { c, geo } = rooms[ri]!;
        const neighbour = free('n', 'gen-base-400', 300, 2300, 0);
        const m = free('m', 'gen-base-600', x, y, rot);
        const s = sceneOf([m, neighbour], c, geo);
        const segs: [Vec2, Vec2][] = [
          ...s.walls.map((w) => [w.a, w.b] as [Vec2, Vec2]),
          ...footprint(neighbour).map((p, i, q) => [p, q[(i + 1) % q.length]!] as [Vec2, Vec2]),
        ];
        const poly = footprint(m);
        // Départ sans contact (sinon la cote vaut 0 par définition, déjà couverte).
        if (oracle(poly, vec(0, 0), segs, 0) === 0) return;
        for (const cl of moduleClearances(s, 'm')) {
          const o = oracle(poly, cl.dir, segs);
          expect(o).not.toBeNull();
          expect(Math.abs(cl.distanceMm - o!)).toBeLessThan(2e-3);
        }
      },
    ), { numRuns: 200, seed: 20261210 });
  });

  it('[L6-DIM-04][V9-S01] édition au clavier : la cote demandée est obtenue, position entière, jamais plus près que demandé ; refus explicites', () => {
    const [b1] = placeModules(geo01.frames, [{ id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 1000 }]);
    const s = sceneOf([b1!]);
    const e = poseForClearance(s, 'b1', 'left', 250);
    expect(e).toEqual({ ok: true, pose: { xMm: 250, yMm: 0, rotationDeg: 0 }, expectedMm: 250 });
    const after = bySide(moduleClearances(sceneOf([{ ...b1!, ...(e.ok ? e.pose : {}) }]), 'b1'));
    expect(after.left!.distanceMm).toBe(250);
    expect(after.right!.distanceMm).toBe(4000 - 250 - 600);
    // S'éloigner fonctionne aussi (cote plus grande) ; dos au mur : la façade s'éloigne librement (contact non bloquant).
    expect(poseForClearance(s, 'b1', 'left', 1500)).toMatchObject({ ok: true, pose: { xMm: 1500, yMm: 0 } });
    expect(poseForClearance(s, 'b1', 'back', 100)).toMatchObject({ ok: true, pose: { xMm: 1000, yMm: 100 }, expectedMm: 100 });
    expect(poseForClearance(s, 'b1', 'left', -1)).toEqual({ ok: false, reason: 'cote négative : le module traverserait la cible' });
    expect(poseForClearance(s, 'b1', 'left', Number.NaN)).toMatchObject({ ok: false });
    expect(poseForClearance(s, 'absent', 'left', 10)).toMatchObject({ ok: false });
    // Cap oblique : position entière, cote recalculée jamais inférieure à la demande, écart d'arrondi borné et rendu.
    fc.assert(fc.property(fc.constantFrom(37, 123.45, 211.11), fc.integer({ min: 50, max: 600 }), fc.constantFrom<Clearance['side']>('left', 'right', 'front', 'back'), (rot, want, side) => {
      const m = free('o', 'gen-base-600', 2000, 1500, rot);
      const r = poseForClearance(sceneOf([m]), 'o', side, want);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(Number.isInteger(r.pose.xMm) && Number.isInteger(r.pose.yMm)).toBe(true);
      const at = (x: number, y: number) => bySide(moduleClearances(sceneOf([{ ...m, xMm: x, yMm: y }]), 'o'))[side]?.distanceMm;
      const got = at(r.pose.xMm, r.pose.yMm)!;
      expect(got).toBeGreaterThanOrEqual(want - 1e-6);
      expect(got).toBe(r.expectedMm);
      // Optimalité (recalcul indépendant) : aucun point entier voisin admissible ne donne une cote plus proche de la demande.
      // L'écart d'arrondi n'a pas de borne fixe : face à un mur droit, il atteint 1/|cos θ| mm pour un cap θ oblique.
      const c0 = bySide(moduleClearances(sceneOf([m]), 'o'))[side]!;
      const raw = add(vec(m.xMm, m.yMm), scale(c0.dir, c0.distanceMm - want));
      for (let i = -1; i <= 2; i++) for (let j = -1; j <= 2; j++) {
        const v = at(Math.floor(raw.x) + i, Math.floor(raw.y) + j);
        if (v !== undefined && v >= want - 1e-6) expect(got).toBeLessThanOrEqual(v + 1e-6);
      }
    }), { numRuns: 120, seed: 20261210 });
  });
});
