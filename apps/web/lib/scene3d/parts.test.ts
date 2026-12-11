import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, IMPLANTATIONS, implantationContent, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import type { ImplantationId, ModuleSpec } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene, geometryHash, roomToLocal } from '@kitchenos/layout';
import type { Scene, SceneModule } from '@kitchenos/layout';
import type { FamilyComposition } from '@kitchenos/catalog';
import { geometry3dKey, sceneGeometry3d } from './geometry';
import type { Box3, ModuleParts, Part, PartStyle } from './parts';
import {
  catalogComposition, DEFAULT_PART_STYLE, detailedGeometry, DISPLAY, HANDLE, HANDLE_STYLES, MAX_PROJECTION_MM, moduleParts,
  NOTE_APPLIANCE, NOTE_COMPOSITION, NOTE_GORGE, partsKey, sceneParts,
} from './parts';

function sceneOf(fx: keyof typeof ROOM_FIXTURES, specs: readonly ModuleSpec[]): Scene {
  const c0 = content(fx.slice(0, 3), ROOM_FIXTURES[fx]);
  const c = withLayout(c0, placeModules(analyzeRoom(c0.room).frames, specs));
  return buildScene(c, analyzeRoom(c.room));
}
const implScene = (id: ImplantationId): Scene => {
  const c = implantationContent(id, (r) => analyzeRoom(r).frames);
  return buildScene(c, analyzeRoom(c.room));
};

const VARIANTS = ['gen-base-300', 'gen-base-600', 'gen-base-600-drawers', 'gen-base-800', 'gen-base-corner-900-end', 'gen-sink-800', 'gen-hob-base-600',
  'gen-dishwasher-600', 'gen-wall-600', 'gen-wall-800', 'gen-tall-600', 'gen-tall-oven-600', 'gen-hood-600', 'gen-filler-50', 'gen-island-1200'] as const;
const arbStyle: fc.Arbitrary<PartStyle> = fc.record({ handle: fc.constantFrom(...HANDLE_STYLES), gorge: fc.boolean(), splashback: fc.boolean() });
const arbLayout = fc.record({
  fx: fc.constantFrom('F01_RECT' as const, 'F02_L' as const, 'F04_TRAPEZOID' as const),
  raw: fc.array(fc.record({ v: fc.constantFrom(...VARIANTS), wall: fc.nat(5), off: fc.integer({ min: 0, max: 3200 }) }), { maxLength: 10 }),
});
function sceneFrom(fx: 'F01_RECT' | 'F02_L' | 'F04_TRAPEZOID', raw: readonly { v: string; wall: number; off: number }[]): Scene {
  const a = analyzeRoom(ROOM_FIXTURES[fx]);
  const specs: ModuleSpec[] = raw
    .map((r, i) => ({ id: `m${i}`, variantId: r.v, wall: r.wall % a.frames.length, offsetMm: r.off }))
    .filter((s) => a.frames[s.wall] && s.offsetMm + 1200 <= a.frames[s.wall]!.lengthMm);
  return sceneOf(fx, specs);
}

const EPS = 1e-9;
const FRONT_KINDS = new Set<Part['kind']>(['door', 'drawer', 'pullout', 'front', 'appliance_front']);
const within = (b: Box3, m: SceneModule) => b.x0 >= -EPS && b.x1 <= m.widthMm + EPS && b.y0 >= -EPS && b.y1 <= m.depthMm + EPS && b.z0 >= -EPS && b.z1 <= m.heightMm + EPS;
const nonEmpty = (b: Box3) => b.x1 > b.x0 && b.y1 > b.y0 && b.z1 > b.z0;
const overlap = (a: Box3, b: Box3) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > EPS;

/** Contrôles d'enveloppe d'un module : contenance, saillies bornées, pose au-dessus sur l'emprise. */
function checkEnvelope(m: SceneModule, mp: ModuleParts): void {
  for (const p of mp.parts) {
    expect(nonEmpty(p.box), p.id).toBe(true);
    const b = p.box;
    if (p.outside === 'none') expect(within(b, m), p.id).toBe(true);
    else if (p.outside === 'projection') {
      expect(p.kind).toBe('handle');
      expect(b.y0).toBeGreaterThanOrEqual(m.depthMm - EPS);
      expect(b.y1 - m.depthMm).toBeLessThanOrEqual(MAX_PROJECTION_MM);
      expect(b.x0 >= -EPS && b.x1 <= m.widthMm + EPS && b.z0 >= -EPS && b.z1 <= m.heightMm + EPS, p.id).toBe(true);
    } else {
      expect(b.z0).toBeGreaterThanOrEqual(m.heightMm - EPS);
      expect(b.x0 >= -EPS && b.x1 <= m.widthMm + EPS && b.y0 >= -EPS && b.y1 <= m.depthMm + EPS, p.id).toBe(true);
    }
  }
}

