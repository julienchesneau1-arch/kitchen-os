/**
 * [L6-SNAP-02] Dérive de ré-aimantation (P2 §4, signalée par Julien le 10/12) : cycles de gestes alternant grille / mur /
 * voisin, sur un mur droit (F01) et un mur oblique à 87°. Aucun état caché : chaque pose relâchée est un point fixe,
 * et revenir à la même cible brute dans un nouveau geste redonne exactement la même pose, quel que soit l'historique.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { PlacedModule, Room } from '@kitchenos/domain';
import { content, fixtureBuilders as B, placeModules, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { analyzeRoom, DEFAULT_PARAMS, evaluateLayout } from '@kitchenos/rules';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import type { Vec2, WallFrame } from '@kitchenos/geometry';
import { add, dot, scale, sub, vec } from '@kitchenos/geometry';
import type { Placement, SnapResult } from '../src/index';
import { footprint, poseCentre, snapPose } from '../src/index';

const rad = Math.PI / 180;
const end2 = vec(4000 + 3000 * Math.cos(93 * rad), 3000 * Math.sin(93 * rad));
const R87: Room = B.room('S87', B.walls('S87', [4000, 3000, Math.round(end2.x), Math.round(end2.y)], [87, 93, 90, 90]));

interface Case { readonly name: string; readonly room: Room; readonly wall: number }
const CASES: readonly Case[] = [
  { name: 'mur droit (F01, mur 1)', room: ROOM_FIXTURES.F01_RECT, wall: 0 },
  { name: 'mur oblique 87° (mur 2)', room: R87, wall: 1 },
];

const B600 = { widthMm: 600, depthMm: 600, family: 'base' as const, rotationDeg: 0 };

/**
 * Un geste, modélisé comme dans le Studio (StudioScreen, onPointerDown/Move) : aucun candidat précédent au premier pas,
 * puis candidat chaîné ; chaque position brute = ancrage (centre de la pose courante) + déplacement du pointeur.
 */
function gesture(frames: readonly (WallFrame | null)[], others: readonly PlacedModule[], from: Placement, deltas: readonly Vec2[], opts: { mmPerPx: number; gridMm: number }): SnapResult {
  const m = { ...B600, rotationDeg: from.rotationDeg };
  const anchor = poseCentre(m, from);
  let r: SnapResult | null = null;
  for (const d of deltas) r = snapPose(frames, others, m, add(anchor, d), { enabled: true, ...opts, previous: r?.chosen ?? null });
  return r!;
}

/** Profondeur (mm) du coin le plus enfoncé derrière la face intérieure d'un mur (oracle indépendant de la règle). */
const sameHeading = (a: number, b: number): boolean => Math.abs(((a - b + 540) % 360) - 180) < 0.01;
const depthBehind = (p: PlacedModule, f: WallFrame): number => Math.max(0, -Math.min(...footprint(p).map((c) => dot(sub(c, f.start), f.inward))));

