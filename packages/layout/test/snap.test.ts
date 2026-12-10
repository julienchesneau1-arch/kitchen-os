import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, placeModules, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { vec } from '@kitchenos/geometry';
import { freePose, poseCentre, snapPose, SNAP_RANK } from '../src/index';

// F01 : rectangle 4000 × 3000, mur 1 = y 0 (x de 0 à 4000), mur 2 = x 4000.
const base = content('F01', ROOM_FIXTURES.F01_RECT);
const frames = analyzeRoom(base.room).frames;
const B600 = { widthMm: 600, depthMm: 600, family: 'base' as const, rotationDeg: 0 };
const [m1] = placeModules(frames, [{ id: 'mod-1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }]);
const others = [m1!];

describe('aimantation déterministe', () => {
  it('[L4-SNAP-01][V9-S06] seuil en pixels converti selon le zoom : même geste écran, même décision', () => {
    // Centre à 30 mm de la position adossée (dos à y = 30), aucun autre module.
    const centre = vec(2000, 300 + 30);
    const z1 = snapPose(frames, [], B600, centre, { enabled: true, mmPerPx: 1 });
    expect(z1.chosen).toBeNull(); // 30 mm > 12 px × 1 mm/px
    expect(z1.pose).toEqual(freePose(B600, centre));
    const z5 = snapPose(frames, [], B600, centre, { enabled: true, mmPerPx: 5 });
    expect(z5.chosen?.kind).toBe('wall'); // 30 mm < 12 px × 5 mm/px
    expect(z5.pose).toEqual({ xMm: 1700, yMm: 0, rotationDeg: 0 });
    // Désactivée : pose brute, aucun candidat.
    expect(snapPose(frames, [], B600, centre, { enabled: false, mmPerPx: 5 })).toMatchObject({ chosen: null, candidates: [], pose: freePose(B600, centre) });
  });

  it('[L4-SNAP-02][V9-S06] aimantation ambiguë (angle, voisin) : candidat déterministe et stable, ordre total', () => {
    // Angle mur 1 / mur 2, exactement à 20 mm des deux positions adossées : ex aequo → premier mur généré.
    const corner = vec(4000 - 300 - 20, 300 + 20);
    const r = snapPose(frames, [], B600, corner, { enabled: true, mmPerPx: 10 });
    expect(r.candidates.map((c) => [c.ref, c.distanceMm])).toEqual([['wall:0', 20], ['wall:1', 20]]);
    expect(r.chosen?.ref).toBe('wall:0');
    // Hors ex aequo : le plus proche l'emporte.
    expect(snapPose(frames, [], B600, vec(4000 - 300 - 5, 300 + 20), { enabled: true, mmPerPx: 10 }).chosen?.ref).toBe('wall:1');
    for (let i = 0; i < 20; i++) expect(snapPose(frames, [], B600, corner, { enabled: true, mmPerPx: 10 })).toEqual(r);
    // Voisin : côté droit de mod-1 (x = 600) prioritaire sur le mur seul.
    const near = snapPose(frames, others, B600, vec(600 + 300 + 25, 300 + 10), { enabled: true, mmPerPx: 4 });
    expect(near.chosen).toMatchObject({ kind: 'neighbour', ref: 'module:mod-1:right' });
    expect(near.pose).toEqual({ xMm: 600, yMm: 0, rotationDeg: 0 });
    // Candidats triés : rang de nature puis distance puis ordre de génération.
    const ranks = near.candidates.map((c) => SNAP_RANK[c.kind]);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it('[L4-SNAP-03][V9-S06] hystérésis : le candidat retenu tient jusqu’à seuil + hystérésis, puis cède', () => {
    const at = (dy: number) => vec(2000, 300 + dy);
    const o = { enabled: true, mmPerPx: 1, thresholdPx: 12, hysteresisPx: 6 } as const;
    expect(snapPose(frames, [], B600, at(10), o).chosen?.ref).toBe('wall:0');
    expect(snapPose(frames, [], B600, at(15), o).chosen).toBeNull(); // sans historique : hors seuil
    expect(snapPose(frames, [], B600, at(15), { ...o, previous: { kind: 'wall', ref: 'wall:0' } }).chosen?.ref).toBe('wall:0');
    expect(snapPose(frames, [], B600, at(19), { ...o, previous: { kind: 'wall', ref: 'wall:0' } }).chosen).toBeNull();
    // Une nature plus forte (voisin) remplace le précédent même en zone d'hystérésis.
    const n = snapPose(frames, others, B600, vec(600 + 300 + 5, 300 + 15), { ...o, previous: { kind: 'wall', ref: 'wall:0' } });
    expect(n.chosen?.kind).toBe('neighbour');
  });

  it('[L4-SNAP-04][V9-S06] pose recalculée depuis l’ancrage : déterministe, sans cumul ; pose = brute ou candidat ; îlot jamais aimanté', () => {
    fc.assert(fc.property(fc.integer({ min: -500, max: 4500 }), fc.integer({ min: -500, max: 3500 }), fc.constantFrom(0.5, 1, 2, 8), (x, y, z) => {
      const c = vec(x, y);
      const a = snapPose(frames, others, B600, c, { enabled: true, mmPerPx: z, gridMm: 50 });
      const b = snapPose(frames, others, B600, c, { enabled: true, mmPerPx: z, gridMm: 50 });
      expect(b).toEqual(a);
      const raw = freePose(B600, c);
      if (a.chosen) expect(a.candidates).toContainEqual(a.chosen);
      else expect(a.pose).toEqual(raw);
      expect(Number.isInteger(a.pose.xMm) && Number.isInteger(a.pose.yMm)).toBe(true);
      // Ré-aimanter le centre aimanté ne fait JAMAIS dériver la pose, quelle que soit la nature du candidat (D-R11-18),
      // avec ou sans candidat précédent (geste continué ou nouveau geste partant de la pose posée).
      if (a.chosen) {
        // Le meuble posé porte le cap de sa pose ; on le ré-aimante depuis son propre centre.
        const placed = { ...B600, rotationDeg: a.pose.rotationDeg };
        const c2 = poseCentre(placed, a.pose);
        expect(snapPose(frames, others, placed, c2, { enabled: true, mmPerPx: z, gridMm: 50, previous: a.chosen }).pose).toEqual(a.pose);
        expect(snapPose(frames, others, placed, c2, { enabled: true, mmPerPx: z, gridMm: 50 }).pose).toEqual(a.pose);
      }
    }), { numRuns: 3000, seed: 20261210 });
    const island = { widthMm: 1200, depthMm: 900, family: 'island' as const, rotationDeg: 0 };
    expect(snapPose(frames, others, island, vec(2000, 460), { enabled: true, mmPerPx: 20 }).candidates.filter((c) => c.kind === 'wall' || c.kind === 'neighbour')).toEqual([]);
  });

  it('[L4-SNAP-05][V9-S06] régression dérive au ré-aimantage (contre-exemple fast-check, graine 216813221) : centre (3625, −1), 8 mm/px, grille 50', () => {
    // Avant correction : grille choisie en (3650, 0), dont le centre est à 50 mm du mur → ré-aimanter sautait sur le mur.
    const opts = { enabled: true, mmPerPx: 8, gridMm: 50 } as const;
    const a = snapPose(frames, others, B600, vec(3625, -1), opts);
    const placed = { ...B600, rotationDeg: a.pose.rotationDeg };
    const c2 = poseCentre(placed, a.pose);
    expect(snapPose(frames, others, placed, c2, { ...opts, previous: a.chosen }).pose).toEqual(a.pose);
    expect(snapPose(frames, others, placed, c2, opts).pose).toEqual(a.pose);
    // Point fixe : la cible plus forte à portée de la pose aimantée est retenue dès le premier aimantage.
    expect(a.chosen?.kind).toBe('wall');
    // Dix ré-aimantages successifs : aucune dérive cumulée.
    let p = a.pose;
    for (let i = 0; i < 10; i++) p = snapPose(frames, others, { ...B600, rotationDeg: p.rotationDeg }, poseCentre(B600, p), opts).pose;
    expect(p).toEqual(a.pose);
    // Angle (deux murs à 0 mm, même emprise, deux caps) : une égalité ne fait jamais pivoter le meuble.
    const corner0 = { xMm: 3400, yMm: 0, rotationDeg: 0 };
    const corner90 = { xMm: 4000, yMm: 0, rotationDeg: 90 };
    expect(snapPose(frames, others, B600, poseCentre(B600, corner0), opts).pose).toEqual(corner0);
    const b90 = { ...B600, rotationDeg: 90 };
    expect(snapPose(frames, others, b90, poseCentre(b90, corner90), opts).pose).toEqual(corner90);
  });
});
