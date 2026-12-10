import { describe, expect, it } from 'vitest';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { distance, dot, sub, vec } from '@kitchenos/geometry';
import { buildScene, footprint, localToRoom, roomToLocal, sceneDigest, spatialObjects, wallAttachment } from '../src/index';

const geoOf = (c: ReturnType<typeof content>) => {
  const a = analyzeRoom(c.room);
  return { a, geo: { frames: a.frames, trace: a.trace } };
};

describe('repère commun 2D/3D (DATA-03)', () => {
  it('[L3-GEO-01][PRD-DATA-03][V9-S03] module adossé à chaque mur (y compris biais) : dos sur la face du mur, même repère pour plan, 3D et règles', () => {
    for (const id of ['F01_RECT', 'F04_TRAPEZOID'] as const) {
      const c = content(id.slice(0, 3), ROOM_FIXTURES[id]);
      const { a } = geoOf(c);
      const mods = placeModules(a.frames, a.frames.map((_, i) => ({ id: `m${i}`, variantId: 'gen-base-600', wall: i, offsetMm: 700 })));
      if (id === 'F04_TRAPEZOID') {
        // Mur 4 biais (700,2400)→(0,0) : cap ≈ 253,74°, porté au centième.
        expect(mods[3]!.rotationDeg % 90).not.toBe(0);
        expect(mods[3]!.rotationDeg).toBeCloseTo(253.74, 2);
      }
      mods.forEach((m, i) => {
        const f = a.frames[i]!;
        const fp = footprint(m);
        // Les deux coins arrière sont sur la ligne du mur (arrondi au mm : ≤ 0,71 mm, sous la tolérance H-12).
        for (const p of [fp[0]!, fp[1]!]) expect(Math.abs(dot(sub(p, f.start), f.inward))).toBeLessThanOrEqual(0.71);
        expect(wallAttachment(m, a.frames)).toEqual({ wallIndex: i, offsetMm: 700 });
        // Aller-retour repère module ↔ repère pièce.
        const q = localToRoom(m, vec(123, 45));
        const back = roomToLocal(m, q);
        expect(back.x).toBeCloseTo(123, 9);
        expect(back.y).toBeCloseTo(45, 9);
        // Largeur et profondeur conservées par la rotation.
        expect(distance(fp[0]!, fp[1]!)).toBeCloseTo(600, 6);
        expect(distance(fp[1]!, fp[2]!)).toBeCloseTo(600, 6);
      });
    }
  });

  it('[L3-SCENE-01][T09][V7-08] scène unique déterministe : mêmes coordonnées pour 2D, 3D et dossier ; empreinte sensible au millimètre', async () => {
    const base = content('F08', ROOM_FIXTURES.F08_TECH);
    const { a, geo } = geoOf(base);
    const c = withLayout(base, placeModules(a.frames, [{ id: 'mod-1', variantId: 'gen-sink-800', wall: 2, offsetMm: 400 }, { id: 'mod-2', variantId: 'gen-wall-600', wall: 2, offsetMm: 1400 }]));
    const s1 = buildScene(c, geo);
    const s2 = buildScene(structuredClone(c), geo);
    expect(await sceneDigest(s1)).toBe(await sceneDigest(s2));
    const m1 = c.layout.modules[0]!;
    const sm = s1.modules.find((x) => x.id === 'mod-1')!;
    expect([sm.xMm, sm.yMm, sm.rotationDeg, sm.widthMm, sm.depthMm, sm.heightMm, sm.elevationMm]).toEqual([m1.xMm, m1.yMm, m1.rotationDeg, m1.widthMm, m1.depthMm, m1.heightMm, m1.elevationMm]);
    expect(sm.zMin).toBe(m1.elevationMm);
    expect(sm.zMax).toBe(m1.elevationMm + m1.heightMm);
    expect(s1.modules.find((x) => x.id === 'mod-2')!.zMin).toBe(1450);
    // Un déplacement d'1 mm change l'empreinte ; une donnée hors géométrie (budget, nom) ne la change pas.
    const moved = { ...c, layout: { ...c.layout, modules: [{ ...m1, xMm: m1.xMm + 1 }, c.layout.modules[1]!] } };
    expect(await sceneDigest(buildScene(moved, geo))).not.toBe(await sceneDigest(s1));
    expect(await sceneDigest(buildScene({ ...c, name: 'autre' } as typeof c, geo))).toBe(await sceneDigest(s1));
    // Rien n'est placé à une position supposée.
    const f06 = content('F06', ROOM_FIXTURES.F06_OPENINGS);
    const s6 = buildScene(f06, geoOf(f06).geo);
    expect(s6.unplaced).toEqual(expect.arrayContaining([{ id: 'out1', kind: 'opening', reason: 'hors mur' }]));
    const f09 = content('F09', ROOM_FIXTURES.F09_INCOMPLETE);
    const s9 = buildScene(f09, geoOf(f09).geo);
    expect(s9.traceStatus).not.toBe('closed');
    expect(s9.walls.every((w) => w.heightMm === null)).toBe(true);
  });

  it('[L3-OBJ-01][PRD-OBJ-01] objet spatial : position et dimensions mm, source, existant/projeté, confiance, mobilité, vérification', () => {
    const base = content('F08', ROOM_FIXTURES.F08_TECH);
    const { a, geo } = geoOf(base);
    const c = withLayout(base, placeModules(a.frames, [{ id: 'mod-1', variantId: 'gen-base-600', wall: 3, offsetMm: 100 }]));
    const objs = spatialObjects(c, geo);
    expect(objs.map((o) => o.id).sort()).toEqual(['mod-1', 'rad1', 'sink0', 'win1']);
    for (const o of objs) {
      expect(Object.keys(o).sort()).toEqual(['confidence', 'dimensionsMm', 'id', 'kind', 'label', 'mobility', 'positionMm', 'source', 'state', 'verification']);
      expect(['verified', 'declared', 'assumed', 'synthetic', 'unknown']).toContain(o.confidence);
    }
    const rad = objs.find((o) => o.id === 'rad1')!;
    expect(rad).toMatchObject({ kind: 'obstacle', state: 'existing', mobility: 'fixed', confidence: 'synthetic', dimensionsMm: { width: 1000, depth: 100, height: 600 } });
    expect(rad.positionMm).not.toBeNull();
    const mod = objs.find((o) => o.id === 'mod-1')!;
    expect(mod).toMatchObject({ kind: 'module', state: 'projected', confidence: 'declared', source: { type: 'catalog_generic' } });
    // Position inconnue → null et confiance « unknown », jamais une position supposée.
    const f06 = content('F06', ROOM_FIXTURES.F06_OPENINGS);
    const o6 = spatialObjects(f06, geoOf(f06).geo);
    expect(o6.find((o) => o.id === 'out1')!.positionMm).toBeNull();
    expect(o6.find((o) => o.id === 'sillU')!.confidence).toBe('unknown');
  });
});
