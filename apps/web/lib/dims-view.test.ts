import { describe, expect, it } from 'vitest';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import { vec } from '@kitchenos/geometry';
import { buildScene, moduleClearances } from '@kitchenos/layout';
import { analyzeRoom } from '@kitchenos/rules';
import { arrowDeg, clearanceDone, clearanceLabel, fmtDim, planDirFr, targetLabel } from './dims-view';

const AT = '2026-12-10T10:00:00.000Z';
const NNBSP = '\u202f'; // espace fine insécable (séparateur de milliers fr-FR)

describe('présentation des cotes du Studio', () => {
  it('[L6-DIM-05][V9-S01] format : entier si exact, dixième arrondi vers le bas sinon (jamais plus d’espace que calculé)', () => {
    expect(fmtDim(0)).toBe('0');
    expect(fmtDim(1000)).toBe(`1${NNBSP}000`);
    expect(fmtDim(49.974)).toBe('49,9');
    expect(fmtDim(49.999)).toBe('49,9');
    expect(fmtDim(50)).toBe('50');
    expect(fmtDim(2400.5)).toBe(`2${NNBSP}400,5`);
    expect(clearanceDone(250, 250)).toBe('Cote : 250 mm, fait.');
    expect(clearanceDone(50, 50.4)).toContain('50,4 mm obtenus');
  });

  it('[L6-DIM-06][V9-S01] direction lue sur le plan et cible nommée, sans convention gauche/droite du meuble', () => {
    expect(planDirFr(vec(1, 0))).toBe('vers la droite du plan');
    expect(planDirFr(vec(-1, 0))).toBe('vers la gauche du plan');
    expect(planDirFr(vec(0, 1))).toBe('vers le haut du plan');
    expect(planDirFr(vec(0, -1))).toBe('vers le bas du plan');
    expect(planDirFr(vec(0.7, -0.7))).toBe('vers le bas-droite du plan');
    expect(arrowDeg(vec(1, 0))).toBe(0);
    expect(arrowDeg(vec(0, 1))).toBe(-90); // haut du plan = vers le haut de l'écran (y SVG inversé)
    // Scène réelle F01 : module bas 600 à 1000 mm du début du Mur 1.
    const room = ROOM_FIXTURES.F01_RECT;
    const v = variantById(GENERIC_CATALOG, 'gen-base-600')!;
    const m = moduleFromVariant({ catalog: GENERIC_CATALOG, variant: v, id: 'b1', at: AT, placement: { xMm: 1000, yMm: 0, rotationDeg: 0 } });
    const c0 = content('F01', room);
    const c = { ...c0, layout: { ...c0.layout, modules: [m] } };
    const scene = buildScene(c, analyzeRoom(c.room));
    const dims = moduleClearances(scene, 'b1');
    const back = dims.find((d) => d.side === 'back')!;
    expect(targetLabel(scene, back.target)).toBe(scene.walls.find((w) => w.id === back.target.id)!.label);
    expect(clearanceLabel(scene, back)).toMatch(/^Dos vers le bas du plan jusqu’à /);
    const left = dims.find((d) => d.side === 'left')!;
    expect(clearanceLabel(scene, left)).toMatch(/^Côté vers la gauche du plan jusqu’à /);
    expect(targetLabel(scene, { kind: 'module', id: 'b1' })).toBe(`${m.label} (b1)`);
    expect(targetLabel(scene, { kind: 'obstacle', id: 'absent' })).toBe('absent');
  });
});
