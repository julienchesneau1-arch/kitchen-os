import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene, wallAxes } from '@kitchenos/layout';
import type { Scene } from '@kitchenos/layout';
import { sceneGeometry3d } from './geometry';
import { boxCorners, elevationPose, frameCorners, hiddenWalls, occlusionInput, presetPose, PRESET_DIRECTIONS } from './camera';
import type { V3, ViewPose } from './camera';
import { axonometricView } from './axonometric';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** Projection écran normalisée (−1 ; 1) d'un point monde, calcul indépendant de `camera.ts`. */
function ndc(p: V3, pose: ViewPose, fovYDeg: number, aspect: number): { x: number; y: number; z: number } {
  const fwd = norm(sub(pose.target, pose.position));
  const right = norm(cross(fwd, pose.up));
  const up = cross(right, fwd);
  const v = sub(p, pose.position);
  const depth = dot(v, fwd);
  if (pose.projection === 'orthographic') return { x: dot(v, right) / (pose.halfHeight * aspect), y: dot(v, up) / pose.halfHeight, z: depth };
  const t = Math.tan((fovYDeg * Math.PI) / 360);
  return { x: dot(v, right) / (depth * t * aspect), y: dot(v, up) / (depth * t), z: depth };
}

function sceneOf(fx: keyof typeof ROOM_FIXTURES, specs: Parameters<typeof placeModules>[1] = []): Scene {
  const c0 = content(fx.slice(0, 3), ROOM_FIXTURES[fx]);
  const c = withLayout(c0, placeModules(analyzeRoom(c0.room).frames, specs));
  return buildScene(c, analyzeRoom(c.room));
}

