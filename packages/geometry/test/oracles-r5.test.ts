/**
 * Oracles du laboratoire R5 portés en TypeScript (code original, mêmes propriétés, graines figées) — passe P1.
 * Le noyau flottant (axe séparateur) est confronté à un oracle indépendant par ensembles de cellules entières.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Vec2 } from '../src/index';
import { convexPenetrationMm, rigid, vec } from '../src/index';

/** Générateur pseudo-aléatoire déterministe (mulberry32) : mêmes tirages à chaque exécution. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (rnd: () => number, lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
const poly = (b: Box): Vec2[] => [vec(b.x, b.y), vec(b.x + b.w, b.y), vec(b.x + b.w, b.y + b.h), vec(b.x, b.y + b.h)];
const randomBox = (rnd: () => number): Box => ({ x: int(rnd, -10, 10), y: int(rnd, -10, 10), w: int(rnd, 1, 10), h: int(rnd, 1, 10) });

/** Oracle indépendant : cellules unitaires occupées ; profondeur = min(nb de colonnes, nb de lignes) communes. */
function cellOracle(a: Box, b: Box): number {
  const cells = new Set<string>();
  for (let i = a.x; i < a.x + a.w; i++) for (let j = a.y; j < a.y + a.h; j++) cells.add(`${i},${j}`);
  const cols = new Set<number>();
  const rows = new Set<number>();
  for (let i = b.x; i < b.x + b.w; i++) {
    for (let j = b.y; j < b.y + b.h; j++) {
      if (cells.has(`${i},${j}`)) { cols.add(i); rows.add(j); }
    }
  }
  return cols.size === 0 ? 0 : Math.min(cols.size, rows.size);
}
const touches = (a: Box, b: Box): boolean =>
  (a.x + a.w === b.x || b.x + b.w === a.x || a.y + a.h === b.y || b.y + b.h === a.y) && cellOracle(a, b) === 0 &&
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

const move = (p: readonly Vec2[], deg: number, t: Vec2): Vec2[] => p.map((q) => rigid(q, deg, t));

describe('oracles R5 — noyau géométrique', () => {
  it('[L5-OR-01] 5000 paires de rectangles : pénétration SAT = oracle par cellules (intersection ⇔ > 0, contact = 0)', () => {
    const rnd = seeded(78);
    let hits = 0;
    let contacts = 0;
    for (let k = 0; k < 5000; k++) {
      const a = randomBox(rnd);
      const b = randomBox(rnd);
      const expected = cellOracle(a, b);
      expect(convexPenetrationMm(poly(a), poly(b))).toBe(expected);
      if (expected > 0) hits++;
      if (touches(a, b)) contacts++;
    }
    // Les deux classes et le cas limite « contact » sont réellement exercés.
    expect(hits).toBeGreaterThan(500); // 788 avec la graine 78
    expect(5000 - hits).toBeGreaterThan(500);
    expect(contacts).toBeGreaterThan(50);
  });

  it('[L5-OR-03] 3000 paires tournées et translatées ensemble : même verdict et même profondeur que l’oracle ; losange en contact par un sommet = 0', () => {
    const rnd = seeded(23);
    for (let k = 0; k < 3000; k++) {
      const a = randomBox(rnd);
      const b = randomBox(rnd);
      const deg = rnd() * 360;
      const t = vec((rnd() - 0.5) * 10_000, (rnd() - 0.5) * 10_000);
      const scaleMm = 100; // rectangles de 100 mm à 1 m
      const big = (x: Box): Box => ({ x: x.x * scaleMm, y: x.y * scaleMm, w: x.w * scaleMm, h: x.h * scaleMm });
      const got = convexPenetrationMm(move(poly(big(a)), deg, t), move(poly(big(b)), deg, t));
      expect(Math.abs(got - cellOracle(a, b) * scaleMm)).toBeLessThanOrEqual(1e-6);
    }
    // Losange (carré tourné de 45°) : sommet posé sur la face d'un rectangle → contact ; 1 mm plus loin → 1 mm.
    const d = 500;
    const diamond = [vec(d, 0), vec(0, d), vec(-d, 0), vec(0, -d)];
    const at = (x: number) => poly({ x, y: -100, w: 400, h: 200 });
    expect(convexPenetrationMm(diamond, at(d))).toBe(0);
    expect(convexPenetrationMm(diamond, at(d - 1))).toBeCloseTo(1, 9);
    expect(convexPenetrationMm(diamond, at(d + 1))).toBe(0);
  });

  it('[L5-OR-06] invariance par déplacement rigide (fast-check) : pénétration inchangée à 1e-6 mm près', () => {
    const rect = fc.record({ w: fc.integer({ min: 1, max: 3000 }), h: fc.integer({ min: 1, max: 3000 }), x: fc.integer({ min: -3000, max: 3000 }), y: fc.integer({ min: -3000, max: 3000 }), r: fc.double({ min: 0, max: 360, noNaN: true }) });
    fc.assert(fc.property(rect, rect, fc.double({ min: 0, max: 360, noNaN: true }), fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: -100_000, max: 100_000 }), (a, b, deg, tx, ty) => {
      const pa = move(poly({ x: 0, y: 0, w: a.w, h: a.h }), a.r, vec(a.x, a.y));
      const pb = move(poly({ x: 0, y: 0, w: b.w, h: b.h }), b.r, vec(b.x, b.y));
      const before = convexPenetrationMm(pa, pb);
      const after = convexPenetrationMm(move(pa, deg, vec(tx, ty)), move(pb, deg, vec(tx, ty)));
      expect(Math.abs(after - before)).toBeLessThanOrEqual(1e-6);
      expect(convexPenetrationMm(pb, pa)).toBeCloseTo(before, 6); // symétrie
    }), { numRuns: 2000, seed: 20261210 });
  });
});