describe('[L6-SNAP-02] cycles de ré-aimantation sans dérive', () => {
  for (const tc of CASES) {
    it(`[L6-SNAP-02][V9-S06] ${tc.name} : 200 gestes grille ↔ mur ↔ voisin, points fixes, aucune dérive, aucun empiètement`, () => {
      const frames = analyzeRoom(tc.room).frames;
      const f = frames[tc.wall]!;
      const [n] = placeModules(frames, [{ id: 'nb', variantId: 'gen-base-600', wall: tc.wall, offsetMm: 1500 }]);
      const others = [n!];
      // Cibles : près du mur (dos à < seuil), près du voisin, en plein sol (grille seule).
      const onWall = (along: number, off: number): Vec2 => add(add(f.start, scale(f.dir, along)), scale(f.inward, 300 + off));
      const target = fc.oneof(
        fc.record({ a: fc.integer({ min: 350, max: 1100 }), o: fc.integer({ min: -20, max: 20 }) }).map(({ a, o }) => onWall(a, o)),
        fc.record({ a: fc.integer({ min: 2390, max: 2420 }), o: fc.integer({ min: -15, max: 15 }) }).map(({ a, o }) => onWall(a, o)),
        fc.record({ a: fc.integer({ min: 700, max: 3000 }), o: fc.integer({ min: 700, max: 1500 }) }).map(({ a, o }) => onWall(a, o)),
      );
      fc.assert(fc.property(fc.array(target, { minLength: 200, maxLength: 200 }), fc.constantFrom(2, 8), fc.integer({ min: 1, max: 5 }), (targets, z, steps) => {
        const opts = { mmPerPx: z, gridMm: 50 };
        let pose: Placement = { xMm: 2000, yMm: 1500, rotationDeg: 0 };
        for (const t of targets) {
          // Geste en `steps` pas vers la cible t.
          const anchor = poseCentre(B600, pose);
          const delta = sub(t, anchor);
          const r = gesture(frames, others, pose, Array.from({ length: steps }, (_, s) => scale(delta, (s + 1) / steps)), opts);
          pose = r.pose;
          expect(Number.isInteger(pose.xMm) && Number.isInteger(pose.yMm)).toBe(true);
          // Point fixe : reprendre le meuble sans bouger le laisse exactement en place (avec ou sans candidat précédent).
          const placed = { ...B600, rotationDeg: pose.rotationDeg };
          const c = poseCentre(placed, pose);
          expect(snapPose(frames, others, placed, c, { enabled: true, ...opts }).pose).toEqual(pose);
          expect(snapPose(frames, others, placed, c, { enabled: true, ...opts, previous: r.chosen }).pose).toEqual(pose);
          // Adossé à un mur (ou au voisin, sur le mur du voisin) : jamais derrière la face de CE mur (contact exact = 0,
          // arrondi vers la pièce). Un empiètement sur un AUTRE mur (angle aigu) n'est pas masqué : les règles le signalent.
          const wallOf = r.chosen?.kind === 'wall' ? frames[Number(r.chosen.ref.slice(5))] : r.chosen?.kind === 'neighbour' && sameHeading(pose.rotationDeg, n!.rotationDeg) ? f : null;
          if (wallOf) expect(depthBehind({ ...n!, id: 'm', ...pose }, wallOf)).toBeLessThanOrEqual(1e-6);
        }
        // Aucune dérive cumulée : 30 allers-retours identiques (aller vers la 1re cible, retour au point de départ du
        // geste). L'hystérésis peut retenir une autre cible au premier retour (écart borné par seuil + hystérésis),
        // puis la pose ne bouge plus : stabilisation en ≤ 2 allers-retours, jamais de glissement progressif.
        const d = sub(targets[0]!, poseCentre(B600, pose));
        const wideMm = (12 + 6) * z;
        const seq: Placement[] = [pose];
        for (let k = 0; k < 30; k++) seq.push(gesture(frames, others, seq[k]!, [d, vec(0, 0)], opts).pose);
        for (let k = 2; k < seq.length; k++) expect(seq[k]).toEqual(seq[2]);
        const c0 = poseCentre(B600, seq[0]!);
        const cN = poseCentre(B600, seq[30]!);
        expect(Math.hypot(cN.x - c0.x, cN.y - c0.y)).toBeLessThanOrEqual(2 * wideMm);
      }), { numRuns: 40, seed: 20261211 });
    });
  }

  it('[L6-SNAP-02][V9-S06] mur oblique 87° : module adossé par aimantation = R-LAY-001 PASS (aucun « à vérifier » dû à l’arrondi)', () => {
    const frames = analyzeRoom(R87).frames;
    const f = frames[1]!;
    for (let along = 350; along <= 2600; along += 37) {
      const c = add(add(f.start, scale(f.dir, along)), scale(f.inward, 305));
      const r = snapPose(frames, [], B600, c, { enabled: true, mmPerPx: 8, gridMm: 50 });
      expect(r.chosen?.kind).toBe('wall');
      const [ref] = placeModules(frames, [{ id: 'm', variantId: 'gen-base-600', wall: 1, offsetMm: 0 }]);
      const m: PlacedModule = { ...ref!, ...r.pose };
      const res = evaluateLayout({ room: R87, layout: { ...content('S87', R87).layout, modules: [m] } }, analyzeRoom(R87), DEFAULT_PARAMS, GENERIC_CATALOG)
        .filter((x) => x.ruleId === 'R-LAY-001' && x.subject.id === 'm');
      expect(res.map((x) => x.status)).toEqual(['PASS']);
    }
  });
});