describe('caméras 3D : cadrage, préréglages, murs masqués (P3a2)', () => {
  // Cas amont openPlan3D tests/frame-scene.test.ts (MIT) transposés : mêmes rapports d'aspect, boîte haute mixte.
  for (const aspect of [390 / 852, 640 / 630, 1440 / 852, 844 / 342]) {
    it(`[L7-CAM-01] perspective et orthographique : les 8 coins tiennent dans l'écran, aspect ${aspect.toFixed(3)}, réserve d'interface respectée`, () => {
      const corners = boxCorners({ x: -250, y: -700, z: -350 }, { x: 800, y: 150, z: 1425 });
      for (const projection of ['perspective', 'orthographic'] as const) for (const dir of [PRESET_DIRECTIONS.dollhouse, PRESET_DIRECTIONS.perspective, PRESET_DIRECTIONS.top]) {
        const inset = 0.1;
        const pose = frameCorners(corners, dir, projection, { aspect, fovYDeg: 45, verticalInset: inset, near: 0.05 }, 'dollhouse');
        expect([...pose.position, ...pose.target].every(Number.isFinite)).toBe(true);
        for (const c of corners) {
          const q = ndc(c, pose, 45, aspect);
          expect(Math.abs(q.x)).toBeLessThan(1);
          expect(Math.abs(q.y)).toBeLessThan(1 - 2 * inset + 1e-9);
          expect(q.z).toBeGreaterThan(pose.near);
          expect(q.z).toBeLessThan(pose.far);
        }
      }
    });
  }

  it('[L7-CAM-02] géométrie vide : caméra finie et utile ; élévation : mur visé face caméra, de l’intérieur', () => {
    const empty = frameCorners([], PRESET_DIRECTIONS.perspective, 'perspective', { aspect: 390 / 852, fovYDeg: 45, verticalInset: 0, near: 0.05 }, 'perspective');
    expect([...empty.position].every(Number.isFinite)).toBe(true);
    const scene = sceneOf('F01_RECT', [{ id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }]);
    const ax = wallAxes(scene)[0]!;
    const pose = elevationPose(ax, 2500, { aspect: 1.6, fovYDeg: 45, verticalInset: 0, near: 0.05 });
    expect(pose.wallId).toBe(ax.wallId);
    // Caméra du côté intérieur du mur (pièce), regard horizontal vers le mur.
    const camRoom = { x: pose.position[0] * 1000, y: -pose.position[2] * 1000 };
    expect((camRoom.x - ax.a.x) * ax.outward.x + (camRoom.y - ax.a.y) * ax.outward.y).toBeLessThan(0);
    expect(Math.abs(pose.position[1] - pose.target[1])).toBeLessThan(1e-9);
    // Le mur entier (longueur × hauteur) est visible.
    for (const p of [ax.a, ax.b]) for (const z of [0, 2500]) {
      const q = ndc([p.x / 1000, z / 1000, -p.y / 1000], pose, 45, 1.6);
      expect(Math.abs(q.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(q.y)).toBeLessThanOrEqual(1);
    }
  });

  it('[L7-CAM-03] maison de poupée : les murs entre la caméra et la pièce sont masqués, les autres restent ; vue de dessus : aucun', () => {
    const scene = sceneOf('F01_RECT');
    const g = sceneGeometry3d(scene);
    const axes = wallAxes(scene);
    const opts = { aspect: 1.6, fovYDeg: 45, verticalInset: 0, near: 0.05 };
    const centre = { x: 2000, y: 1500 };
    const hidden = hiddenWalls(axes, presetPose(g, 'dollhouse', opts), centre);
    expect(hidden.size).toBe(2);
    // Caméra en (+x, −y) côté pièce : murs « bas » (y = 0) et « droit » (x = 4000) masqués.
    const masked = axes.filter((a) => hidden.has(a.wallId)).map((a) => [Math.round(a.outward.x) + 0, Math.round(a.outward.y) + 0]).sort();
    expect(masked).toEqual([[0, -1], [1, 0]]);
    expect(hiddenWalls(axes, presetPose(g, 'top', opts), centre).size).toBe(0);
  });

  it('[L7-CAM-04] pièce en L : le mur rentrant qui cacherait un bras de la pièce est masqué (ombre portée sur le sol) ; pièce convexe : murs du fond conservés', () => {
    const opts = { aspect: 1.6, fovYDeg: 45, verticalInset: 0, near: 0.05 };
    const L = sceneOf('F02_L');
    const gL = sceneGeometry3d(L);
    const axL = wallAxes(L);
    const cL = { x: (gL.bounds!.min.x + gL.bounds!.max.x) / 2, y: (gL.bounds!.min.y + gL.bounds!.max.y) / 2 };
    const pose = presetPose(gL, 'dollhouse', opts);
    // Mur rentrant : y = 1500, de x = 4000 à 2000, normale extérieure +y (caméra côté intérieur).
    const reflex = axL.find((a) => Math.abs(a.a.y - 1500) < 1e-6 && Math.abs(a.b.y - 1500) < 1e-6)!;
    expect(reflex).toBeDefined();
    expect(hiddenWalls(axL, pose, cL).has(reflex.wallId)).toBe(false); // règle 1 seule : défaut constaté sur capture
    const withOcc = hiddenWalls(axL, pose, cL, occlusionInput(L));
    expect(withOcc.has(reflex.wallId)).toBe(true);
    // Les deux murs du fond (x = 0 et y = 3000) restent visibles.
    for (const a of axL) if (Math.abs(a.a.x) < 1e-6 && Math.abs(a.b.x) < 1e-6) expect(withOcc.has(a.wallId)).toBe(false);
    for (const a of axL) if (Math.abs(a.a.y - 3000) < 1e-6 && Math.abs(a.b.y - 3000) < 1e-6) expect(withOcc.has(a.wallId)).toBe(false);
    // Hauteur inconnue : aucun mur haut dessiné, donc aucune occultation (null ≠ 0, jamais supposée).
    const noH = { ...occlusionInput(L), wallHeightMm: new Map<string, number>() };
    expect(hiddenWalls(axL, pose, cL, noH).has(reflex.wallId)).toBe(false);

    // Pièce convexe, caméra sur un cercle quelconque (maison de poupée et perspective) : la règle d'ombre n'ajoute rien.
    const R = sceneOf('F01_RECT');
    const axR = wallAxes(R);
    const occR = occlusionInput(R);
    const cR = { x: 2000, y: 1500 };
    fc.assert(fc.property(fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), fc.double({ min: 1.5, max: 6, noNaN: true }), fc.boolean(), (th, hM, persp) => {
      const p = { position: [2 + 6 * Math.cos(th), hM, -(1.5 + 6 * Math.sin(th))] as const, target: [2, 1.2, -1.5] as const, preset: persp ? 'perspective' as const : 'dollhouse' as const };
      expect([...hiddenWalls(axR, p, cR, occR)].sort()).toEqual([...hiddenWalls(axR, p, cR)].sort());
    }), { numRuns: 200, seed: 1211 });
  });

  it('[V11-UX07][L7-AXO-01] repli sans WebGL : axonométrie SVG déterministe, 4 orientations, chaque module visible (dessus), sol d’abord', () => {
    const scene = sceneOf('F02_L', [{ id: 'a1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }, { id: 'a2', variantId: 'gen-tall-600', wall: 1, offsetMm: 0 }]);
    const g = sceneGeometry3d(scene);
    for (let k = 0; k < 4; k++) {
      const v = axonometricView(g, k);
      expect(JSON.stringify(axonometricView(g, k))).toBe(JSON.stringify(v));
      expect(v.faces[0]!.slot).toBe('floor');
      for (const m of scene.modules) expect(v.faces.some((f) => f.ownerId === m.id && f.key.endsWith('#top'))).toBe(true);
      for (const f of v.faces) expect(f.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
    // Murs masqués : absents du dessin.
    const v0 = axonometricView(g, 0, new Set(['w1']));
    expect(v0.faces.some((f) => f.ownerId === 'w1')).toBe(false);
  });
});
