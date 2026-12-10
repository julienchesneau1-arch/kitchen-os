/**
 * Catalogue universel R9 côté règles et scène : angle non qualifiable, faces visibles suggérées, joue contre un mur.
 */
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@kitchenos/catalog';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { suggestExposedSides } from '@kitchenos/layout';
import { analyzeRoom, DEFAULT_PARAMS, evaluateProject } from '../src/index';

const F01 = ROOM_FIXTURES.F01_RECT;
const a = analyzeRoom(F01);
const polygon = a.trace.points.slice(0, -1);

describe('catalogue universel R9 — règles', () => {
  it('[L5-CAT-11][V9-S12][R9-CAT04] meuble d’angle sans plan à deux axes → UNKNOWN qui bloque la qualification technique ; plan documenté → PASS', () => {
    const mods = placeModules(a.frames, [{ id: 'ang', variantId: 'gen-base-corner-900-end', wall: 0, offsetMm: 3100 }, { id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }]);
    const c = withLayout(content('R12', F01), mods);
    const r = evaluateProject(c, DEFAULT_PARAMS, GENERIC_CATALOG).results.filter((x) => x.ruleId === 'R-LAY-012');
    expect(r.map((x) => [x.subject.id, x.status, x.severity])).toEqual([['ang', 'UNKNOWN', 'blocks_technical_export']]);
    expect(r[0]!.message).toMatch(/plan d’angle à deux axes non documenté.*l’exploration reste libre/);
    const documentedCatalog: Catalog = {
      ...GENERIC_CATALOG,
      variants: GENERIC_CATALOG.variants.map((v) => (v.variantId === 'gen-base-corner-900-end'
        ? { ...v, cornerPlan: { axisAMm: 900, axisBMm: 600, doorWidthMm: 300, orientation: 'right' as const, blindMm: 600, fillerMm: null } } : v)),
    };
    const ok = evaluateProject(c, DEFAULT_PARAMS, documentedCatalog).results.filter((x) => x.ruleId === 'R-LAY-012');
    expect(ok.map((x) => x.status)).toEqual(['PASS']);
  });

  it('[L5-CAT-12][R9-CAT03] faces visibles : suggestion par voisinage (mur, voisin, hauteur), jamais confirmée d’office', () => {
    const mods = placeModules(a.frames, [
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 600 },
      { id: 'h1', variantId: 'gen-wall-600', wall: 0, offsetMm: 1200 },
      { id: 'i', variantId: 'gen-island-1200', at: { xMm: 1400, yMm: 1300, rotationDeg: 0 } },
    ]);
    const s = suggestExposedSides(mods, polygon);
    const get = (id: string, side: string) => s.find((x) => x.moduleId === id && x.side === side)!;
    expect(get('b1', 'left')).toMatchObject({ exposed: false, coveredBy: 'wall' });
    expect(get('b1', 'back')).toMatchObject({ exposed: false, coveredBy: 'wall' });
    expect(get('b1', 'right')).toMatchObject({ exposed: false, coveredBy: 'b2' });
    expect(get('b2', 'right')).toMatchObject({ exposed: true, coveredBy: null }); // le meuble haut voisin n'a aucune hauteur commune
    expect(['left', 'right', 'back'].map((side) => get('i', side).exposed)).toEqual([true, true, true]);
    expect(s.every((x) => x.confirmed === false)).toBe(true);
  });

  it('[L5-CAT-13][R9-CAT02] joue rapportée de 16 mm (SYNTHETIC) contre un mur à 10 mm : le module élargi sort du contour → diagnostic mesuré', () => {
    const [m] = placeModules(a.frames, [{ id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 3390 }]);
    const widened = { ...m!, widthMm: m!.widthMm + 16 };
    const rs = evaluateProject(withLayout(content('R13', F01), [widened]), DEFAULT_PARAMS, GENERIC_CATALOG).results;
    expect(rs.filter((x) => x.ruleId === 'R-LAY-001').map((x) => [x.status, x.measure?.value])).toEqual([['FAIL', 6]]);
  });
});
