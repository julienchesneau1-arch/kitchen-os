/**
 * P3b2b — projection de la présentation dans la 3D : lots par aspect, UV en mm à l'échelle physique, veinage orienté,
 * aucune continuité entre pièces distinctes, rendu neutre inchangé sans présentation ; ambiances et paliers.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Presentation, PresentationAssignment } from '@kitchenos/domain';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene } from '@kitchenos/layout';
import type { Scene } from '@kitchenos/layout';
import { aspectById, PRESETS } from '@kitchenos/materials';
import { sceneGeometry3d } from './geometry';
import type { Facet, Prism } from './geometry';
import { meshBatches, uvAt, uvOffset } from './mesh';
import type { MeshBatch } from './mesh';
import { detailedGeometry, partStyleFor } from './parts';
import { lookTable } from './looks';
import { DEFAULT_SUN_AZIMUTH, knownCeiling, moodLighting, sunAzimuth } from './lighting';
import { initialTier, TEXTURE_LEVELS } from './quality';

const sceneOf = (id: ImplantationId): Scene => {
  const c = implantationContent(id, (room) => analyzeRoom(room).frames);
  return buildScene(c, analyzeRoom(c.room));
};
const pres = (assign: readonly PresentationAssignment[]): Presentation => ({ version: 1, light: 'day', active: 0, schemes: [{ name: 'V', assign }] });
const detail = (s: Scene) => detailedGeometry(s, partStyleFor(s.frontSystem)).geometry;
const tris = (b: MeshBatch) => b.positions.length / 9;

describe('P3b2b — aspects dans la 3D', () => {
  it('[PRD-G5-11] sans présentation : lots identiques au rendu neutre de P3b1, sans UV', () => {
    for (const id of ['LIN', 'U', 'ILOT'] as const) {
      const g = detail(sceneOf(id));
      const a = meshBatches(g);
      expect(lookTable(sceneOf(id), undefined)).toBeNull();
      expect(a.meshes.every((b) => b.look === '' && b.uvs === null)).toBe(true);
      expect(a.meshes.map((b) => b.key)).toEqual(meshBatches(g, {}).meshes.map((b) => b.key));
    }
  });

  it('[PRD-G5-07][PRD-G5-12] bicolore et îlot contrasté : lots distincts par aspect, mêmes triangles, appels de dessin bornés', () => {
    for (const id of ['L', 'U', 'ILOT'] as const) {
      const s = sceneOf(id);
      const g = detail(s);
      const neutral = meshBatches(g).meshes;
      for (const p of PRESETS) {
        const t = lookTable(s, pres(p.assign))!;
        const m = meshBatches(g, { lookOf: t.lookOf }).meshes;
        expect(m.reduce((n, b) => n + tris(b), 0), `${id}/${p.id}`).toBe(neutral.reduce((n, b) => n + tris(b), 0));
        expect(m.length, `${id}/${p.id}`).toBeLessThanOrEqual(neutral.length + 2 * t.looks.size);
        for (const b of m) if (b.look) expect(b.uvs!.length / 2).toBe(b.positions.length / 3);
      }
    }
    const s = sceneOf('ILOT');
    const t = lookTable(s, pres(PRESETS.find((p) => p.id === 'ilot-contraste')!.assign))!;
    const looksBySlot = new Set(meshBatches(detail(s), { lookOf: t.lookOf }).meshes.filter((b) => b.slot === 'fronts').map((b) => b.look));
    expect(looksBySlot.size).toBeGreaterThanOrEqual(2);
  });

  it('[PRD-G5-07] un module en conflit garde la couleur de conflit (aspect ignoré)', () => {
    const s = sceneOf('LIN');
    const id = s.modules[0]!.id;
    const t = lookTable(s, pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'noyer' } }]))!;
    const m = meshBatches(detail(s), { lookOf: t.lookOf, conflicted: new Set([id]) }).meshes;
    for (const b of m.filter((x) => x.conflict)) expect(b.look).toBe('');
    expect(m.some((b) => !b.conflict && b.slot === 'fronts' && b.look.startsWith('noyer|'))).toBe(true);
  });

  it('[PRD-G5-08] veinage : v suit z (vertical) ou l’horizontale (horizontal) à l’échelle physique ; plan : dans la longueur', () => {
    const f = { ex: { x: 1, y: 0 }, tile: 600, ou: 0, ov: 0 };
    const front = { x: 0, y: -1, z: 0 };
    const [u0, v0] = uvAt({ x: 100, y: 0, z: 0 }, front, { ...f, grain: 'vertical' });
    const [u1, v1] = uvAt({ x: 100, y: 0, z: 600 }, front, { ...f, grain: 'vertical' });
    expect([u1 - u0, v1 - v0]).toEqual([0, 1]);
    const [h0, w0] = uvAt({ x: 100, y: 0, z: 0 }, front, { ...f, grain: 'horizontal' });
    const [h1, w1] = uvAt({ x: 100, y: 0, z: 600 }, front, { ...f, grain: 'horizontal' });
    expect([h1 - h0, w1 - w0]).toEqual([1, 0]);
    const top = { x: 0, y: 0, z: 1 };
    const [a0, b0] = uvAt({ x: 0, y: 0, z: 900 }, top, { ...f, grain: 'horizontal' });
    const [a1, b1] = uvAt({ x: 1200, y: 0, z: 900 }, top, { ...f, grain: 'horizontal' });
    expect([a1 - a0, b1 - b0]).toEqual([0, 2]);
    // Rotation de la pièce : le repère suit la première arête de l'élément (veinage solidaire du meuble).
    const r = { ...f, ex: { x: Math.SQRT1_2, y: Math.SQRT1_2 }, grain: 'horizontal' as const };
    const [, c0] = uvAt({ x: 0, y: 0, z: 900 }, top, r);
    const [, c1] = uvAt({ x: 600 * Math.SQRT1_2, y: 600 * Math.SQRT1_2, z: 900 }, top, r);
    expect(c1 - c0).toBeCloseTo(1, 9);
  });

  it('[PRD-G5-08] aucune fausse continuité : décalage déterministe propre à chaque pièce', () => {
    const s = sceneOf('LIN');
    const g = detail(s);
    const ids = [...g.prisms, ...g.facets].filter((e) => e.ownerKind === 'module' && e.slot === 'fronts').map((e) => e.id);
    expect(ids.length).toBeGreaterThan(3);
    const offs = ids.map((i) => uvOffset(i).join());
    expect(new Set(offs).size).toBe(ids.length);
    expect(ids.map((i) => uvOffset(i).join())).toEqual(offs);
    fc.assert(fc.property(fc.string(), (x) => uvOffset(x).every((v) => v >= 0 && v < 1)));
    // Même aspect sur deux façades voisines : leurs UV au même point du plan diffèrent.
    const t = lookTable(s, pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'chene-clair' } }]))!;
    const els = [...g.prisms, ...g.facets].filter((e) => e.ownerKind === 'module' && e.slot === 'fronts').slice(0, 2) as (Prism | Facet)[];
    const looks = els.map((e) => t.lookOf(e)!);
    expect(looks[0]!.key).toBe(looks[1]!.key);
    expect(looks[0]!.tileMm).toBe(aspectById('chene-clair')!.texture!.tileMm);
  });

  it('[PRD-G5-09] sol et murs : aspect de la pièce ; plan de travail et crédence par meuble', () => {
    const s = sceneOf('U');
    const t = lookTable(s, pres(PRESETS.find((p) => p.id === 'naturelle')!.assign))!;
    const m = meshBatches(sceneGeometry3d(s), { lookOf: t.lookOf }).meshes;
    expect(m.find((b) => b.slot === 'floor')!.look).toMatch(/^parquet-chene\|/);
    expect(m.filter((b) => b.slot === 'walls').every((b) => b.look.startsWith('enduit-clair|'))).toBe(true);
    expect(m.some((b) => b.slot === 'worktop' && b.look.startsWith('marbre-blanc|'))).toBe(true);
  });
});

describe('P3b2b — ambiances et paliers', () => {
  it('[PRD-G5-10] jour, fin de journée, soir : soleil par la fenêtre connue, sinon défaut H-48 ; points du soir si plafond connu', () => {
    for (const id of ['LIN', 'L', 'U', 'ILOT', 'OBL'] as const) {
      const s = sceneOf(id);
      const day = moodLighting(s, 'day'), golden = moodLighting(s, 'golden'), evening = moodLighting(s, 'evening');
      expect(day.sun && golden.sun).toBeTruthy();
      expect(golden.sun!.direction.z).toBeLessThan(day.sun!.direction.z);
      expect(evening.sun).toBeNull();
      expect(evening.environment).toBeLessThan(golden.environment);
      expect(golden.environment).toBeLessThan(day.environment);
      expect(evening.shadows).toBe(false);
      expect(evening.points.length).toBe(knownCeiling(s) === null ? 0 : 2);
      for (const p of evening.points) expect(p.position.z).toBeLessThan(knownCeiling(s)!);
      const az = sunAzimuth(s);
      if (!s.openings.some((o) => o.type === 'window' || o.type === 'french_window')) expect(az).toEqual({ ...DEFAULT_SUN_AZIMUTH, from: 'default' });
      else expect(az.from).toBe('window');
    }
    const noCeiling: Scene = { ...sceneOf('LIN'), walls: sceneOf('LIN').walls.map((w) => ({ ...w, heightMm: null })) };
    expect(moodLighting(noCeiling, 'evening').points).toEqual([]);
  });

  it('[PRD-G5-12] palier initial (H-49) et textures par palier', () => {
    const desk = { maxTextureSize: 16384, hardwareConcurrency: 8, deviceMemory: 8, coarsePointer: false };
    expect(initialTier(desk)).toBe(0);
    expect(initialTier({ ...desk, hardwareConcurrency: null, deviceMemory: null })).toBe(0);
    expect(initialTier({ ...desk, maxTextureSize: 2048 })).toBe(1);
    expect(initialTier({ ...desk, hardwareConcurrency: 2 })).toBe(1);
    expect(initialTier({ ...desk, deviceMemory: 2 })).toBe(1);
    expect(initialTier({ ...desk, coarsePointer: true, deviceMemory: 4 })).toBe(1);
    expect(initialTier({ ...desk, coarsePointer: true, deviceMemory: 8 })).toBe(0);
    expect(TEXTURE_LEVELS[0]).toEqual({ size: 1024, normals: true, shadows: true });
    expect(TEXTURE_LEVELS[1]).toEqual({ size: 512, normals: false, shadows: false });
    expect(TEXTURE_LEVELS[2].size).toBeNull();
  });
});
