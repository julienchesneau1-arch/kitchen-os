/**
 * V9-S02 : 20 modules contigus posés au glisser (aimantation au voisin) — aucune dérive nominale, aucune superposition.
 * Pièce SYNTHETIC 13 000 × 3 000 mm ; le geste de chaque pose est bruité (±5 px au zoom courant) ; graine figée.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, fixtureBuilders, withLayout } from '@kitchenos/fixtures';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { PlacedModule } from '@kitchenos/domain';
import { convexPenetrationMm, vec } from '@kitchenos/geometry';
import { buildScene, footprint, moduleClearances, poseCentre, snapPose } from '@kitchenos/layout';
import { analyzeRoom, evaluateProject } from '../src/index';

const { room, walls } = fixtureBuilders;
const ROOM = room('S02', walls('S02', [13000, 3000, 13000, 3000], [90, 90, 90, 90]));
const base = content('S02', ROOM);
const geo = analyzeRoom(base.room);
const V600 = variantById(GENERIC_CATALOG, 'gen-base-600')!;
const mk = (i: number, p: { xMm: number; yMm: number; rotationDeg: number }): PlacedModule =>
  moduleFromVariant({ catalog: GENERIC_CATALOG, variant: V600, id: `r${String(i).padStart(2, '0')}`, at: '2026-12-10T00:00:00.000Z', placement: p });

/** Pose de 20 modules, chacun lâché près de la droite du précédent (écart écran bruité), aimanté sans historique. */
function layRow(jitter: readonly (readonly [number, number])[], mmPerPx: number): PlacedModule[] {
  const placed: PlacedModule[] = [mk(0, { xMm: 0, yMm: 0, rotationDeg: 0 })];
  for (let i = 1; i < 20; i++) {
    const [jx, jy] = jitter[i - 1]!;
    const ideal = poseCentre(V600, { xMm: 600 * i, yMm: 0, rotationDeg: 0 });
    const r = snapPose(geo.frames, placed, { widthMm: 600, depthMm: 600, family: 'base', rotationDeg: 0 }, vec(ideal.x + jx * mmPerPx, ideal.y + jy * mmPerPx), { enabled: true, mmPerPx });
    placed.push(mk(i, r.pose));
  }
  return placed;
}

describe('rangée de 20 modules', () => {
  it('[L6-ROW-01][V9-S02] 20 modules contigus au glisser : positions nominales exactes, aucune superposition, aucun conflit, aucune dérive au ré-aimantage', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.integer({ min: -5, max: 5 }), fc.integer({ min: -5, max: 5 })), { minLength: 19, maxLength: 19 }), fc.constantFrom(0.5, 2, 8),
      (jitter, mmPerPx) => {
        const row = layRow(jitter, mmPerPx);
        // Positions nominales exactes (aucune dérive cumulée) : x = 600·i, dos au mur, cap 0.
        expect(row.map((m) => [m.xMm, m.yMm, m.rotationDeg])).toEqual(row.map((_, i) => [600 * i, 0, 0]));
        // Aucune superposition : pénétration nulle pour chaque paire (contact exact admis).
        for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) expect(convexPenetrationMm(footprint(row[i]!), footprint(row[j]!))).toBe(0);
        // Règles réelles : aucun FAIL ni UNKNOWN de contour ou de chevauchement.
        const c = withLayout(base, row);
        const bad = evaluateProject(c).results.filter((r) => (r.ruleId === 'R-LAY-001' || r.ruleId === 'R-LAY-002') && r.status !== 'PASS');
        expect(bad).toEqual([]);
        // Cotes : contact exact entre voisins, 1000 mm libres après le dernier.
        const scene = buildScene(c, geo);
        expect(moduleClearances(scene, 'r05').find((x) => x.side === 'right')).toMatchObject({ distanceMm: 0, target: { kind: 'module', id: 'r06' } });
        expect(moduleClearances(scene, 'r19').find((x) => x.side === 'right')).toMatchObject({ distanceMm: 1000, target: { kind: 'wall' } });
        // Ré-aimanter chaque module à sa propre position, 10 fois : rien ne bouge.
        let cur = row;
        for (let k = 0; k < 10; k++) {
          cur = cur.map((m) => ({ ...m, ...snapPose(geo.frames, cur.filter((o) => o.id !== m.id), m, poseCentre(m, m), { enabled: true, mmPerPx }).pose }));
        }
        expect(cur.map((m) => [m.xMm, m.yMm, m.rotationDeg])).toEqual(row.map((m) => [m.xMm, m.yMm, m.rotationDeg]));
      },
    ), { numRuns: 40, seed: 20261210 });
  });
});
