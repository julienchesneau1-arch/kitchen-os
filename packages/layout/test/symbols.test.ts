import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GENERIC_CATALOG, moduleFromVariant } from '@kitchenos/catalog';
import { pointSegmentDistance, pointInPolygon } from '@kitchenos/geometry';
import type { Vec2 } from '@kitchenos/geometry';
import { planSymbols, sceneModule, SYMBOL_FR } from '../src/index';
import type { PlanPrimitive } from '../src/index';

const AT = '2026-12-11T00:00:00.000Z';
const mod = (variantId: string, placement = { xMm: 1000, yMm: 500, rotationDeg: 0 }) => {
  const variant = GENERIC_CATALOG.variants.find((v) => v.variantId === variantId)!;
  return sceneModule(moduleFromVariant({ catalog: GENERIC_CATALOG, variant, id: 'x1', at: AT, placement }));
};

/** Point dans l'emprise ou sur son bord (tolérance µm). */
const inside = (p: Vec2, fp: readonly Vec2[]) => pointInPolygon(p, fp) || fp.some((a, i) => pointSegmentDistance(p, a, fp[(i + 1) % fp.length]!) < 1e-3);
const points = (q: PlanPrimitive): Vec2[] =>
  q.kind === 'line' ? [q.a, q.b] : q.kind === 'poly' ? [...q.pts] : q.kind === 'circle'
    ? [0, 1, 2, 3].map((k) => ({ x: q.c.x + q.r * Math.cos((k * Math.PI) / 2), y: q.c.y + q.r * Math.sin((k * Math.PI) / 2) }))
    : [q.at];

describe('symboles 2D génériques (PRD-G2-03)', () => {
  it('[PRD-G2-03][L7-SYM-01] un symbole par étiquette fonctionnelle ; rangement, îlot et étiquette inconnue : aucun symbole', () => {
    const names = (id: string) => planSymbols(mod(id)).names;
    expect(names('gen-sink-800')).toEqual(['évier']);
    expect(names('gen-hob-base-600')).toEqual(['plaque de cuisson']); // tiroirs implicites sous la plaque : non doublés
    expect(names('gen-dishwasher-600')).toEqual(['lave-vaisselle']);
    expect(names('gen-tall-oven-600')).toEqual(['four']);
    expect(names('gen-tall-fridge-600')).toEqual(['réfrigérateur']);
    expect(names('gen-hood-600')).toEqual(['hotte']);
    expect(names('gen-base-600-drawers')).toEqual(['tiroirs']);
    expect(names('gen-base-corner-900-end')).toEqual(['angle (partie aveugle)']);
    expect(names('gen-filler-50')).toEqual(['fileur']);
    for (const id of ['gen-base-600', 'gen-wall-600', 'gen-tall-600', 'gen-island-1200']) expect(planSymbols(mod(id)).primitives).toEqual([]);
    const unknown = { ...mod('gen-base-600'), tags: ['mystere'] };
    expect(planSymbols(unknown).primitives).toEqual([]);
    // Lettres génériques seulement (aucun nom ni code fabricant).
    const texts = GENERIC_CATALOG.variants.flatMap((v) => planSymbols(mod(v.variantId)).primitives.filter((q) => q.kind === 'text').map((q) => (q as { text: string }).text));
    expect([...new Set(texts)].sort()).toEqual(['F', 'LV', 'R']);
    expect(Object.keys(SYMBOL_FR).sort()).toEqual(['corner', 'dishwasher', 'drawers', 'filler', 'fridge', 'hob', 'hood', 'oven', 'sink']);
  });

  it('[PRD-G2-03][L7-SYM-02] angle : la diagonale est dans la partie aveugle, déduite de la façade (début ou fin de mur)', () => {
    for (const [id, x0, x1] of [['gen-base-corner-900-end', 300, 900], ['gen-base-corner-900-start', 0, 600]] as const) {
      const m = mod(id, { xMm: 0, yMm: 0, rotationDeg: 0 });
      const xs = planSymbols(m).primitives.flatMap(points).map((p) => p.x);
      expect(Math.min(...xs)).toBeCloseTo(x0, 9);
      expect(Math.max(...xs)).toBeCloseTo(x1, 9);
    }
  });

  it('[PRD-G2-03][L7-SYM-03] propriété (fast-check) : toute variante, toute pose (biais compris) — symbole entièrement dans l\'emprise', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...GENERIC_CATALOG.variants.map((v) => v.variantId)),
        fc.integer({ min: -5000, max: 5000 }), fc.integer({ min: -5000, max: 5000 }), fc.integer({ min: 0, max: 35999 }),
        (id, x, y, r) => {
          const m = mod(id, { xMm: x, yMm: y, rotationDeg: r / 100 });
          for (const q of planSymbols(m).primitives) for (const p of points(q)) expect(inside(p, m.footprint)).toBe(true);
        },
      ),
      { numRuns: 300, seed: 1112 },
    );
  });
});
