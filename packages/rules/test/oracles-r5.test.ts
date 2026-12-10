/**
 * Oracles du laboratoire R5 portés en TypeScript (code original) et appliqués aux VRAIES règles d'implantation — passe P1.
 * Gradation H-12 (D-R11-13, arbitrage Julien du 2026-12-10) : contact exact = PASS ; 0 < profondeur ≤ 1 mm = UNKNOWN
 * « à vérifier » ; > 1 mm = FAIL. Valeurs fabricant : aucune ; les minimums de L5-OR-10 sont SYNTHETIC.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { PlacedModule, Room } from '@kitchenos/domain';
import { content, fixtureBuilders as B, LAYOUT_FIXTURE_TIME, placeModules, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { Vec2 } from '@kitchenos/geometry';
import { dot, sub, surveyFromPolygon, vec } from '@kitchenos/geometry';
import { footprint } from '@kitchenos/layout';
import type { ManufacturerMinimumRule, RuleResult } from '../src/index';
import { analyzeRoom, applyManufacturerMinimum, DEFAULT_PARAMS, evaluateLayout, evaluateProject, grade } from '../src/index';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (rnd: () => number, lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));

type Pose = { xMm: number; yMm: number; rotationDeg: number };
const mk = (id: string, variantId: string, placement: Pose, over: Partial<PlacedModule> = {}): PlacedModule => ({
  ...moduleFromVariant({ catalog: GENERIC_CATALOG, variant: variantById(GENERIC_CATALOG, variantId)!, id, at: LAYOUT_FIXTURE_TIME, placement }),
  ...over,
});
const evalL = (room: Room, modules: readonly PlacedModule[]): RuleResult[] =>
  evaluateLayout({ room, layout: { ...content('OR', room).layout, modules } }, analyzeRoom(room), DEFAULT_PARAMS, GENERIC_CATALOG);
const of = (rs: readonly RuleResult[], rule: string, subject?: string) => rs.filter((r) => r.ruleId === rule && (subject === undefined || r.subject.id === subject));
const sm = (rs: readonly RuleResult[]) => rs.map((r) => [r.status, r.measure?.value ?? null]);
const roomFromVertices = (id: string, vertices: readonly Vec2[]): Room =>
  B.room(id, surveyFromPolygon(vertices).map((s, i) => ({ id: `w${i + 1}`, label: `Mur ${i + 1}`, lengthMm: B.known(id, Math.round(s.lengthMm!)), interiorAngleDeg: B.known(id, s.interiorAngleDeg!) })));
const F01 = ROOM_FIXTURES.F01_RECT;
const F01_FRAMES = analyzeRoom(F01).frames;

describe('oracles R5 — règles d’implantation', () => {
  it('[L5-OR-02][V6-T04] 3000 rectangles dans une pièce en L (cellules de 250 mm) : R-LAY-001 PASS ⇔ oracle par cellules', () => {
    const U = 250;
    // Pièce en L : 8 × 8 cellules privées du quart 4 ≤ a, b < 8 ; angle rentrant en (1000, 1000).
    const L_ROOM = B.room('OR2', B.walls('OR2', [8 * U, 4 * U, 4 * U, 4 * U, 4 * U, 8 * U], [90, 90, 270, 90, 90, 90]));
    const inside = (x: number, y: number, w: number, d: number): boolean => {
      for (let a = x; a < x + w; a++) for (let b = y; b < y + d; b++) if (!(a >= 0 && a < 8 && b >= 0 && b < 8 && (a < 4 || b < 4))) return false;
      return true;
    };
    const rnd = seeded(44);
    let pass = 0;
    let fail = 0;
    for (let batch = 0; batch < 100; batch++) {
      const specs = Array.from({ length: 30 }, () => ({ x: int(rnd, -2, 9), y: int(rnd, -2, 9), w: int(rnd, 1, 8), d: int(rnd, 1, 8) }));
      const mods = specs.map((s, i) => mk(`r${i}`, 'gen-filler-50', { xMm: s.x * U, yMm: s.y * U, rotationDeg: 0 }, { widthMm: s.w * U, depthMm: s.d * U }));
      const bounds = new Map(of(evalL(L_ROOM, mods), 'R-LAY-001').map((r) => [r.subject.id, r.status]));
      specs.forEach((s, i) => {
        const want = inside(s.x, s.y, s.w, s.d) ? 'PASS' : 'FAIL';
        expect(bounds.get(`r${i}`), `lot ${batch}, module ${i} ${JSON.stringify(s)}`).toBe(want);
        if (want === 'PASS') pass++; else fail++;
      });
    }
    expect(pass + fail).toBe(3000);
    expect(pass).toBeGreaterThan(100);
    expect(fail).toBeGreaterThan(100);
  });

  it('[L5-OR-04][V9-S04] contact exact = PASS ; 1 mm = UNKNOWN « à vérifier » ; 2 mm = FAIL — module, mur, élément fixe, baie, débattement, plafond', () => {
    // Deux modules contigus sur le mur 1.
    const pair = (overlap: number) => of(evalL(F01, placeModules(F01_FRAMES, [
      { id: 'a', variantId: 'gen-base-600', wall: 0, offsetMm: 200 },
      { id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 800 - overlap },
    ])), 'R-LAY-002');
    expect(sm(pair(0))).toEqual([['PASS', null]]);
    expect(sm(pair(1))).toEqual([['UNKNOWN', 1]]);
    expect(pair(1)[0]!.message).toMatch(/à vérifier, ni validé ni refusé/);
    expect(sm(pair(2))).toEqual([['FAIL', 2]]);
    // Contour de la pièce.
    const wall = (k: number) => of(evalL(F01, [mk('m', 'gen-base-600', { xMm: 1000, yMm: -k, rotationDeg: 0 })]), 'R-LAY-001', 'm');
    expect(sm(wall(0))).toEqual([['PASS', null]]);
    expect(sm(wall(1))).toEqual([['UNKNOWN', 1]]);
    expect(sm(wall(2))).toEqual([['FAIL', 2]]);
    // Élément fixe (radiateur F08, x ∈ [1600 ; 2600]).
    const F08 = ROOM_FIXTURES.F08_TECH;
    const rad = (k: number) => of(evalL(F08, placeModules(analyzeRoom(F08).frames, [{ id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 1000 + k }])), 'R-LAY-003');
    expect(sm(rad(0))).toEqual([['PASS', null]]);
    expect(sm(rad(1))).toEqual([['UNKNOWN', 1]]);
    expect(sm(rad(2))).toEqual([['FAIL', 2]]);
    // Baie de porte F01 (mur 3, [300 ; 1130]) et débattement de son vantail (charnière côté 300).
    const door = (k: number) => evalL(F01, placeModules(F01_FRAMES, [{ id: 'b', variantId: 'gen-base-600', wall: 2, offsetMm: 1130 - k }]));
    expect(sm(of(door(0), 'R-LAY-004', 'b'))).toEqual([]);
    expect(sm(of(door(0), 'R-LAY-005', 'b'))).toEqual([]);
    expect(sm(of(door(1), 'R-LAY-004', 'b'))).toEqual([['UNKNOWN', 1]]);
    expect(sm(of(door(1), 'R-LAY-005', 'b'))).toEqual([['UNKNOWN', 1]]);
    expect(sm(of(door(2), 'R-LAY-004', 'b'))).toEqual([['FAIL', 2]]);
    expect(sm(of(door(2), 'R-LAY-005', 'b'))).toEqual([['FAIL', 2]]);
    // Plafond 2500 mm.
    const ceil = (k: number) => of(evalL(F01, [mk('t', 'gen-tall-600', { xMm: 0, yMm: 0, rotationDeg: 0 }, { elevationMm: 350 + k })]), 'R-LAY-011', 't');
    expect(sm(ceil(0))).toEqual([['PASS', null]]);
    expect(sm(ceil(1))).toEqual([['UNKNOWN', 1]]);
    expect(sm(ceil(2))).toEqual([['FAIL', 2]]);
    // Aucun des cas ne devient un faux PASS : 1 mm n'est jamais validé.
    for (const rs of [pair(1), wall(1), rad(1), ceil(1)]) expect(rs.some((r) => r.status === 'PASS')).toBe(false);
  });

  it('[L5-OR-05][V6-T03] cote manquante (baie, élément fixe, plafond, débattement, allège) → UNKNOWN sans mesure, jamais 0 ni PASS', () => {
    const b1 = (frames: ReturnType<typeof analyzeRoom>['frames']) => placeModules(frames, [{ id: 'b', variantId: 'gen-base-600', wall: 2, offsetMm: 600 }]);
    const noWidth: Room = { ...F01, openings: F01.openings.map((o) => (o.id === 'door1' ? { ...o, widthMm: B.unknown('OR5') } : o)) };
    const rDoor = evalL(noWidth, b1(F01_FRAMES));
    const F08 = ROOM_FIXTURES.F08_TECH;
    const noRad: Room = { ...F08, obstacles: F08.obstacles.map((o) => (o.id === 'rad1' ? { ...o, widthMm: B.unknown('OR5') } : o)) };
    const rRad = evalL(noRad, placeModules(analyzeRoom(F08).frames, [{ id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 1300 }]));
    const noCeil: Room = { ...F01, ceilingHeightMm: B.unknown('OR5') };
    const rCeil = evalL(noCeil, [mk('t', 'gen-tall-600', { xMm: 0, yMm: 0, rotationDeg: 0 })]);
    const rFront = evalL(F01, placeModules(F01_FRAMES, [{ id: 'lv', variantId: 'gen-dishwasher-600', wall: 0, offsetMm: 200 }]));
    const F06 = ROOM_FIXTURES.F06_OPENINGS;
    const rSill = evalL(F06, placeModules(analyzeRoom(F06).frames, [{ id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 2200 }]));
    const unknowns = [
      of(rDoor, 'R-LAY-004', 'door1'), of(rDoor, 'R-LAY-005', 'door1'), of(rRad, 'R-LAY-003'),
      of(rCeil, 'R-LAY-011', 't'), of(rFront, 'R-LAY-007', 'lv'), of(rSill, 'R-LAY-006', 'b'),
    ];
    for (const rs of unknowns) {
      expect(rs.length).toBeGreaterThan(0);
      for (const r of rs) {
        expect(r.status).toBe('UNKNOWN');
        expect(r.measure).toBeNull();
      }
    }
  });

  it('[L5-OR-06] invariance des verdicts : l’ordre des modules ne change ni statut, ni mesure, ni sujet (fast-check)', () => {
    const mods = placeModules(F01_FRAMES, [
      { id: 'a', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'b', variantId: 'gen-base-600', wall: 0, offsetMm: 599 },
      { id: 'c', variantId: 'gen-base-600-drawers', wall: 0, offsetMm: 1197 },
      { id: 'd', variantId: 'gen-wall-600', wall: 0, offsetMm: 0 },
      { id: 'e', variantId: 'gen-tall-600', wall: 2, offsetMm: 1129 },
      { id: 'i', variantId: 'gen-island-1200', at: { xMm: 1500, yMm: 1099, rotationDeg: 0 } },
    ]);
    const key = (rs: readonly RuleResult[]) => rs.map((r) => `${r.ruleId}|${r.subject.kind}:${r.subject.id}|${r.status}|${r.measure?.value ?? ''}`).sort();
    const ref = key(evalL(F01, mods));
    expect(ref.some((k) => k.includes('|UNKNOWN|1'))).toBe(true);
    expect(ref.some((k) => k.includes('|FAIL|'))).toBe(true);
    fc.assert(fc.property(fc.shuffledSubarray(mods, { minLength: mods.length, maxLength: mods.length }), (perm) => {
      expect(key(evalL(F01, perm))).toEqual(ref);
    }), { numRuns: 200, seed: 20261210 });
  });

  it('[L5-OR-07][V9-S03] mur à 87° : angle recalculé dans la tolérance, module adossé PASS, poussé dans le mur → mesure = oracle analytique', () => {
    const rad = Math.PI / 180;
    const end2 = vec(4000 + 3000 * Math.cos(93 * rad), 3000 * Math.sin(93 * rad));
    const R87 = B.room('OR7', B.walls('OR7', [4000, 3000, Math.round(end2.x), Math.round(end2.y)], [87, 93, 90, 90]));
    const a = analyzeRoom(R87);
    expect(a.trace.status).toBe('closed');
    expect(a.trace.closureErrorMm!).toBeLessThanOrEqual(DEFAULT_PARAMS.closureToleranceMm);
    const [f0, f1] = [a.frames[0]!, a.frames[1]!];
    const interior = Math.acos(dot(vec(-f0.dir.x, -f0.dir.y), f1.dir)) / rad;
    expect(Math.abs(interior - 87)).toBeLessThan(1e-9);
    const room = evaluateProject(content('OR7', R87), DEFAULT_PARAMS, GENERIC_CATALOG).results;
    expect(of(room, 'R-ROOM-003').map((r) => r.status)).toEqual(['PASS']);
    const [m] = placeModules(a.frames, [{ id: 'o', variantId: 'gen-base-600', wall: 1, offsetMm: 1000 }]);
    expect(sm(of(evalL(R87, [m!]), 'R-LAY-001', 'o'))).toEqual([['PASS', null]]);
    // Oracle : profondeur du coin le plus enfoncé sous la ligne du mur oblique (calcul indépendant de la règle).
    const depth = (p: PlacedModule) => Math.max(0, -Math.min(...footprint(p).map((c) => dot(sub(c, f1.start), f1.inward))));
    const seen = new Set<string>();
    for (let k = 0; k <= 6; k++) {
      const shifted = { ...m!, xMm: m!.xMm + Math.round(-k * f1.inward.x), yMm: m!.yMm + Math.round(-k * f1.inward.y) };
      const want = depth(shifted);
      const r = of(evalL(R87, [shifted]), 'R-LAY-001', 'o')[0]!;
      const g = grade(want, DEFAULT_PARAMS.layoutToleranceMm);
      expect(r.status).toBe(g === 'clear' ? 'PASS' : g === 'tolerance' ? 'UNKNOWN' : 'FAIL');
      if (g !== 'clear') expect(Math.abs(r.measure!.value - want)).toBeLessThanOrEqual(0.051);
      seen.add(r.status);
    }
    expect([...seen].sort()).toEqual(['FAIL', 'PASS', 'UNKNOWN']);
  });

  it('[L5-OR-08] pièce concave à mur oblique : cas connus PASS / FAIL (écart assumé vs R5 qui répondait UNKNOWN, D-R11-15)', () => {
    const R = roomFromVertices('OR8', [vec(0, 0), vec(4000, 0), vec(4000, 3000), vec(2000, 1600), vec(0, 3000)]);
    const a = analyzeRoom(R);
    expect(a.trace.status).toBe('closed');
    const inside = mk('in', 'gen-base-600', { xMm: 500, yMm: 100, rotationDeg: 0 });
    const reflex = mk('rx', 'gen-base-600', { xMm: 1700, yMm: 1200, rotationDeg: 0 });
    const [oblique] = placeModules(a.frames, [{ id: 'ob', variantId: 'gen-base-600', wall: 3, offsetMm: 800 }]);
    const rs = evalL(R, [inside, reflex, oblique!]);
    expect(of(rs, 'R-LAY-001', 'in')[0]!.status).toBe('PASS');
    expect(of(rs, 'R-LAY-001', 'ob')[0]!.status).toBe('PASS');
    const rx = of(rs, 'R-LAY-001', 'rx')[0]!;
    expect(rx.status).toBe('FAIL');
    expect(rx.measure!.value).toBeGreaterThanOrEqual(150); // sommet rentrant (2000 ; 1600) à 200 mm du bord arrière du module
  });

  it('[L5-OR-09][V9-S05] R-LAY-007 : course de tiroir exacte ; porte = quarts de disque exacts ; charnière inconnue → UNKNOWN ; hors hauteur → PASS', () => {
    const block = (id: string, xMm: number, yMm: number, over: Partial<PlacedModule> = {}) => mk(id, 'gen-filler-50', { xMm, yMm, rotationDeg: 0 }, { widthMm: 40, depthMm: 40, ...over });
    const front = (rs: readonly RuleResult[], id: string) => sm(of(rs, 'R-LAY-007', id));
    // Tiroirs (course 500) : îlot à 0 / 1 / 2 mm dans la course.
    const drw = (k: number) => evalL(F01, [mk('t', 'gen-base-600-drawers', { xMm: 200, yMm: 0, rotationDeg: 0 }), mk('i', 'gen-island-1200', { xMm: 100, yMm: 1100 - k, rotationDeg: 0 })]);
    expect(front(drw(0), 't')).toEqual([['PASS', null]]);
    expect(front(drw(1), 't')).toEqual([['UNKNOWN', 1]]);
    expect(front(drw(2), 't')).toEqual([['FAIL', 2]]);
    // Porte 1 vantail 600 (charnière non documentée) ; façade de (200 ; 600) à (800 ; 600).
    const door = (b: PlacedModule) => front(evalL(F01, [mk('p', 'gen-base-600', { xMm: 200, yMm: 0, rotationDeg: 0 }), b]), 'p');
    expect(door(block('x', 480, 1160))).toEqual([['PASS', null]]); // dans le rectangle 600 × 600, hors des deux quarts de disque
    const one = door(block('x', 200, 1100)); // dans le seul quart de disque gauche
    expect(one).toEqual([['UNKNOWN', 40]]);
    expect(of(evalL(F01, [mk('p', 'gen-base-600', { xMm: 200, yMm: 0, rotationDeg: 0 }), block('x', 200, 1100)]), 'R-LAY-007', 'p')[0]!.message).toMatch(/côté de charnière/);
    const r01 = (n: number) => Math.round(n * 10) / 10;
    expect(door(block('x', 480, 900))).toEqual([['FAIL', r01(600 - Math.hypot(280, 300))]]); // dans les deux quarts : 600 − distance charnière ↔ coin du bloc
    expect(door(block('x', 480, 900, { elevationMm: 900 }))).toEqual([['PASS', null]]); // au-dessus de la façade (870 mm)
    // Porte 2 vantaux (800 : 2 × 400) : charnières aux extrémités, connues → le quart gauche seul suffit à un FAIL.
    const door2 = (b: PlacedModule) => front(evalL(F01, [mk('p', 'gen-base-800', { xMm: 200, yMm: 0, rotationDeg: 0 }), b]), 'p');
    expect(door2(block('x', 580, 950))).toEqual([['PASS', null]]); // centre, hors des deux quarts de rayon 400
    expect(door2(block('x', 200, 900))).toEqual([['FAIL', 40]]);
    // Vantaux non déductibles (débattement 450 ≠ largeur, ≠ demi-largeur) : enveloppe conservative → UNKNOWN, jamais FAIL.
    const env = mk('p', 'gen-base-600', { xMm: 200, yMm: 0, rotationDeg: 0 });
    const odd = { ...env, front: { ...env.front, clearanceMm: B.known('OR9', 450) } };
    expect(front(evalL(F01, [odd, block('x', 480, 900)]), 'p')).toEqual([['UNKNOWN', 40]]);
    expect(front(evalL(F01, [odd, block('x', 480, 1100)]), 'p')).toEqual([['PASS', null]]);
    // Mur en vis-à-vis (pièce 2000 × 1000) : tiroir 100 mm dans le mur → FAIL 100 ; vantail → FAIL 200 (quart de disque).
    const narrow = B.room('OR9', B.walls('OR9', [2000, 1000, 2000, 1000], [90, 90, 90, 90]));
    expect(front(evalL(narrow, [mk('t', 'gen-base-600-drawers', { xMm: 700, yMm: 0, rotationDeg: 0 })]), 't')).toEqual([['FAIL', 100]]);
    expect(front(evalL(narrow, [mk('p', 'gen-base-600', { xMm: 700, yMm: 0, rotationDeg: 0 })]), 'p')).toEqual([['FAIL', 200]]);
    // Module d'angle contre le mur latéral : le vantail longe le mur (contact), aucun faux conflit.
    expect(front(evalL(F01, [mk('p', 'gen-base-600', { xMm: 0, yMm: 0, rotationDeg: 0 })]), 'p')).toEqual([['PASS', null]]);
  });

  it('[L5-OR-10] garde d’applicabilité d’une règle fabricant : identité exacte, approuvée, sourcée, en mm entiers — sinon UNKNOWN (bornes SYNTHETIC 19/20/21/null)', () => {
    const rule: ManufacturerMinimumRule = { manufacturer: 'SYNTHETIC-A', reference: 'SYN-001', version: '2026.1', market: 'FR', approved: true, source: 'fixture:synthetic', unit: 'mm', minimumMm: 20 };
    const t = (observedMm: number | null, over: Partial<Record<'manufacturer' | 'reference' | 'version' | 'market', string | null>> = {}) =>
      ({ manufacturer: 'SYNTHETIC-A', reference: 'SYN-001', version: '2026.1', market: 'FR', observedMm, ...over });
    expect(applyManufacturerMinimum(rule, t(19))).toEqual({ status: 'FAIL', reason: 'applies', marginMm: -1 });
    expect(applyManufacturerMinimum(rule, t(20))).toEqual({ status: 'PASS', reason: 'applies', marginMm: 0 });
    expect(applyManufacturerMinimum(rule, t(21))).toEqual({ status: 'PASS', reason: 'applies', marginMm: 1 });
    expect(applyManufacturerMinimum(rule, t(null))).toMatchObject({ status: 'UNKNOWN', reason: 'observed_unknown', marginMm: null });
    expect(applyManufacturerMinimum(rule, t(20.5)).reason).toBe('observed_invalid');
    expect(applyManufacturerMinimum(rule, t(20, { version: '2026.2' })).reason).toBe('identity_mismatch');
    expect(applyManufacturerMinimum(rule, t(20, { market: null })).reason).toBe('identity_mismatch');
    expect(applyManufacturerMinimum(rule, t(20, { reference: 'syn-001' })).reason).toBe('identity_mismatch');
    expect(applyManufacturerMinimum({ ...rule, approved: false }, t(20)).reason).toBe('not_approved');
    expect(applyManufacturerMinimum({ ...rule, source: '  ' }, t(20)).reason).toBe('source_missing');
    expect(applyManufacturerMinimum({ ...rule, unit: 'cm' }, t(20)).reason).toBe('unit_not_mm');
    expect(applyManufacturerMinimum({ ...rule, minimumMm: 19.5 }, t(20)).reason).toBe('minimum_invalid');
    for (const bad of [t(20, { version: '2026.2' }), t(null)]) expect(applyManufacturerMinimum(rule, bad).status).toBe('UNKNOWN');
  });
});
