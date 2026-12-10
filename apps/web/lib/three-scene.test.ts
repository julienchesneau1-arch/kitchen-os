import { describe, expect, it } from 'vitest';
import { content, fixtureBuilders, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { buildScene, localToRoom } from '@kitchenos/layout';
import { analyzeRoom } from '@kitchenos/rules';
import { vec } from '@kitchenos/geometry';
import { addFree, addOnWall } from './studio-state';
import { meshSpecs } from './three-scene';

const AT = '2026-12-09T10:00:00.000Z';

describe('3D — maillages dérivés de la scène unique', () => {
  it('[L3-3D-01][T09][M02-10][V6-T05] chaque boîte 3D = emprise 2D de la scène (centre, dimensions, cap), repère documenté', () => {
    const c0 = content('F08', ROOM_FIXTURES.F08_TECH);
    const geo = analyzeRoom(c0.room);
    let r = addOnWall(c0, geo.frames, 'gen-tall-600', 1, 200, AT);
    if (!r.ok) throw new Error(r.error);
    r = addFree(r.content, 'gen-island-1200', { x: 2000, y: 1500 }, 30, AT);
    if (!r.ok) throw new Error(r.error);
    const scene = buildScene(r.content, geo);
    const specs = meshSpecs(scene);
    for (const m of r.content.layout.modules) {
      const s = specs.find((x) => x.id === m.id)!;
      const c = localToRoom(m, vec(m.widthMm / 2, m.depthMm / 2));
      expect(Math.abs(s.position[0] * 1000 - c.x)).toBeLessThan(0.5);
      expect(Math.abs(-s.position[2] * 1000 - c.y)).toBeLessThan(0.5);
      expect(Math.abs(s.position[1] * 1000 - (m.elevationMm + m.heightMm / 2))).toBeLessThan(0.5);
      expect(Math.abs(s.size[0] * 1000 - m.widthMm)).toBeLessThan(0.5);
      expect(Math.abs(s.size[2] * 1000 - m.depthMm)).toBeLessThan(0.5);
      const theta = (m.rotationDeg * Math.PI) / 180;
      const d = Math.atan2(Math.sin(s.rotationY - theta), Math.cos(s.rotationY - theta));
      expect(Math.abs(d)).toBeLessThan(1e-3);
    }
    // Éléments fixes représentés à partir de la même scène.
    expect(specs.filter((s) => s.kind === 'obstacle').map((s) => s.id).sort()).toEqual(scene.obstacles.map((o) => o.id).sort());
    expect(specs.filter((s) => s.kind === 'wall').length).toBe(scene.walls.length);
  });

  it('[L3-3D-02][T09] hauteur sous plafond inconnue → murs en traits au sol, aucune hauteur inventée', () => {
    const b = fixtureBuilders;
    const room = { ...ROOM_FIXTURES.F01_RECT, ceilingHeightMm: b.unknown('F01') };
    const c = content('F01', room);
    const specs = meshSpecs(buildScene(c, analyzeRoom(room)));
    const walls = specs.filter((s) => s.kind === 'wall' || s.kind === 'floor_line');
    expect(walls.length).toBe(4);
    expect(walls.every((s) => s.kind === 'floor_line' && s.size[1] === 0.01)).toBe(true);
  });
});