describe('pièces paramétriques universelles (P3b1)', () => {
  it('[PRD-G4-01][PRD-G4-02] toute pièce reste dans l’enveloppe canonique, sauf poignée (saillie ≤ 35 mm) et pose au-dessus sur l’emprise ; façades sans chevauchement (fast-check, styles aléatoires)', () => {
    fc.assert(fc.property(arbLayout, arbStyle, ({ fx, raw }, style) => {
      const scene = sceneFrom(fx, raw);
      const all = sceneParts(scene, style);
      scene.modules.forEach((m, i) => {
        const mp = all[i]!;
        expect(mp.moduleId).toBe(m.id);
        checkEnvelope(m, mp);
        const fronts = mp.parts.filter((p) => FRONT_KINDS.has(p.kind));
        for (let a = 0; a < fronts.length; a++) for (let b = a + 1; b < fronts.length; b++) expect(overlap(fronts[a]!.box, fronts[b]!.box)).toBe(false);
        // Les pièces dans l'enveloppe ne se chevauchent pas entre elles (caisson, socle, façades, gorge, profil).
        const inside = mp.parts.filter((p) => p.outside === 'none');
        for (let a = 0; a < inside.length; a++) for (let b = a + 1; b < inside.length; b++) expect(overlap(inside[a]!.box, inside[b]!.box), `${inside[a]!.id} × ${inside[b]!.id}`).toBe(false);
      });
    }), { numRuns: 60 });
  });

  it('[PRD-G4-02] somme des façades + joints = portée ouvrante (largeur) et zone de façade (hauteur), par rangée', () => {
    const comp: FamilyComposition = { doorCount: 2, visibleDrawerCount: 1, visiblePulloutCount: 1, internalDrawerCount: null, shelves: null };
    const scene = sceneOf('F01_RECT', [{ id: 'b', variantId: 'gen-base-800', wall: 0, offsetMm: 0 }, { id: 'c', variantId: 'gen-base-corner-900-start', wall: 1, offsetMm: 0 }]);
    for (const m of scene.modules) {
      for (const style of [DEFAULT_PART_STYLE, { ...DEFAULT_PART_STYLE, handle: 'profile' as const }]) {
        const mp = moduleParts(m, style, { composition: comp });
        const fronts = mp.parts.filter((p) => FRONT_KINDS.has(p.kind));
        const j = DISPLAY.jointMm;
        const rows = new Map<string, Box3[]>();
        for (const f of fronts) {
          const k = f.kind;
          rows.set(k, [...(rows.get(k) ?? []), f.box]);
        }
        const span = m.frontSpan.toMm - m.frontSpan.fromMm;
        for (const [, bs] of rows) expect(bs.reduce((s, b) => s + (b.x1 - b.x0), 0) + bs.length * j).toBeCloseTo(span, 9);
        // Hauteur : rangées distinctes (une par z0), somme + joints = zone [socle ; dessus] (profil compris).
        const byZ = new Map<number, Box3>();
        for (const f of fronts) byZ.set(f.box.z0, f.box);
        const prof = mp.parts.filter((p) => p.kind === 'handle' && p.outside === 'none');
        const zone = m.heightMm - DISPLAY.plinthMm;
        const sumH = [...byZ.values()].reduce((s, b) => s + (b.z1 - b.z0), 0) + byZ.size * j + (prof.length ? HANDLE.profileMm * byZ.size : 0);
        expect(sumH).toBeCloseTo(zone, 9);
      }
    }
  });

  it('[PRD-G4-03][R9-CAT01] composition du catalogue : 1 ou 2 vantaux ; 1 tiroir + 2 coulissants en rangées 1:2:2 ; composition inconnue → une façade sans poignée et une note, jamais un nombre supposé', () => {
    const scene = sceneOf('F01_RECT', [
      { id: 'd1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'd2', variantId: 'gen-base-800', wall: 0, offsetMm: 600 },
      { id: 'tz', variantId: 'gen-base-600-drawers', wall: 0, offsetMm: 1400 },
    ]);
    const [d1, d2, tz] = scene.modules;
    const doors = (m: SceneModule) => moduleParts(m).parts.filter((p) => p.kind === 'door');
    expect(doors(d1!)).toHaveLength(1);
    expect(doors(d2!)).toHaveLength(2);
    // Tiroirs génériques : nombre non documenté (null) → inconnu.
    expect(catalogComposition(tz!)?.visibleDrawerCount).toBeNull();
    const u = moduleParts(tz!);
    expect(u.composition).toBe('unknown');
    expect(u.notes).toContain(NOTE_COMPOSITION);
    expect(u.parts.filter((p) => p.kind === 'front')).toHaveLength(1);
    expect(u.parts.filter((p) => p.kind === 'drawer' || p.kind === 'handle')).toHaveLength(0);
    // Profil synthétique R9-CAT01 (fonctions conservées) : 1 tiroir + 2 coulissants, poids d'affichage 1:2:2.
    const k = moduleParts(tz!, DEFAULT_PART_STYLE, { composition: { doorCount: 0, visibleDrawerCount: 1, visiblePulloutCount: 2, internalDrawerCount: 0, shelves: null } });
    expect(k.composition).toBe('known');
    const rows = k.parts.filter((p) => FRONT_KINDS.has(p.kind)).sort((a, b) => b.box.z0 - a.box.z0);
    expect(rows.map((r) => r.kind)).toEqual(['drawer', 'pullout', 'pullout']);
    const hs = rows.map((r) => r.box.z1 - r.box.z0 + DISPLAY.jointMm);
    expect(hs[1]! / hs[0]!).toBeCloseTo(2, 9);
    expect(hs[2]! / hs[0]!).toBeCloseTo(2, 9);
    expect(k.parts.filter((p) => p.kind === 'handle' && p.grain === 'x')).toHaveLength(3);
    // Composition partiellement inconnue (coulissants null) → inconnue en entier.
    expect(moduleParts(tz!, DEFAULT_PART_STYLE, { composition: { doorCount: 0, visibleDrawerCount: 3, visiblePulloutCount: null, internalDrawerCount: null, shelves: null } }).composition).toBe('unknown');
  });

  it('[PRD-G4-04][T10] le style (poignée, gorge, crédence) ne change ni la scène, ni geometryHash, ni la géométrie métier, ni le socle, le plan et les équipements ; caisson : même encombrement', async () => {
    const scene = implScene('U');
    const frozen = JSON.stringify(scene);
    const hash = await geometryHash(scene);
    const g = geometry3dKey(sceneGeometry3d(scene));
    const structural = (ps: readonly ModuleParts[]) => JSON.stringify(ps.map((mp) => mp.parts.filter((p) => p.kind === 'plinth' || p.kind === 'worktop' || p.kind === 'basin' || p.kind === 'hob' || p.kind === 'hood')));
    const carcassBox = (ps: readonly ModuleParts[]) => JSON.stringify(ps.map((mp) => {
      const c = mp.parts.filter((p) => p.kind === 'carcass').map((p) => p.box);
      return [Math.min(...c.map((b) => b.x0)), Math.max(...c.map((b) => b.x1)), Math.min(...c.map((b) => b.z0)), Math.max(...c.map((b) => b.z1))];
    }));
    const ref = sceneParts(scene, DEFAULT_PART_STYLE);
    fc.assert(fc.property(arbStyle, (style) => {
      const d = detailedGeometry(scene, style);
      expect(structural(d.parts)).toBe(structural(ref));
      expect(carcassBox(d.parts)).toBe(carcassBox(ref));
      expect(JSON.stringify(scene)).toBe(frozen);
      expect(geometry3dKey(sceneGeometry3d(scene))).toBe(g);
    }), { numRuns: 30 });
    expect(await geometryHash(scene)).toBe(hash);
  });

  it('[PRD-G4-05][PRD-G3-04] poignées : centrées sur chaque vantail (aucun côté de charnière suggéré), saillie ≤ 35 mm ; profil dans l’enveloppe ; gorge → aucune poignée et une note', () => {
    const scene = sceneOf('F01_RECT', [{ id: 'b', variantId: 'gen-base-800', wall: 0, offsetMm: 0 }, { id: 'h', variantId: 'gen-wall-600', wall: 0, offsetMm: 0 }, { id: 't', variantId: 'gen-tall-600', wall: 0, offsetMm: 1000 }]);
    const [b, h, t] = scene.modules;
    for (const m of [b!, h!, t!]) {
      for (const handle of ['bar', 'knob'] as const) {
        const mp = moduleParts(m, { ...DEFAULT_PART_STYLE, handle });
        const leaves = mp.parts.filter((p) => p.kind === 'door');
        const grips = mp.parts.filter((p) => p.kind === 'handle' && (handle === 'knob' || p.grain === 'x'));
        expect(grips).toHaveLength(leaves.length);
        grips.forEach((g, i) => {
          const l = leaves[i]!.box;
          expect((g.box.x0 + g.box.x1) / 2).toBeCloseTo((l.x0 + l.x1) / 2, 9);
          expect(g.box.y1 - m.depthMm).toBeLessThanOrEqual(MAX_PROJECTION_MM);
          expect(g.box.z0 >= l.z0 && g.box.z1 <= l.z1).toBe(true);
        });
      }
      expect(moduleParts(m, { ...DEFAULT_PART_STYLE, handle: 'none' }).parts.filter((p) => p.kind === 'handle')).toHaveLength(0);
      const prof = moduleParts(m, { ...DEFAULT_PART_STYLE, handle: 'profile' });
      expect(prof.parts.filter((p) => p.kind === 'handle').every((p) => p.outside === 'none')).toBe(true);
      // Profil sur le bord saisi : bas d'un meuble haut, haut d'un meuble bas ou d'une colonne.
      for (const g of prof.parts.filter((p) => p.kind === 'handle')) {
        const leaf = prof.parts.find((p) => p.kind === 'door' && p.box.x0 === g.box.x0)!.box;
        expect(m.family === 'wall' ? g.box.z1 <= leaf.z0 + EPS : g.box.z0 >= leaf.z1 - EPS, g.id).toBe(true);
      }
    }
    // Meuble haut : prise près du bas ; bas : près du haut ; colonne : hauteur de prise conventionnelle depuis le sol.
    const zc = (m: SceneModule) => { const g = moduleParts(m).parts.find((p) => p.kind === 'handle' && p.grain === 'x')!; return m.zMin + (g.box.z0 + g.box.z1) / 2; };
    expect(zc(h!)).toBeCloseTo(h!.zMin + DISPLAY.jointMm / 2 + HANDLE.edgeMm, 9);
    expect(zc(b!)).toBeCloseTo(b!.zMax - DISPLAY.jointMm / 2 - HANDLE.edgeMm, 9);
    expect(zc(t!)).toBeCloseTo(HANDLE.tallGripZMm, 9);
    const gz = moduleParts(b!, { ...DEFAULT_PART_STYLE, gorge: true });
    expect(gz.parts.filter((p) => p.kind === 'handle')).toHaveLength(0);
    expect(gz.parts.filter((p) => p.kind === 'gorge')).toHaveLength(1);
    expect(gz.notes).toContain(NOTE_GORGE);
    checkEnvelope(b!, gz);
    // La gorge ne concerne que les meubles sous plan : meuble haut inchangé.
    expect(JSON.stringify(moduleParts(h!, { ...DEFAULT_PART_STYLE, gorge: true }))).toBe(JSON.stringify(moduleParts(h!)));
  });

  it('[PRD-G4-06] équipements depuis les étiquettes et les symboles 2D : cuve inox, plaque en verre, hotte inox, lave-vaisselle intégré ; colonne four : composition non renseignée', () => {
    const scene = sceneOf('F01_RECT', [
      { id: 's', variantId: 'gen-sink-800', wall: 0, offsetMm: 0 },
      { id: 'p', variantId: 'gen-hob-base-600', wall: 0, offsetMm: 800 },
      { id: 'lv', variantId: 'gen-dishwasher-600', wall: 0, offsetMm: 1400 },
      { id: 'ht', variantId: 'gen-hood-600', wall: 0, offsetMm: 800 },
      { id: 'f', variantId: 'gen-tall-oven-600', wall: 0, offsetMm: 2000 },
    ]);
    const by = new Map(sceneParts(scene).map((mp) => [mp.moduleId, mp]));
    const kinds = (id: string) => by.get(id)!.parts.map((p) => `${p.kind}:${p.slot}`);
    expect(kinds('s')).toContain('basin:inox');
    expect(kinds('p')).toContain('hob:glass');
    expect(by.get('p')!.circles).toHaveLength(4);
    expect(kinds('ht')).toEqual(['hood:inox']);
    expect(kinds('lv')).toContain('appliance_front:fronts');
    expect(kinds('lv')).toContain('handle:handles');
    expect(by.get('lv')!.composition).toBe('known');
    expect(by.get('f')!.notes).toContain(NOTE_APPLIANCE);
    expect(kinds('f').filter((k) => k.startsWith('handle'))).toHaveLength(0);
    // Plaque : crédence jusqu'au dessous de la hotte adossée au même mur.
    const sp = by.get('p')!.parts.filter((x) => x.kind === 'splashback');
    expect(sp).toHaveLength(1);
    expect(sp[0]!.box.z0).toBe(scene.modules[1]!.heightMm + DISPLAY.worktopMm);
    expect(sp[0]!.box.z1).toBe(scene.modules[3]!.zMin);
  });

  it('[PRD-G4-07] crédence seulement sous un meuble haut adossé au même mur, sur leur recouvrement ; désactivée par le style', () => {
    const scene = sceneOf('F01_RECT', [
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 600 },
      { id: 'w1', variantId: 'gen-wall-800', wall: 0, offsetMm: 300 },
      { id: 'b3', variantId: 'gen-base-600', wall: 1, offsetMm: 0 },
    ]);
    const by = new Map(sceneParts(scene).map((mp) => [mp.moduleId, mp.parts.filter((p) => p.kind === 'splashback')]));
    expect(by.get('b1')!.map((p) => [p.box.x0, p.box.x1])).toEqual([[300, 600]]);
    expect(by.get('b2')!.map((p) => [p.box.x0, p.box.x1])).toEqual([[0, 500]]);
    expect(by.get('b3')).toHaveLength(0);
    expect(sceneParts(scene, { ...DEFAULT_PART_STYLE, splashback: false }).flatMap((mp) => mp.parts).filter((p) => p.kind === 'splashback')).toHaveLength(0);
  });

  it('[PRD-G4-08] sens du fil : façades selon la hauteur, plan, socle et crédence selon la longueur', () => {
    const all = sceneParts(implScene('L')).flatMap((mp) => mp.parts);
    for (const p of all) {
      if (FRONT_KINDS.has(p.kind) || p.kind === 'filler_front' || p.kind === 'carcass') expect(p.grain, p.id).toBe('z');
      if (p.kind === 'worktop' || p.kind === 'plinth' || p.kind === 'splashback') expect(p.grain, p.id).toBe('x');
    }
  });

  it('[PRD-G4-09][L7-3D-01] géométrie de rendu : murs, sol, ouvertures et obstacles identiques ; projection des pièces hors poignées = enveloppe du module, pour les 6 implantations', () => {
    for (const id of Object.keys(IMPLANTATIONS) as ImplantationId[]) {
      const scene = implScene(id);
      const base = sceneGeometry3d(scene);
      const { geometry } = detailedGeometry(scene);
      expect(JSON.stringify(geometry.prisms.filter((p) => p.ownerKind !== 'module'))).toBe(JSON.stringify(base.prisms.filter((p) => p.ownerKind !== 'module')));
      expect(JSON.stringify(geometry.facets)).toBe(JSON.stringify(base.facets.filter((f) => f.ownerKind !== 'module')));
      for (const m of scene.modules) {
        const ps = geometry.prisms.filter((p) => p.ownerId === m.id && p.slot !== 'handles');
        const loc = ps.flatMap((p) => p.polygon.map((q) => roomToLocal(m, q)));
        const tol = 2e-3; // arrondi des emprises de la scène au µm
        expect(Math.min(...loc.map((q) => q.x))).toBeCloseTo(0, 2);
        expect(Math.max(...loc.map((q) => q.x)) - m.widthMm).toBeLessThan(tol);
        expect(Math.min(...loc.map((q) => q.y))).toBeGreaterThan(-tol);
        expect(Math.max(...loc.map((q) => q.y)) - m.depthMm).toBeLessThan(tol);
        expect(Math.min(...ps.map((p) => p.z0))).toBe(m.zMin);
        expect(Math.max(...ps.filter((p) => !/#(worktop|basin|hob|splashback)/.test(p.id)).map((p) => p.z1))).toBe(m.zMax);
      }
    }
  });

  it('[PRD-G4-10] déterministe : même scène et même style → mêmes pièces, octet pour octet', () => {
    const scene = implScene('ILOT');
    expect(partsKey(sceneParts(scene))).toBe(partsKey(sceneParts(implScene('ILOT'))));
    expect(sceneParts(implScene('STRESS100')).length).toBe(implScene('STRESS100').modules.length);
  });
});
