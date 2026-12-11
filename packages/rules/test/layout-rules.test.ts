import { describe, expect, it } from 'vitest';
import type { PlacedModule, ProjectContent, Room } from '@kitchenos/domain';
import { content, fixtureBuilders as B, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import type { ModuleSpec } from '@kitchenos/fixtures';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { analyzeRoom, collidingModuleIds, DEFAULT_PARAMS, evaluateProject, LAYOUT_RULESET } from '../src/index';
import type { RuleResult } from '../src/index';

const rect = (id: string, w: number, h: number, extra: Partial<Room> = {}): Room => B.room(id, B.walls(id, [w, h, w, h], [90, 90, 90, 90]), extra);

function project(room: Room, specs: readonly ModuleSpec[], overhang: number | null = null, id = 'LX'): ProjectContent {
  const c = content(id, room);
  return withLayout(c, placeModules(analyzeRoom(room).frames, specs), overhang);
}
const run = (c: ProjectContent) => evaluateProject(c, DEFAULT_PARAMS, GENERIC_CATALOG).results;
const of = (rs: readonly RuleResult[], rule: string, subject?: string) => rs.filter((r) => r.ruleId === rule && (subject === undefined || r.subject.id === subject));

describe('règles d’implantation L3', () => {
  it('[L3-RULE-01][M02-08][T08] îlot qui traverse un mur connu → FAIL mesuré ; modules qui se chevauchent → FAIL ; meuble haut au-dessus d’un bas → aucun faux conflit', () => {
    const c = project(ROOM_FIXTURES.F01_RECT, [
      { id: 'ilot', variantId: 'gen-island-1200', at: { xMm: 3400, yMm: 1000, rotationDeg: 0 } },
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 300 },
      { id: 'h1', variantId: 'gen-wall-600', wall: 0, offsetMm: 0 },
    ]);
    const rs = run(c);
    const bound = of(rs, 'R-LAY-001', 'ilot')[0]!;
    expect(bound.status).toBe('FAIL');
    expect(bound.measure).toEqual({ value: 600, unit: 'mm' });
    const ov = of(rs, 'R-LAY-002').filter((r) => r.status === 'FAIL');
    expect(ov).toHaveLength(1);
    expect(ov[0]!.measure!.value).toBe(300);
    expect(ov[0]!.message).toMatch(/chevauche/);
    expect(ov.some((r) => r.subject.id === 'h1' || r.message.includes('Meuble haut'))).toBe(false);
    expect([...collidingModuleIds(rs)].sort()).toEqual(['b2', 'ilot']);
  });

  it('[L3-RULE-02][A06][V9-S13] module dans un radiateur fixe → FAIL ; l’élément fixe n’est ni déplacé ni supprimé', () => {
    const c = project(ROOM_FIXTURES.F08_TECH, [{ id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 1700 }], null, 'F08');
    const before = structuredClone(c);
    const rs = run(c);
    const f = of(rs, 'R-LAY-003', 'b1')[0]!;
    expect(f.status).toBe('FAIL');
    expect(f.message).toMatch(/reste en place : aucune suppression automatique/);
    expect(f.alternatives).not.toContain('Supprimer l’élément');
    expect(c).toEqual(before);
    expect(c.room.obstacles.map((o) => o.id)).toEqual(['rad1', 'sink0']);
  });

  it('[L3-RULE-03][M03-04] vantail de porte qui heurte un module connu → FAIL mesuré ; sens inconnu → UNKNOWN, jamais PASS', () => {
    const c = project(ROOM_FIXTURES.F01_RECT, [{ id: 'col', variantId: 'gen-tall-600', wall: 1, offsetMm: 2100 }]);
    const rs = run(c);
    const sw = of(rs, 'R-LAY-005', 'col')[0]!;
    expect(sw.status).toBe('FAIL');
    // D-R11-13 : mesure = plus petite translation qui libère le vantail (300 mm vers la charnière), et non plus l'intrusion radiale (530 mm).
    expect(sw.measure!.value).toBeCloseTo(300, 6);
    expect(of(rs, 'R-LAY-004').every((r) => r.status === 'PASS')).toBe(true);
    const c6 = project(ROOM_FIXTURES.F06_OPENINGS, [{ id: 'b1', variantId: 'gen-base-600', wall: 1, offsetMm: 0 }], null, 'F06');
    const u = of(run(c6), 'R-LAY-005', 'swingU')[0]!;
    expect(u.status).toBe('UNKNOWN');
  });

  it('[L3-RULE-04][M03-05][V9-S05] débattement d’appareil inconnu → UNKNOWN (aucun faux PASS) ; façade connue qui bute → FAIL', () => {
    const c = project(ROOM_FIXTURES.F01_RECT, [
      { id: 'lv', variantId: 'gen-dishwasher-600', wall: 3, offsetMm: 100 },
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'ilot', variantId: 'gen-island-1200', at: { xMm: 0, yMm: 1100, rotationDeg: 0 } },
    ]);
    const rs = run(c);
    const lv = of(rs, 'R-LAY-007', 'lv');
    expect(lv.map((r) => r.status)).toEqual(['UNKNOWN']);
    expect(lv[0]!.message).toMatch(/aucun faux PASS/);
    const b1 = of(rs, 'R-LAY-007', 'b1')[0]!;
    expect(b1.status).toBe('FAIL');
    expect(b1.measure!.value).toBe(100);
  });

  it('[L3-RULE-05][M03-01][M03-02][M03-03][M02-09][V7-07] passage : 890 → alerte ; 900 → cible atteinte ; débord inconnu → non certifié ; jamais « PMR »', () => {
    const spec = [{ id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 1000 }] as const;
    const p890 = of(run(project(rect('P1', 4000, 1490), spec, 0)), 'R-LAY-008', 'b1')[0]!;
    expect(p890.status).toBe('FAIL');
    expect(p890.measure!.value).toBe(890);
    expect(p890.message).toMatch(/cible de confort 900 mm \(déclarée, H-20\) — ce n’est pas une norme d’accessibilité PMR/);
    const p900 = of(run(project(rect('P2', 4000, 1500), spec, 0)), 'R-LAY-008', 'b1')[0]!;
    expect(p900.status).toBe('PASS');
    expect(p900.measure!.value).toBe(900);
    expect(p900.message).toMatch(/pas une norme d’accessibilité PMR/);
    const pUnknown = of(run(project(rect('P3', 4000, 3000), spec, null)), 'R-LAY-008', 'b1')[0]!;
    expect(pUnknown.status).toBe('UNKNOWN');
    expect(pUnknown.message).toMatch(/débord du plan de travail inconnu — passage non certifié/);
    const pOver = of(run(project(rect('P4', 4000, 1500), spec, 20)), 'R-LAY-008', 'b1')[0]!;
    expect(pOver).toMatchObject({ status: 'FAIL', measure: { value: 880 } });
    // Vis-à-vis : le débord des DEUX plans réduit le passage (940 − 2 × 20 = 900).
    const face = run(project(rect('P5', 4000, 2140), [...spec, { id: 'b2', variantId: 'gen-base-600', wall: 2, offsetMm: 2400 }], 20));
    expect(of(face, 'R-LAY-008', 'b1')[0]).toMatchObject({ status: 'PASS', measure: { value: 900 } });
    for (const r of [p890, p900, pUnknown, pOver]) expect(r.message).not.toMatch(/conforme|accessible aux|certifié PMR|norme PMR respectée/i);
  });

  it('[L3-RULE-06][M04-12] relevé incomplet : passage et limites INCONNUS, aucune validation inventée', () => {
    const c = withLayout(content('F09', ROOM_FIXTURES.F09_INCOMPLETE), placeModules([], [{ id: 'b1', variantId: 'gen-base-600', at: { xMm: 100, yMm: 0, rotationDeg: 0 } }]));
    const rs = run(c);
    for (const id of ['R-LAY-001', 'R-LAY-008', 'R-LAY-011']) expect(of(rs, id, 'b1').map((r) => r.status)).toEqual(['UNKNOWN']);
    expect(of(rs, 'R-LAY-008', 'b1')[0]!.message).toMatch(/aucune validation inventée/);
  });

  it('[L3-RULE-07][M05-09] variante hors corpus ou dimensions modifiées → avertissement et mapping humain ; existant sans référence → N/A', () => {
    const [m] = placeModules(analyzeRoom(ROOM_FIXTURES.F01_RECT).frames, [{ id: 'x', variantId: 'gen-base-600', wall: 0, offsetMm: 0 }]);
    const mods: PlacedModule[] = [
      { ...m!, id: 'hors', catalogRef: { ...m!.catalogRef!, variantId: 'gen-base-650' } },
      { ...m!, id: 'modif', yMm: 0, xMm: 700, widthMm: 650 },
      { ...m!, id: 'gen', xMm: 1400 },
      { ...m!, id: 'exist', xMm: 2100, catalogRef: null, state: 'existing' },
      { ...m!, id: 'libre', xMm: 2800, catalogRef: null },
    ];
    const rs = run(withLayout(content('F01', ROOM_FIXTURES.F01_RECT), mods));
    expect(of(rs, 'R-LAY-009', 'hors')[0]).toMatchObject({ status: 'UNKNOWN', message: expect.stringMatching(/hors corpus — mapping humain requis, aucune référence inventée/) });
    expect(of(rs, 'R-LAY-009', 'modif')[0]).toMatchObject({ status: 'UNKNOWN', message: expect.stringMatching(/dimensions modifiées/) });
    expect(of(rs, 'R-LAY-009', 'gen')[0]).toMatchObject({ status: 'UNKNOWN', severity: 'info', message: expect.stringMatching(/non encore validées \(CAT-01\)/) });
    expect(of(rs, 'R-LAY-009', 'exist')[0]!.status).toBe('NOT_APPLICABLE');
    expect(of(rs, 'R-LAY-009', 'libre')[0]).toMatchObject({ status: 'UNKNOWN', message: expect.stringMatching(/correspondance à établir par un humain/) });
    expect(of(rs, 'R-LAY-009').some((r) => r.status === 'PASS')).toBe(false);
  });

  it('[L3-RULE-08][M02-05] évier déplacé : réseaux inconnus → INCONNU ; réseaux connus → distance affichée, sans seuil inventé', () => {
    const f08 = project(ROOM_FIXTURES.F08_TECH, [{ id: 'ev', variantId: 'gen-sink-800', wall: 2, offsetMm: 1000 }], null, 'F08');
    expect(of(run(f08), 'R-LAY-010', 'ev')[0]).toMatchObject({ status: 'UNKNOWN', message: expect.stringMatching(/position des réseaux inconnue/) });
    const loc = (off: number) => B.known('U1', { wallId: 'w1', offsetMm: off });
    const room: Room = { ...ROOM_FIXTURES.F01_RECT, utilities: [{ id: 'eau', kind: 'water_supply', location: loc(500) }, { id: 'evac', kind: 'drain', location: loc(700) }] };
    const r = of(run(project(room, [{ id: 'ev', variantId: 'gen-sink-800', wall: 2, offsetMm: 1000 }])), 'R-LAY-010', 'ev')[0]!;
    expect(r.status).toBe('PASS');
    expect(r.message).toMatch(/arrivée d’eau à [\d\s ,]+ mm \(déclaratif\) ; évacuation à [\d\s ,]+ mm \(déclaratif\)\. Distance non évaluée \(aucun seuil sourcé\)/);
  });

  it('[L3-RULE-09][M02-07] fenêtre présente, évier ailleurs : aucun ancrage imposé ; seul un module qui masque le vitrage est signalé', () => {
    const rs = run(project(ROOM_FIXTURES.F01_RECT, [
      { id: 'ev', variantId: 'gen-sink-800', wall: 2, offsetMm: 1500 },
      { id: 'bas', variantId: 'gen-base-600', wall: 0, offsetMm: 1600 },
    ]));
    expect(rs.filter((r) => r.subject.id === 'ev' && r.status === 'FAIL')).toEqual([]);
    expect(rs.some((r) => /sous la fenêtre/i.test(r.message) && r.subject.id === 'ev')).toBe(false);
    expect(of(rs, 'R-LAY-006').map((r) => r.status)).toEqual(['PASS']);
    const tall = run(project(ROOM_FIXTURES.F01_RECT, [{ id: 'col', variantId: 'gen-tall-600', wall: 0, offsetMm: 1600 }]));
    expect(of(tall, 'R-LAY-006', 'col')[0]!.status).toBe('FAIL');
  });

  it('[L3-RULE-10][M03-07][V7-07] collision certaine → FAIL « à corriger » avec alternatives proposées, jamais appliquées ; évaluation pure', () => {
    const c = project(ROOM_FIXTURES.F01_RECT, [{ id: 'ilot', variantId: 'gen-island-1200', at: { xMm: 3400, yMm: 1000, rotationDeg: 0 } }]);
    const frozen = structuredClone(c);
    const rs = run(c);
    const f = of(rs, 'R-LAY-001', 'ilot')[0]!;
    expect(f.status).toBe('FAIL');
    expect(f.alternatives.length).toBeGreaterThan(0);
    expect(c).toEqual(frozen);
    expect(JSON.stringify(rs)).toBe(JSON.stringify(run(structuredClone(c))));
  });

  it('[L3-RULE-11][PRD-RU-02][PRD-RU-03] familles de contrôles couvertes ; seuil métier = déclaré « à valider », aucune norme revendiquée', () => {
    const ids = LAYOUT_RULESET.rules.map((r) => r.id);
    expect(ids).toEqual(['R-LAY-001', 'R-LAY-002', 'R-LAY-003', 'R-LAY-004', 'R-LAY-005', 'R-LAY-006', 'R-LAY-007', 'R-LAY-008', 'R-LAY-009', 'R-LAY-010', 'R-LAY-011', 'R-LAY-012', 'R-LAY-013']);
    for (const r of LAYOUT_RULESET.rules) {
      expect(r.source.length).toBeGreaterThan(0);
      expect(['DETERMINISTIC_GEOMETRY', 'DECLARED_OWNER', 'DECLARED_PRD']).toContain(r.sourceStatus);
      expect(r.requiredData.length).toBeGreaterThan(0);
    }
    const passage = LAYOUT_RULESET.rules.find((r) => r.id === 'R-LAY-008')!;
    expect(passage.sourceStatus).toBe('DECLARED_OWNER');
    expect(passage.source).toMatch(/H-20/);
    expect(passage.source).toMatch(/Jamais présentée comme une conformité d’accessibilité \(PMR\)/);
    expect(DEFAULT_PARAMS.passageComfortTargetMm).toBe(900);
    expect(LAYOUT_RULESET.rules.find((r) => r.id === 'R-LAY-010')!.source).toMatch(/aucun seuil technique sourcé/);
    // Plafond : module trop haut → FAIL géométrique.
    const low: Room = { ...ROOM_FIXTURES.F01_RECT, ceilingHeightMm: B.known('LOW', 2100) };
    expect(of(run(project(low, [{ id: 'col', variantId: 'gen-tall-600', wall: 3, offsetMm: 1000 }])), 'R-LAY-011', 'col')[0]).toMatchObject({ status: 'FAIL', measure: { value: 50 } });
  });
});
