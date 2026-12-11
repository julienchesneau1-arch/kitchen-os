/**
 * P3b2a côté Studio : commandes constructives de façade (annuler / rétablir, refus explicite, persistance) et
 * projection 3D (rangées de la composition, provenance générique, style du système de prise, URL prioritaire).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { CompositionId, ProjectContent } from '@kitchenos/domain';
import { canonicalJson, COMPOSITION_IDS, COMPOSITION_ROWS, HANDLE_SYSTEMS, parseProjectContent } from '@kitchenos/domain';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { CTO_COMPOSITION_POLICY, checkComposition, GENERIC_PROPORTIONS_NOTE } from '@kitchenos/catalog';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene, geometryHash } from '@kitchenos/layout';
import type { StudioSession } from './studio-session';
import { envelope, initSession, studioReducer } from './studio-session';
import { DEFAULT_PART_STYLE, DISPLAY, moduleParts, NOTE_GENERIC, partStyleFor, styleFromSearch, styleFromSystem, styleOverridesFromSearch } from './scene3d/parts';

const AT = '2026-12-11T10:00:00.000Z';
let seq = 0;
const cmd = (s: StudioSession, kind: string, payload: unknown) => studioReducer(s, { type: 'command', label: 'Op', envelope: envelope(s, `fc-${++seq}`, kind, payload, {}) });
const mod = (s: StudioSession, id = 'mod-1') => s.cmd.doc.layout.modules.find((m) => m.id === id)!;
function withModule(variantId: string): StudioSession {
  return cmd(initSession('p1', content('F01', ROOM_FIXTURES.F01_RECT)), 'module.add_on_wall', { variantId, wallIndex: 0, offsetMm: 0, at: AT });
}
const sceneOf = (c: ProjectContent) => buildScene(c, analyzeRoom(c.room));

describe('P3b2a — commandes de façade (Studio)', () => {
  it('[PRD-G5-01][PRD-G5-04] composition choisie par commande : façade dérivée, annuler / rétablir exacts, retour à la variante', () => {
    let s = withModule('gen-base-600');
    const before = s.cmd.doc;
    const f0 = mod(s).front;
    s = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: 'drawer1_pullout2', at: AT });
    expect(s.last?.outcome.committed).toBe(true);
    expect(mod(s).front).toMatchObject({ kind: 'drawers', clearanceMm: { kind: 'known', value: 500 }, composition: { id: 'drawer1_pullout2', source: 'user_generic' } });
    const composed = s.cmd.doc;
    s = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: 'door2', at: AT });
    expect(mod(s).front).toMatchObject({ kind: 'door', clearanceMm: { value: 300 } });
    s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(composed);
    s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(before);
    s = studioReducer(s, { type: 'redo' });
    expect(s.cmd.doc).toBe(composed);
    // « Non renseignée » : façade de la variante (même genre, débattement et portée), sans composition.
    s = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: null, at: AT });
    const { composition, ...rest } = mod(s).front;
    expect(composition).toBeUndefined();
    expect(rest).toEqual(f0);
    const again = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: null, at: AT });
    expect(again.last?.outcome.committed).toBe(false);
    expect(again.last?.outcome.diagnostics.map((d) => d.message).join(' ')).toMatch(/Aucune composition choisie sur ce module/);
  });

  it('[PRD-G5-03] combinaison incompatible ou charge invalide : refus avec motif, contenu inchangé', () => {
    for (const [v, id, msg] of [['gen-wall-600', 'drawer3', /Meuble haut : portes seulement/], ['gen-base-300', 'door2', /Vantail de 150 mm/], ['gen-dishwasher-600', 'door1', /composition non modifiable/]] as const) {
      const s = withModule(v);
      const n = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: id, at: AT });
      expect(n.last?.outcome.committed, v).toBe(false);
      expect(n.last?.outcome.diagnostics.map((d) => d.message).join(' '), v).toMatch(msg);
      expect(n.cmd.doc).toBe(s.cmd.doc);
    }
    const s = withModule('gen-base-600');
    expect(cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: 'drawer9', at: AT }).cmd.doc).toBe(s.cmd.doc);
    expect(cmd(s, 'layout.set_front_system', { handle: 'magnet' }).cmd.doc).toBe(s.cmd.doc);
  });

  it('[PRD-G5-01] largeur modifiée : façade redérivée de la composition (débattement), composition conservée même hors plage (R-LAY-013 la signale)', () => {
    let s = withModule('gen-base-600');
    s = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: 'door2', at: AT });
    s = cmd(s, 'module.set_dims', { id: 'mod-1', dims: { widthMm: 800 } });
    expect(mod(s).front).toMatchObject({ kind: 'door', clearanceMm: { value: 400 }, spanToMm: 800, composition: { id: 'door2' } });
    s = cmd(s, 'module.set_dims', { id: 'mod-1', dims: { widthMm: 1300 } });
    expect(mod(s).front).toMatchObject({ clearanceMm: { value: 650 }, composition: { id: 'door2' } });
    expect(checkComposition(mod(s), 'door2', CTO_COMPOSITION_POLICY).ok).toBe(false);
  });

  it('[PRD-G5-05] système de prise : commande globale, annulable, persistée (JSON canonique relu)', () => {
    let s = withModule('gen-base-600');
    for (const h of HANDLE_SYSTEMS) {
      s = cmd(s, 'layout.set_front_system', { handle: h });
      expect(s.cmd.doc.layout.frontSystem).toEqual({ handle: h, source: 'user_generic' });
    }
    s = cmd(s, 'module.set_front_composition', { id: 'mod-1', compositionId: 'drawer4', at: AT });
    const back = parseProjectContent(JSON.parse(canonicalJson(s.cmd.doc)));
    expect(back.ok && canonicalJson(back.value)).toBe(canonicalJson(s.cmd.doc));
    s = cmd(s, 'layout.set_front_system', { handle: null });
    expect('frontSystem' in s.cmd.doc.layout).toBe(false);
    s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc.layout.frontSystem?.handle).toBe('gorge');
  });
});

describe('P3b2a — pièces 3D d’une composition générique', () => {
  const VARIANTS = ['gen-base-300', 'gen-base-400', 'gen-base-600', 'gen-base-800', 'gen-base-600-drawers', 'gen-wall-600', 'gen-tall-600', 'gen-sink-800'] as const;
  it('[PRD-G5-01][PRD-G5-02][PRD-G4-02] fast-check : rangées et vantaux de la composition, somme des façades = portée, provenance générique, note, geometryHash inchangé', async () => {
    const samples: { c0: ProjectContent; c1: ProjectContent }[] = [];
    fc.assert(fc.property(fc.constantFrom(...VARIANTS), fc.constantFrom(...COMPOSITION_IDS), fc.constantFrom(...HANDLE_SYSTEMS), (v, id: CompositionId, h) => {
      const s0 = withModule(v);
      if (!checkComposition(mod(s0), id, CTO_COMPOSITION_POLICY).ok) return;
      const s1 = cmd(cmd(s0, 'module.set_front_composition', { id: 'mod-1', compositionId: id, at: AT }), 'layout.set_front_system', { handle: h });
      const scene = sceneOf(s1.cmd.doc);
      const m = scene.modules[0]!;
      expect(m.frontComposition).toBe(id);
      const mp = moduleParts(m, partStyleFor(scene.frontSystem));
      expect(mp.composition).toBe('generic');
      expect(mp.notes).toContain(NOTE_GENERIC);
      const fronts = mp.parts.filter((p) => p.kind === 'door' || p.kind === 'drawer' || p.kind === 'pullout');
      const rows = COMPOSITION_ROWS[id];
      expect(fronts).toHaveLength(rows.reduce((n, r) => n + r.leaves, 0));
      expect(fronts.every((p) => p.provenance === 'user_generic')).toBe(true);
      expect(new Set(fronts.map((p) => p.box.z0)).size).toBe(rows.length);
      rows.forEach((r, ri) => {
        const row = fronts.filter((p) => p.id.includes(`-r${ri}-`));
        expect(row.map((p) => p.kind)).toEqual(Array(r.leaves).fill(r.kind));
        expect(row.reduce((sum, p) => sum + (p.box.x1 - p.box.x0), 0) + r.leaves * DISPLAY.jointMm).toBeCloseTo(m.frontSpan.toMm - m.frontSpan.fromMm, 9);
      });
      samples.push({ c0: s0.cmd.doc, c1: s1.cmd.doc });
    }), { numRuns: 150 });
    expect(samples.length).toBeGreaterThan(20);
    for (const { c0, c1 } of samples.slice(0, 20)) expect(await geometryHash(sceneOf(c1))).toBe(await geometryHash(sceneOf(c0)));
    expect(NOTE_GENERIC).toBe(GENERIC_PROPORTIONS_NOTE);
  });

  it('[PRD-G5-05][PRD-G4-04] style : système de prise choisi par défaut, URL de recette prioritaire ; sans choix = convention barre (H-43)', () => {
    expect(styleFromSystem(undefined)).toEqual(DEFAULT_PART_STYLE);
    expect(styleFromSystem('knob').handle).toBe('knob');
    expect(styleFromSystem('profile').handle).toBe('profile');
    expect(styleFromSystem('push')).toEqual({ ...DEFAULT_PART_STYLE, handle: 'none' });
    expect(styleFromSystem('gorge')).toEqual({ ...DEFAULT_PART_STYLE, handle: 'none', gorge: true });
    expect(partStyleFor('gorge', styleOverridesFromSearch('?poignee3d=knob&gorge3d=0'))).toEqual({ ...DEFAULT_PART_STYLE, handle: 'knob', gorge: false });
    expect(partStyleFor('knob', styleOverridesFromSearch('?credence3d=0'))).toEqual({ handle: 'knob', gorge: false, splashback: false });
    expect(partStyleFor('push', styleOverridesFromSearch(''))).toEqual(styleFromSystem('push'));
    expect(styleOverridesFromSearch('?poignee3d=laser&gorge3d=2')).toEqual({});
    // Rétrocompatibilité des recettes P3b1.
    expect(styleFromSearch('?gorge3d=1')).toEqual({ ...DEFAULT_PART_STYLE, gorge: true });
    expect(styleFromSearch('')).toEqual(DEFAULT_PART_STYLE);
  });

  it('[PRD-G4-03] sans composition choisie : catalogue universel, provenance catalogue, rien d’inventé (non-régression P3b1)', () => {
    const s = withModule('gen-base-800');
    const mp = moduleParts(sceneOf(s.cmd.doc).modules[0]!);
    expect(mp.composition).toBe('known');
    expect(mp.notes).not.toContain(NOTE_GENERIC);
    expect(mp.parts.filter((p) => p.kind === 'door').every((p) => p.provenance === 'catalogue')).toBe(true);
  });
});
