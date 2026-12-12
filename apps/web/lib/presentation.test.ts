/**
 * P3b2b côté Studio : commandes `presentation.*` (esthétique pure, D-R11-54). Elles ne modifient que
 * `content.presentation` : scène, geometryHash, pièces, nomenclature, plan W0 et évaluation des règles inchangés.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { ProjectContent } from '@kitchenos/domain';
import { canonicalJson, MAX_SCHEMES, parseProjectContent, PRESENTATION_GROUPS, PRESENTATION_SURFACES } from '@kitchenos/domain';
import { content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { aspectsFor, PRESETS } from '@kitchenos/materials';
import { analyzeRoom, DEFAULT_PARAMS, evaluateLayout } from '@kitchenos/rules';
import { buildScene, geometryHash } from '@kitchenos/layout';
import { bomCsv, planSvg } from '@kitchenos/passport';
import type { StudioSession } from './studio-session';
import { envelope, initSession, studioReducer } from './studio-session';
import { detailedGeometry, partStyleFor } from './scene3d/parts';

const AT = '2026-12-11T10:00:00.000Z';
let seq = 0;
const cmd = (s: StudioSession, kind: string, payload: unknown) => studioReducer(s, { type: 'command', label: 'Op', envelope: envelope(s, `pr-${++seq}`, kind, payload, {}) });
const committed = (s: StudioSession) => s.last?.outcome.committed === true;

function kitchen(): StudioSession {
  let s = initSession('p1', content('F01', ROOM_FIXTURES.F01_RECT));
  for (const [variantId, offsetMm] of [['gen-base-600', 0], ['gen-base-600', 600], ['gen-wall-600', 0], ['gen-tall-600', 1800]] as const) {
    s = cmd(s, 'module.add_on_wall', { variantId, wallIndex: 0, offsetMm, at: AT });
  }
  return s;
}

/** Tout ce qui est technique : doit rester identique quelle que soit la présentation. */
function technical(c: ProjectContent) {
  const a = analyzeRoom(c.room);
  const scene = buildScene(c, a);
  const g = detailedGeometry(scene, partStyleFor(scene.frontSystem));
  return {
    scene: canonicalJson(scene),
    geometryHash: geometryHash(scene),
    parts: g.parts.flatMap((m) => m.parts.map((p) => `${p.id}|${p.slot}|${p.grain}|${JSON.stringify(p.box)}`)).join(','),
    bom: bomCsv(c, 'rev', a.frames),
    plan: planSvg(scene, 'rev', 'digest', 'P'),
    rules: canonicalJson(evaluateLayout({ room: c.room, layout: c.layout }, a, DEFAULT_PARAMS, GENERIC_CATALOG)),
  };
}
const withoutPresentation = (c: ProjectContent) => {
  const { presentation: _x, ...r } = c;
  return canonicalJson(r);
};

