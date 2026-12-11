import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { add, distance, pointInPolygon, pointSegmentDistance, scale, vec } from '@kitchenos/geometry';
import type { Vec2 } from '@kitchenos/geometry';
import type { Room } from '@kitchenos/domain';
import { valueOrNull } from '@kitchenos/domain';
import { buildScene, openingSwingSymbols, swingQuarter } from '../src/index';
import type { Scene } from '../src/index';

const sceneOf = (room: Room): Scene => {
  const c = content('SW', room);
  return buildScene(c, analyzeRoom(c.room));
};
const onOrIn = (p: Vec2, poly: readonly Vec2[]) => pointInPolygon(p, poly) || poly.some((a, i) => pointSegmentDistance(p, a, poly[(i + 1) % poly.length]!) < 1e-6);

/** Formule inline de R-LAY-005 AVANT extraction (copie figée, oracle d'isofonctionnalité). */
function legacy(start: Vec2, dir: Vec2, off: number, w: number, hinge: 'wall_start' | 'wall_end') {
  const h = hinge === 'wall_start' ? add(start, scale(dir, off)) : add(start, scale(dir, off + w));
  const u = hinge === 'wall_start' ? dir : scale(dir, -1);
  return { h, u };
}

describe('débattement des ouvertures : source unique règle ↔ plan (PRD-G3-04)', () => {
  it('[PRD-G3-04][L7-SWING-01] swingQuarter reproduit bit à bit la formule inline de R-LAY-005 (fast-check)', () => {
    const coord = fc.double({ min: -1e5, max: 1e5, noNaN: true, noDefaultInfinity: true });
    fc.assert(fc.property(coord, coord, fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), fc.double({ min: 0, max: 1e4, noNaN: true }),
      fc.double({ min: 1, max: 3000, noNaN: true }), fc.constantFrom('wall_start' as const, 'wall_end' as const), (x, y, a, off, w, hinge) => {
        const start = vec(x, y);
        const dir = vec(Math.cos(a), Math.sin(a));
        const n = vec(-dir.y, dir.x);
        const q = swingQuarter(start, dir, n, off, w, hinge);
        const l = legacy(start, dir, off, w, hinge);
        expect([q.h.x, q.h.y, q.u.x, q.u.y]).toEqual([l.h.x, l.h.y, l.u.x, l.u.y]);
        expect(q.n).toBe(n);
        expect(q.r).toBe(w);
      }), { numRuns: 500 });
  });

  it('[PRD-G3-04][L7-SWING-02] F01 : un arc par ouvrant connu, charnière identique à la règle, arc dans la pièce, titre lisible', () => {
    const scene = sceneOf(ROOM_FIXTURES.F01_RECT);
    const frames = analyzeRoom(ROOM_FIXTURES.F01_RECT).frames;
    const syms = openingSwingSymbols(scene);
    expect(syms.map((s) => [s.openingId, s.side, s.dashed])).toEqual([['door1', 'into_room', false], ['win1', 'into_room', true]]);
    const poly = scene.walls.map((w) => w.a);
    for (const s of syms) {
      const o = ROOM_FIXTURES.F01_RECT.openings.find((x) => x.id === s.openingId)!;
      const i = ROOM_FIXTURES.F01_RECT.walls.findIndex((w) => w.id === o.wallId);
      const f = frames[i]!;
      const sw = valueOrNull(o.swing);
      const rule = swingQuarter(f.start, f.dir, f.inward, valueOrNull(o.offsetMm)!, valueOrNull(o.widthMm)!, sw!.hinge as 'wall_start' | 'wall_end');
      // Même charnière et même rayon que le contrôle R-LAY-005 (écart flottant ≤ 1 nm).
      expect(distance(s.leaf[0], rule.h)).toBeLessThan(1e-6);
      expect(distance(s.leaf[0], s.leaf[1])).toBeCloseTo(rule.r, 9);
      expect(s.arc).toHaveLength(13);
      for (const p of s.arc) {
        expect(Math.abs(distance(p, s.leaf[0]) - rule.r)).toBeLessThan(1e-6);
        expect(onOrIn(p, poly)).toBe(true);
      }
      // Arc : de la position fermée (autre bord de baie) à l'extrémité du vantail ouvert.
      const sceneO = scene.openings.find((x) => x.id === s.openingId)!;
      const closed = sw!.hinge === 'wall_start' ? sceneO.b : sceneO.a;
      expect(distance(s.arc[0]!, closed)).toBeLessThan(1e-6);
      expect(distance(s.arc[12]!, s.leaf[1])).toBeLessThan(1e-6);
      expect(s.title).toMatch(/ouverture vers la pièce, charnière côté (début|fin) du mur \(relevé\)$/);
    }
  });

  it('[PRD-G3-04][L7-SWING-03] sens inconnu, charnière inconnue, coulissant, vers l’extérieur, relevé ouvert : rien d’inventé', () => {
    // F06 : swingU inconnu → aucun arc ; les autres ouvrants (sens connu) gardent le leur.
    const s6 = openingSwingSymbols(sceneOf(ROOM_FIXTURES.F06_OPENINGS));
    expect(s6.some((s) => s.openingId === 'swingU')).toBe(false);
    const base = ROOM_FIXTURES.F01_RECT;
    const withSwing = (swing: unknown): Room => ({ ...base, openings: base.openings.map((o) => (o.id === 'door1' ? { ...o, swing: { ...o.swing, value: swing } as unknown as typeof o.swing } : o)) });
    const ids = (r: Room) => openingSwingSymbols(sceneOf(r)).map((s) => s.openingId);
    expect(ids(withSwing({ side: 'sliding', hinge: 'na' }))).toEqual(['win1']);
    expect(ids(withSwing({ side: 'into_room', hinge: 'na' }))).toEqual(['win1']);
    expect(ids(withSwing({ side: 'none', hinge: 'wall_start' }))).toEqual(['win1']);
    // Vers l'extérieur : arc dessiné hors de la pièce (côté extérieur du mur).
    const out = openingSwingSymbols(sceneOf(withSwing({ side: 'out_of_room', hinge: 'wall_start' }))).find((s) => s.openingId === 'door1')!;
    const poly = sceneOf(base).walls.map((w) => w.a);
    expect(out.arc.slice(1).every((p) => !pointInPolygon(p, poly))).toBe(true);
    // Relevé non fermé : côté intérieur indéfini → aucun arc.
    const open: Room = { ...base, walls: base.walls.slice(0, 3) };
    expect(openingSwingSymbols(sceneOf(open))).toEqual([]);
  });
});
