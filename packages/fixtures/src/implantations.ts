/**
 * Implantations de référence FICTIVES (P3a1) : linéaire, L, U, îlot, mur biais, charge à 100 modules.
 * Catalogue générique uniquement ; aucune donnée fabricant, aucun prix. Réutilisées pour les captures P3, les mesures
 * de performance et, en P6, les fixtures Bridge F-W01..05.
 *
 * Les poses sont calculées par `placeOnWall` à partir des repères de murs fournis par l'appelant (`analyzeRoom`),
 * pour que ce paquet ne dépende pas du moteur de règles.
 */
import type { ProjectContent, Room } from '@kitchenos/domain';
import type { WallFrame } from '@kitchenos/geometry';
import { content, fixtureBuilders, ROOM_FIXTURES } from './index';
import type { ModuleSpec } from './layout';
import { placeModules, withLayout } from './layout';

export type ImplantationId = 'LIN' | 'L' | 'U' | 'ILOT' | 'OBL' | 'STRESS100';

export interface Implantation {
  readonly id: ImplantationId;
  readonly label: string;
  /** Pièce : fixture de relevé existante, ou pièce de charge générée. */
  readonly room: () => Room;
  readonly specs: (frames: readonly (WallFrame | null)[]) => readonly ModuleSpec[];
  /** Débord du plan de travail (mm) déclaré dans la fixture ; null = inconnu. */
  readonly overhangMm: number | null;
}

const run = (wall: number, items: readonly (readonly [string, string, number])[]): ModuleSpec[] =>
  items.map(([id, variantId, offsetMm]) => ({ id, variantId, wall, offsetMm }));

const LINEAR_W1 = run(0, [
  ['f1', 'gen-tall-fridge-600', 0], ['t1', 'gen-tall-oven-600', 600], ['b1', 'gen-base-600-drawers', 1200],
  ['s1', 'gen-sink-800', 1800], ['d1', 'gen-dishwasher-600', 2600], ['p1', 'gen-hob-base-600', 3200],
  ['h1', 'gen-wall-400', 2800], ['v1', 'gen-hood-600', 3200],
]);

/** Pièce de charge 15 × 12 m (perf seulement, non réaliste). */
const stressRoom = (): Room => fixtureBuilders.room('P100', fixtureBuilders.walls('P100', [15000, 12000, 15000, 12000], [90, 90, 90, 90]));

export const IMPLANTATIONS: Readonly<Record<ImplantationId, Implantation>> = Object.freeze({
  LIN: { id: 'LIN', label: 'Linéaire 4 m sous fenêtre (F01)', room: () => ROOM_FIXTURES.F01_RECT, specs: () => LINEAR_W1, overhangMm: 20 },
  L: {
    // Grande partie de la pièce en L (x ∈ [0 ; 2000]) : murs 6 (3 m) et 5 (2 m), angle en (0 ; 3000).
    id: 'L', label: 'En L (pièce F02)', room: () => ROOM_FIXTURES.F02_L, overhangMm: 20,
    specs: () => [
      ...run(5, [['c1', 'gen-base-corner-900-start', 0], ['s1', 'gen-sink-800', 900], ['d1', 'gen-dishwasher-600', 1700], ['b1', 'gen-base-600', 2300], ['h1', 'gen-wall-600', 900], ['h2', 'gen-wall-600', 1500]]),
      ...run(4, [['p1', 'gen-hob-base-600', 200], ['b2', 'gen-base-600-drawers', 800], ['v1', 'gen-hood-600', 200], ['h3', 'gen-wall-600', 800]]),
    ],
  },
  U: {
    id: 'U', label: 'En U (pièce F01)', room: () => ROOM_FIXTURES.F01_RECT, overhangMm: 20,
    specs: () => [
      ...run(0, [['c1', 'gen-base-corner-900-start', 0], ['s1', 'gen-sink-800', 900], ['d1', 'gen-dishwasher-600', 1700], ['b1', 'gen-base-400', 2300], ['b2', 'gen-base-400', 2700], ['c2', 'gen-base-corner-900-end', 3100], ['h1', 'gen-wall-600', 2700]]),
      // Mur 2 arrêté à 1 800 mm : au-delà, le vantail de la porte du mur 3 balaie la zone (R-LAY-005).
      ...run(1, [['p1', 'gen-hob-base-600', 600], ['b3', 'gen-base-600-drawers', 1200], ['v1', 'gen-hood-600', 600], ['h3', 'gen-wall-600', 1200]]),
      ...run(3, [['f1', 'gen-tall-fridge-600', 600], ['t1', 'gen-tall-oven-600', 1200], ['b5', 'gen-base-600', 1800]]),
    ],
  },
  ILOT: {
    id: 'ILOT', label: 'Linéaire et îlot (F01)', room: () => ROOM_FIXTURES.F01_RECT, overhangMm: 20,
    // Îlot tourné de 180° : façade vers le linéaire, emprise x ∈ [1400 ; 2600], y ∈ [1600 ; 2500].
    specs: () => [...LINEAR_W1, { id: 'i1', variantId: 'gen-island-1200', at: { xMm: 2600, yMm: 2500, rotationDeg: 180 } }],
  },
  OBL: {
    id: 'OBL', label: 'Mur biais (pièce trapèze F04)', room: () => ROOM_FIXTURES.F04_TRAPEZOID, overhangMm: 20,
    specs: () => [
      ...run(3, [['o1', 'gen-base-600', 300], ['o2', 'gen-sink-600', 900]]),
      // Mur 1 commencé à 1 900 mm : près de l'angle aigu (≈ 74°) avec le biais, les façades doivent pouvoir s'ouvrir
      // et le passage rester ≥ 900 mm (cible de confort déclarée).
      ...run(0, [['b1', 'gen-base-600-drawers', 1900], ['p1', 'gen-hob-base-600', 2500], ['b2', 'gen-base-800', 3100], ['v1', 'gen-hood-600', 2500]]),
    ],
  },
  STRESS100: {
    id: 'STRESS100', label: 'Charge : 100 modules (15 × 12 m, perf seulement)', room: stressRoom, overhangMm: 20,
    specs: (frames) => {
      const out: ModuleSpec[] = [];
      frames.forEach((f, w) => {
        if (!f) return;
        for (let off = 600; off + 600 <= f.lengthMm - 600; off += 600) out.push({ id: `s${w}-${off}`, variantId: 'gen-base-600', wall: w, offsetMm: off });
      });
      for (let off = 600; out.length < 100; off += 600) out.push({ id: `u0-${off}`, variantId: 'gen-wall-600', wall: 0, offsetMm: off });
      return out;
    },
  },
});

/** Contenu complet d'une implantation, avec les repères calculés par l'appelant pour SA pièce (`analyzeRoom(room)`). */
export function implantationContent(id: ImplantationId, framesOf: (room: Room) => readonly (WallFrame | null)[]): ProjectContent {
  const im = IMPLANTATIONS[id];
  const room = im.room();
  const c = { ...content(`IMP-${id}`, room), name: `Exemple fictif — ${im.label}` };
  const frames = framesOf(room);
  return withLayout(c, placeModules(frames, im.specs(frames)), im.overhangMm);
}