describe('P3b2b — commandes de présentation (Studio)', () => {
  it('[PRD-G5-11][V7-09][V9-S09][V5-U08] 100 commandes de matières aléatoires : seul content.presentation change', () => {
    const s0 = kitchen();
    const ref = technical(s0.cmd.doc);
    const refRest = withoutPresentation(s0.cmd.doc);
    const scopes = ['all', ...PRESENTATION_GROUPS.map((g) => `group:${g}`), 'module:mod-1', 'module:mod-3'];
    const setOp = fc.constantFrom(...PRESENTATION_SURFACES).chain((surface) =>
      fc.record({
        kind: fc.constant('presentation.set'),
        payload: fc.record({
          surface: fc.constant(surface),
          scope: fc.constantFrom(...scopes),
          choice: fc.oneof(fc.constant(null), fc.constantFrom(...aspectsFor(surface)).chain((a) =>
            fc.record({ appearance: fc.constant(a.id), finish: fc.constantFrom(...a.finishes) }))),
        }),
      }));
    const op = fc.oneof(
      setOp,
      fc.record({ kind: fc.constant('presentation.apply_preset'), payload: fc.record({ presetId: fc.constantFrom(...PRESETS.map((p) => p.id), 'inconnu') }) }),
      fc.record({ kind: fc.constant('presentation.set_light'), payload: fc.record({ light: fc.constantFrom('day', 'golden', 'evening', 'nuit') }) }),
      fc.record({ kind: fc.constant('presentation.scheme_add'), payload: fc.constant({}) }),
      fc.record({ kind: fc.constant('presentation.scheme_select'), payload: fc.record({ index: fc.integer({ min: -1, max: 3 }) }) }),
      fc.record({ kind: fc.constant('presentation.scheme_rename'), payload: fc.record({ index: fc.integer({ min: 0, max: 2 }), name: fc.string({ maxLength: 45 }) }) }),
      fc.record({ kind: fc.constant('presentation.scheme_remove'), payload: fc.record({ index: fc.integer({ min: 0, max: 2 }) }) }),
    );
    fc.assert(fc.property(fc.array(op, { minLength: 100, maxLength: 100 }), (ops) => {
      let s = s0;
      for (const o of ops) {
        s = cmd(s, o.kind, o.payload);
        expect(withoutPresentation(s.cmd.doc)).toBe(refRest);
      }
      expect(technical(s.cmd.doc)).toEqual(ref);
      const back = parseProjectContent(JSON.parse(canonicalJson(s.cmd.doc)));
      expect(back.ok).toBe(true);
      expect(back.ok && canonicalJson(back.value)).toBe(canonicalJson(s.cmd.doc));
      expect(s.cmd.doc.presentation?.schemes.length ?? 1).toBeLessThanOrEqual(MAX_SCHEMES);
    }), { numRuns: 12 });
  });

  it('[PRD-G5-07][PRD-G5-11] global, groupe, meuble ; annuler / rétablir ; variantes ; ambiance persistée', () => {
    let s = kitchen();
    const c0 = s.cmd.doc;
    s = cmd(s, 'presentation.apply_preset', { presetId: 'bicolore' });
    expect(committed(s)).toBe(true);
    s = cmd(s, 'presentation.set', { surface: 'fronts', scope: 'module:mod-2', choice: { appearance: 'noyer', finish: 'satin', grain: 'horizontal' } });
    s = cmd(s, 'presentation.set_light', { light: 'evening' });
    const p = s.cmd.doc.presentation!;
    expect(p.light).toBe('evening');
    expect(p.schemes[0]!.assign.find((x) => x.scope === 'module:mod-2')).toEqual({ surface: 'fronts', scope: 'module:mod-2', choice: { appearance: 'noyer', finish: 'satin', grain: 'horizontal' } });
    s = cmd(s, 'presentation.scheme_add', {});
    expect(s.cmd.doc.presentation).toMatchObject({ active: 1, schemes: [{ name: 'Variante 1' }, { name: 'Variante 2' }] });
    s = cmd(s, 'presentation.set', { surface: 'fronts', scope: 'all', choice: { appearance: 'uni-encre' } });
    expect(s.cmd.doc.presentation!.schemes[0]!.assign).toEqual(p.schemes[0]!.assign);
    s = cmd(s, 'presentation.scheme_select', { index: 0 });
    expect(s.cmd.doc.presentation!.active).toBe(0);
    for (let i = 0; i < 6; i++) s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(c0);
  });

  it('[PRD-G5-07][PRD-PAR-E] refus explicites (dont une 4e variante), jamais d’ajustement silencieux', () => {
    let s = kitchen();
    const refused = (kind: string, payload: unknown) => {
      const n = cmd(s, kind, payload);
      expect(n.last?.outcome.committed, `${kind} ${JSON.stringify(payload)}`).toBe(false);
      expect(n.cmd.doc).toBe(s.cmd.doc);
    };
    refused('presentation.set', { surface: 'fronts', scope: 'all', choice: { appearance: 'inconnu' } });
    refused('presentation.set', { surface: 'worktop', scope: 'all', choice: { appearance: 'parquet-chene' } });
    refused('presentation.set', { surface: 'walls', scope: 'all', choice: { appearance: 'enduit-clair', finish: 'gloss' } });
    refused('presentation.set', { surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie', grain: 'vertical' } });
    refused('presentation.set', { surface: 'floor', scope: 'group:base', choice: { appearance: 'parquet-chene' } });
    refused('presentation.set', { surface: 'fronts', scope: 'module:absent', choice: { appearance: 'uni-craie' } });
    refused('presentation.set', { surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie', thicknessMm: 19 } });
    refused('presentation.apply_preset', { presetId: 'marque' });
    refused('presentation.scheme_remove', { index: 0 });
    s = cmd(cmd(s, 'presentation.scheme_add', {}), 'presentation.scheme_add', {});
    refused('presentation.scheme_add', {});
  });

  it('[PRD-G5-11] suppression d’un meuble : ses choix « ce meuble » sont purgés, annuler les restaure', () => {
    let s = kitchen();
    s = cmd(s, 'presentation.set', { surface: 'fronts', scope: 'module:mod-1', choice: { appearance: 'noyer' } });
    const before = s.cmd.doc;
    s = cmd(s, 'module.remove', { id: 'mod-1' });
    expect(committed(s)).toBe(true);
    expect(canonicalJson(s.cmd.doc.presentation)).not.toMatch(/mod-1/);
    expect(parseProjectContent(JSON.parse(canonicalJson(s.cmd.doc))).ok).toBe(true);
    s = studioReducer(s, { type: 'undo' });
    expect(s.cmd.doc).toBe(before);
  });
});
