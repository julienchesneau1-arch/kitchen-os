/**
 * P3b2a — compositions GÉNÉRIQUES de façades et système de prise (D-R11-52, D-R11-54, D-R11-55).
 * Catalogue (compatibilités H-46), validateur strict, R-LAY-007 1.2.0 (union mixte), R-LAY-013 (jamais PASS),
 * projection de scène (geometryHash inchangé) et symbole 2D.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { CompositionId, PlacedModule, ProjectContent, Room } from '@kitchenos/domain';
import { canonicalJson, COMPOSITION_IDS, COMPOSITION_ROWS, HANDLE_SYSTEMS, parseProjectContent } from '@kitchenos/domain';
import { content, LAYOUT_FIXTURE_TIME, ROOM_FIXTURES } from '@kitchenos/fixtures';
import {
  checkComposition, compositionById, compositionsFor, compositionTarget, CTO_COMPOSITION_POLICY, DRAWER_TRAVEL_MM, frontFromComposition,
  GENERIC_CATALOG, GENERIC_COMPOSITIONS, GENERIC_PROPORTIONS_NOTE, moduleFromVariant, variantById,
} from '@kitchenos/catalog';
import { buildScene, geometryHash, planSymbols, sceneDigest } from '@kitchenos/layout';
import type { RuleResult } from '../src/index';
import { analyzeRoom, DEFAULT_PARAMS, evaluateLayout } from '../src/index';

type Pose = { xMm: number; yMm: number; rotationDeg: number };
const F01 = ROOM_FIXTURES.F01_RECT;
const mk = (id: string, variantId: string, placement: Pose, over: Partial<PlacedModule> = {}): PlacedModule => ({
  ...moduleFromVariant({ catalog: GENERIC_CATALOG, variant: variantById(GENERIC_CATALOG, variantId)!, id, at: LAYOUT_FIXTURE_TIME, placement }),
  ...over,
});
const compose = (m: PlacedModule, id: CompositionId): PlacedModule => ({ ...m, front: frontFromComposition(m, id, LAYOUT_FIXTURE_TIME) });
const withModules = (room: Room, modules: readonly PlacedModule[], extra: Partial<ProjectContent['layout']> = {}): ProjectContent => {
  const c = content('FC', room);
  return { ...c, layout: { ...c.layout, modules, ...extra } };
};
const evalC = (c: ProjectContent): RuleResult[] => evaluateLayout({ room: c.room, layout: c.layout }, analyzeRoom(c.room), DEFAULT_PARAMS, GENERIC_CATALOG);
const of = (rs: readonly RuleResult[], rule: string, subject?: string) => rs.filter((r) => r.ruleId === rule && (subject === undefined || r.subject.id === subject));
const sm = (rs: readonly RuleResult[]) => rs.map((r) => [r.status, r.measure?.value ?? null]);
const allowed = (variantId: string, widthMm?: number) => {
  const m = mk('m', variantId, { xMm: 0, yMm: 0, rotationDeg: 0 });
  const w = widthMm ?? m.widthMm;
  const sized = { ...m, widthMm: w, front: { ...m.front, spanToMm: w } };
  return compositionsFor(sized, CTO_COMPOSITION_POLICY).filter((c) => c.ok).map((c) => c.id);
};
const ALL = [...COMPOSITION_IDS];

describe('P3b2a — compositions génériques de façades', () => {
  it('[PRD-G5-01][PRD-G5-03] table et compatibilités H-46 : bas tout, hauts / colonnes / évier portes seules, appareils / angle / fileur verrouillés, vantail 300–600 mm', () => {
    expect(GENERIC_COMPOSITIONS.map((c) => c.label)).toEqual(['1 porte', '2 portes', '1 tiroir + 1 porte', '1 tiroir + 2 portes', '2 coulissants', '1 tiroir + 2 coulissants', '3 tiroirs', '4 tiroirs']);
    expect(Object.isFrozen(COMPOSITION_ROWS)).toBe(true);
    expect(allowed('gen-base-600')).toEqual(ALL);
    expect(allowed('gen-island-1200', 600)).toEqual(ALL);
    expect(allowed('gen-base-300')).toEqual(ALL.filter((id) => !compositionById(id).rows.some((r) => r.kind === 'door' && r.leaves === 2)));
    expect(allowed('gen-base-800')).toEqual(ALL.filter((id) => !compositionById(id).rows.some((r) => r.kind === 'door' && r.leaves === 1)));
    expect(allowed('gen-wall-600')).toEqual(['door1', 'door2']);
    expect(allowed('gen-tall-600')).toEqual(['door1', 'door2']);
    expect(allowed('gen-sink-600')).toEqual(['door1', 'door2']);
    expect(allowed('gen-wall-800')).toEqual(['door2']);
    for (const v of ['gen-dishwasher-600', 'gen-base-corner-900-end', 'gen-filler-50', 'gen-tall-oven-600', 'gen-tall-fridge-600', 'gen-hood-600']) {
      const m = mk('m', v, { xMm: 0, yMm: 0, rotationDeg: 0 });
      expect(compositionTarget(m).ok, v).toBe(false);
      expect(allowed(v), v).toEqual([]);
    }
    // Refus explicite avec motif, jamais d'ajustement silencieux.
    const wall = mk('h', 'gen-wall-600', { xMm: 0, yMm: 0, rotationDeg: 0 });
    expect(checkComposition(wall, 'drawer3', CTO_COMPOSITION_POLICY)).toEqual({ id: 'drawer3', ok: false, reason: 'Meuble haut : portes seulement.' });
    const narrow = mk('b', 'gen-base-300', { xMm: 0, yMm: 0, rotationDeg: 0 });
    expect(checkComposition(narrow, 'door2', CTO_COMPOSITION_POLICY)).toMatchObject({ ok: false, reason: expect.stringMatching(/Vantail de 150 mm hors de la plage proposée 300–600 mm/) });
  });

  it('[PRD-G5-01][PRD-G5-02] fast-check : façade dérivée de la composition (genre, débattement, portée, provenance générique) et contenu toujours valide', () => {
    const fam = fc.constantFrom('gen-base-300', 'gen-base-400', 'gen-base-600', 'gen-base-800', 'gen-island-1200', 'gen-wall-600', 'gen-tall-600', 'gen-sink-800');
    fc.assert(fc.property(fam, fc.integer({ min: 250, max: 1300 }), fc.constantFrom(...ALL), (v, w, id) => {
      const m0 = mk('m', v, { xMm: 100, yMm: 0, rotationDeg: 0 });
      const m = { ...m0, widthMm: w, front: { ...m0.front, spanToMm: w } };
      const check = checkComposition(m, id, CTO_COMPOSITION_POLICY);
      if (!check.ok) return;
      const f = frontFromComposition(m, id, LAYOUT_FIXTURE_TIME);
      const rows = COMPOSITION_ROWS[id];
      const door = rows.find((r) => r.kind === 'door');
      expect(f.kind).toBe(door ? 'door' : 'drawers');
      expect(f.clearanceMm).toMatchObject({ kind: 'known', value: door ? Math.ceil(w / door.leaves) : DRAWER_TRAVEL_MM });
      expect(f.clearanceMm.kind === 'known' && f.clearanceMm.provenance.sourceType).toBe('catalog_generic');
      expect([f.spanFromMm, f.spanToMm]).toEqual([0, w]);
      expect(f.composition).toEqual({ id, source: 'user_generic' });
      expect(parseProjectContent(withModules(F01, [{ ...m, front: f }])).ok).toBe(true);
    }), { numRuns: 400 });
    expect(GENERIC_PROPORTIONS_NOTE).toMatch(/Proportions génériques \(non documentées\).*à valider par votre concepteur/);
  });

  it('[PRD-G5-01][PRD-G5-05] validateur strict quand présent ; absent = octets identiques (extension additive D-R11-55)', () => {
    const m = mk('b', 'gen-base-600', { xMm: 0, yMm: 0, rotationDeg: 0 });
    const c0 = withModules(F01, [m]);
    expect(canonicalJson(c0)).not.toMatch(/composition|frontSystem/);
    const bad = (front: unknown, layout: Partial<Record<string, unknown>> = {}) => parseProjectContent({ ...c0, layout: { ...c0.layout, ...layout, modules: [{ ...m, front }] } });
    expect(bad({ ...m.front, composition: { id: 'drawer9', source: 'user_generic' } }).ok).toBe(false);
    expect(bad({ ...m.front, composition: { id: 'drawer3', source: 'catalog' } }).ok).toBe(false);
    expect(bad({ ...m.front, composition: { id: 'drawer3', source: 'user_generic', sku: 'X' } }).ok).toBe(false);
    expect(bad({ ...m.front, kind: 'open', composition: { id: 'drawer3', source: 'user_generic' } }).ok).toBe(false);
    expect(bad(m.front, { frontSystem: { handle: 'magnet', source: 'user_generic' } }).ok).toBe(false);
    expect(bad(m.front, { frontSystem: { handle: 'gorge' } }).ok).toBe(false);
    for (const h of HANDLE_SYSTEMS) expect(bad(m.front, { frontSystem: { handle: h, source: 'user_generic' } }).ok, h).toBe(true);
    const back = parseProjectContent(JSON.parse(canonicalJson(withModules(F01, [compose(m, 'drawer1_pullout2')], { frontSystem: { handle: 'profile', source: 'user_generic' } }))));
    expect(back.ok && back.value.layout.modules[0]!.front.composition).toEqual({ id: 'drawer1_pullout2', source: 'user_generic' });
    expect(back.ok && back.value.layout.frontSystem).toEqual({ handle: 'profile', source: 'user_generic' });
  });

  it('[PRD-G5-04][V9-S05] R-LAY-007 1.2.0 : 1 vs 2 vantaux réévalués ; composition mixte = union vantaux + course de tiroir ; sans composition inchangé', () => {
    const block = (xMm: number, yMm: number) => mk('x', 'gen-filler-50', { xMm, yMm, rotationDeg: 0 }, { widthMm: 40, depthMm: 40 });
    const p = mk('p', 'gen-base-600', { xMm: 200, yMm: 0, rotationDeg: 0 });
    const front = (m: PlacedModule, b: PlacedModule) => sm(of(evalC(withModules(F01, [m, b])), 'R-LAY-007', 'p'));
    // Bloc dans le seul quart de disque gauche (charnière inconnue) et dans la course de tiroir (y 600 → 1100).
    const b = block(200, 1000);
    expect(front(p, b)).toEqual([['UNKNOWN', 40]]); // 1.1.0 : charnière inconnue → jamais FAIL
    expect(front(compose(p, 'door1'), b)).toEqual([['UNKNOWN', 40]]); // 1 porte générique = même balayage
    expect(front(compose(p, 'door2'), b)).toEqual([['PASS', null]]); // 2 × 300 : hors des deux quarts de rayon 300
    expect(front(compose(p, 'drawer3'), b)).toEqual([['FAIL', 40]]); // course de tiroir exacte
    expect(front(compose(p, 'drawer1_door1'), b)).toEqual([['FAIL', 40]]); // union : le tiroir bute, certain
    expect(front(compose(p, 'drawer1_door2'), b)).toEqual([['FAIL', 40]]);
    // Hors course (y > 1100) mais dans les deux quarts du vantail unique : la porte seule décide.
    const far = block(480, 1100 + 5);
    expect(front(compose(p, 'drawer1_door1'), far)).toEqual(front(p, far));
  });

  it('[PRD-G5-04][PRD-G5-05] R-LAY-013 : rien choisi → aucun résultat ; choix → UNKNOWN (info ou avertissement) ; gorge → avertissement hauteurs ; jamais PASS', () => {
    const b = mk('b', 'gen-base-600', { xMm: 0, yMm: 0, rotationDeg: 0 });
    expect(of(evalC(withModules(F01, [b])), 'R-LAY-013')).toEqual([]);
    const r1 = of(evalC(withModules(F01, [compose(b, 'drawer3')])), 'R-LAY-013', 'b');
    expect(sm(r1)).toEqual([['UNKNOWN', null]]);
    expect(r1[0]!.severity).toBe('info');
    expect(r1[0]!.message).toMatch(/composition générique « 3 tiroirs » choisie\. Proportions génériques/);
    // Largeur modifiée après coup : composition conservée, signalée, jamais ajustée.
    const wide = { ...compose(b, 'door1'), widthMm: 800 };
    const wideC = { ...wide, front: { ...wide.front, spanToMm: 800 } };
    const r2 = of(evalC(withModules(F01, [wideC])), 'R-LAY-013', 'b')[0]!;
    expect([r2.status, r2.severity]).toEqual(['UNKNOWN', 'warning']);
    expect(r2.message).toMatch(/hors des compatibilités proposées \(Vantail de 800 mm/);
    const g = of(evalC(withModules(F01, [b], { frontSystem: { handle: 'gorge', source: 'user_generic' } })), 'R-LAY-013');
    expect(g.map((r) => [r.status, r.severity, r.subject.kind])).toEqual([['UNKNOWN', 'warning', 'room']]);
    expect(g[0]!.message).toMatch(/BR-DIM-USAGE.*R12 en attente.*Aucune cote modifiée/);
    fc.assert(fc.property(fc.array(fc.option(fc.constantFrom(...ALL), { nil: null }), { minLength: 1, maxLength: 4 }), fc.option(fc.constantFrom(...HANDLE_SYSTEMS), { nil: null }), (choices, h) => {
      const mods = choices.map((id, i) => {
        const m = mk(`m${i}`, 'gen-base-600', { xMm: i * 600, yMm: 0, rotationDeg: 0 });
        return id ? compose(m, id) : m;
      });
      const rs = of(evalC(withModules(F01, mods, h ? { frontSystem: { handle: h, source: 'user_generic' } } : {})), 'R-LAY-013');
      expect(rs.every((r) => r.status === 'UNKNOWN')).toBe(true);
      expect(rs).toHaveLength(choices.filter((x) => x !== null).length + (h ? 1 : 0));
    }), { numRuns: 60 });
  });

  it('[PRD-G5-04][L7-3D-11] projection : composition et système de prise dans la scène et sceneDigest, jamais dans geometryHash', async () => {
    const b = mk('b', 'gen-base-600', { xMm: 0, yMm: 0, rotationDeg: 0 });
    const c0 = withModules(F01, [b]);
    const c1 = withModules(F01, [compose(b, 'drawer1_door2')], { frontSystem: { handle: 'gorge', source: 'user_generic' } });
    const s0 = buildScene(c0, analyzeRoom(F01));
    const s1 = buildScene(c1, analyzeRoom(F01));
    expect('frontComposition' in s0.modules[0]!).toBe(false);
    expect('frontSystem' in s0).toBe(false);
    expect(s1.modules[0]!.frontComposition).toBe('drawer1_door2');
    expect(s1.frontSystem).toBe('gorge');
    expect(await geometryHash(s1)).toBe(await geometryHash(s0));
    expect(await sceneDigest(s1)).not.toBe(await sceneDigest(s0));
  });

  it('[PRD-G5-02][PRD-G2-03] symbole 2D : traits de tiroirs selon les rangées de la composition, jamais supposés', () => {
    const sceneMod = (m: PlacedModule) => buildScene(withModules(F01, [m]), analyzeRoom(F01)).modules[0]!;
    const drawerSym = (m: PlacedModule) => planSymbols(sceneMod(m)).names.filter((s) => s.startsWith('tiroirs'));
    const plain = mk('b', 'gen-base-600', { xMm: 0, yMm: 0, rotationDeg: 0 });
    const drw = mk('d', 'gen-base-600-drawers', { xMm: 0, yMm: 0, rotationDeg: 0 });
    expect(drawerSym(plain)).toEqual([]);
    expect(drawerSym(compose(plain, 'drawer3'))).toEqual(['tiroirs (composition générique)']);
    expect(drawerSym(compose(plain, 'drawer1_door1'))).toEqual(['tiroirs (composition générique)']);
    expect(drawerSym(compose(drw, 'door1'))).toEqual([]);
    expect(drawerSym(drw).length).toBe(1);
  });
});
