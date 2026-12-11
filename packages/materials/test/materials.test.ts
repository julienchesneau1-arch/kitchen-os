/**
 * P3b2b — bibliothèque d'aspects génériques, préréglages, résolution (D-R11-54, D-R11-58, H-47) et validateur strict
 * de `content.presentation` (extension additive D-R11-55).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { PlacedModule, Presentation, PresentationAssignment, PresentationGroup, PresentationScheme, PresentationSurface, ProjectContent } from '@kitchenos/domain';
import { APPEARANCE_ID_RE, canonicalJson, GRAIN_DIRECTIONS, parseProjectContent, PRESENTATION_GROUPS, PRESENTATION_SURFACES, ROOM_SURFACES, SURFACE_FINISHES } from '@kitchenos/domain';
import { content, LAYOUT_FIXTURE_TIME, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { GENERIC_CATALOG, moduleFromVariant, variantById } from '@kitchenos/catalog';
import {
  appearanceKey, ASPECTS, aspectById, aspectsFor, describeAppearance, FINISH_ROUGHNESS, groupOf, indexScheme, multiplyHex, PRESETS,
  resolveAppearance, roughnessFactor, TEXTURE_SETS,
} from '../src/index';

const scheme = (assign: readonly PresentationAssignment[]): PresentationScheme => ({ name: 'Variante 1', assign });
const pres = (assign: readonly PresentationAssignment[]): Presentation => ({ version: 1, light: 'day', active: 0, schemes: [scheme(assign)] });
const mk = (id: string, variantId: string): PlacedModule =>
  moduleFromVariant({ catalog: GENERIC_CATALOG, variant: variantById(GENERIC_CATALOG, variantId)!, id, at: LAYOUT_FIXTURE_TIME, placement: { xMm: 0, yMm: 0, rotationDeg: 0 } });
const project = (presentation?: unknown, modules: readonly PlacedModule[] = [mk('mb1', 'gen-base-600'), mk('mw1', 'gen-wall-600')]): Record<string, unknown> => {
  const c = content('MAT', ROOM_FIXTURES.F01_RECT);
  const base: ProjectContent = { ...c, layout: { ...c.layout, modules } };
  return presentation === undefined ? (base as unknown as Record<string, unknown>) : { ...base, presentation };
};

describe('bibliothèque d’aspects (P3b2b)', () => {
  it('[PRD-G5-06] au plus 20 aspects génériques, sans marque ni produit, textures enregistrées à l’échelle physique', () => {
    expect(ASPECTS.length).toBeLessThanOrEqual(20);
    expect(new Set(ASPECTS.map((a) => a.id)).size).toBe(ASPECTS.length);
    const KEYS = new Set(['id', 'label', 'family', 'surfaces', 'finishes', 'defaultFinish', 'grain', 'color', 'tint', 'metalness', 'texture', 'note']);
    for (const a of ASPECTS) {
      expect(a.id).toMatch(APPEARANCE_ID_RE);
      // Libellé d'apparence en minuscules françaises : aucune majuscule de nom propre, aucun chiffre, aucun ® ™.
      expect(a.label, a.id).toMatch(/^Aspect [a-zàâçéèêëîïôûùüÿœ ]+$/);
      expect(Object.keys(a).every((k) => KEYS.has(k)), `${a.id} : aucun champ d'épaisseur, de produit ou d'usage`).toBe(true);
      expect(a.surfaces.length).toBeGreaterThan(0);
      expect(a.surfaces.every((s) => (PRESENTATION_SURFACES as readonly string[]).includes(s))).toBe(true);
      expect(a.finishes.every((f) => (SURFACE_FINISHES as readonly string[]).includes(f))).toBe(true);
      expect(a.finishes).toContain(a.defaultFinish);
      expect(a.color).toMatch(/^#[0-9A-F]{6}$/);
      if (a.texture) {
        const set = TEXTURE_SETS[a.texture.set];
        expect(set, a.id).toBeDefined();
        expect(a.texture.tileMm).toBeGreaterThan(0);
        for (const m of a.texture.maps) expect(set![m]?.[1024]?.url, `${a.id}.${m}`).toMatch(/^\/materials\/[a-z0-9_]+\/[a-z_]+_1024\.jpg$/);
        if (a.texture.maps.includes('diff')) expect(a.color).toBe(multiplyHex(set!.meanColor, a.tint));
      }
    }
    for (const s of PRESENTATION_SURFACES) expect(aspectsFor(s).length, s).toBeGreaterThanOrEqual(2);
    expect(aspectsFor('fronts').some((a) => a.grain)).toBe(true);
  });

  it('[PRD-G5-09] façades, plans, crédences, sols et murs personnalisables ; la crédence peinte n’ajoute aucune pièce', () => {
    for (const s of ['fronts', 'worktop', 'splashback', 'floor', 'walls'] as const) expect(aspectsFor(s).map((a) => a.id).length).toBeGreaterThanOrEqual(3);
    expect(aspectById('peinture-craie')!.note?.splashback).toMatch(/pas de crédence rapportée/);
  });

  it('[PRD-G5-08] finitions mate, satinée, brillante → rugosités ordonnées ; carte normalisée par sa moyenne', () => {
    expect(FINISH_ROUGHNESS.matt).toBeGreaterThan(FINISH_ROUGHNESS.satin);
    expect(FINISH_ROUGHNESS.satin).toBeGreaterThan(FINISH_ROUGHNESS.gloss);
    const u = aspectById('uni-encre')!;
    expect(SURFACE_FINISHES.map((f) => roughnessFactor(u, f, true))).toEqual([0.85, 0.5, 0.15]);
    const oak = aspectById('chene-clair')!;
    const mean = TEXTURE_SETS[oak.texture!.set]!.roughMean!;
    expect(roughnessFactor(oak, 'satin', true) * mean).toBeCloseTo(0.5, 2);
    expect(roughnessFactor(oak, 'satin', false)).toBe(0.5);
    // Clé de lot et de cache : la finition et le veinage (si l'aspect en a) la changent.
    expect(appearanceKey(oak, 'matt', 'vertical')).not.toBe(appearanceKey(oak, 'satin', 'vertical'));
    expect(appearanceKey(oak, 'matt', 'vertical')).not.toBe(appearanceKey(oak, 'matt', 'horizontal'));
    expect(appearanceKey(u, 'matt', 'vertical')).toBe(appearanceKey(u, 'matt', 'horizontal'));
  });
});

describe('résolution meuble → groupe → tout → neutre', () => {
  const A = (surface: PresentationSurface, scope: string, appearance: string, extra: Partial<PresentationAssignment['choice']> = {}) =>
    ({ surface, scope, choice: { appearance, ...extra } }) as PresentationAssignment;

  it('[PRD-G5-07] global, groupe et individuel ; fileur hors groupe ; bicolore et îlot contrasté', () => {
    const ix = indexScheme(scheme([A('fronts', 'all', 'uni-craie'), A('fronts', 'group:base', 'uni-sauge'), A('fronts', 'module:b2', 'noyer', { grain: 'horizontal' })]));
    expect(resolveAppearance(ix, 'fronts', 'w1', 'wall')).toMatchObject({ aspect: { id: 'uni-craie' }, from: 'all' });
    expect(resolveAppearance(ix, 'fronts', 'b1', 'base')).toMatchObject({ aspect: { id: 'uni-sauge' }, from: 'group' });
    expect(resolveAppearance(ix, 'fronts', 'b2', 'base')).toMatchObject({ aspect: { id: 'noyer' }, from: 'module', grain: 'horizontal' });
    expect(resolveAppearance(ix, 'fronts', 'f1', groupOf('filler'))).toMatchObject({ from: 'all' });
    expect(groupOf('filler')).toBeNull();
    expect(resolveAppearance(indexScheme(scheme([])), 'fronts', 'b1', 'base')).toBeNull();
    const bic = indexScheme(scheme(PRESETS.find((p) => p.id === 'bicolore')!.assign));
    expect(resolveAppearance(bic, 'fronts', 'b', 'base')!.aspect.id).not.toBe(resolveAppearance(bic, 'fronts', 'w', 'wall')!.aspect.id);
    const ilot = indexScheme(scheme(PRESETS.find((p) => p.id === 'ilot-contraste')!.assign));
    expect(resolveAppearance(ilot, 'fronts', 'i', 'island')!.aspect.id).not.toBe(resolveAppearance(ilot, 'fronts', 'b', 'base')!.aspect.id);
  });

  it('[PRD-G5-07] caisson et socle héritent de la façade si l’aspect le permet ; sinon neutre', () => {
    const ix = indexScheme(scheme([A('fronts', 'all', 'chene-clair', { finish: 'satin' }), A('plinth', 'group:base', 'noir-mat')]));
    expect(resolveAppearance(ix, 'carcass', 'b1', 'base')).toMatchObject({ aspect: { id: 'chene-clair' }, finish: 'satin', from: 'inherited' });
    expect(resolveAppearance(ix, 'plinth', 'b1', 'base')).toMatchObject({ aspect: { id: 'noir-mat' }, from: 'group' });
    expect(resolveAppearance(ix, 'handles', 'b1', 'base')).toBeNull();
    expect(describeAppearance(resolveAppearance(ix, 'fronts', 'b1', 'base')!, 'fronts')).toBe('Aspect chêne clair, satiné, veinage vertical');
    const wt = indexScheme(scheme([A('worktop', 'all', 'chene-naturel')]));
    expect(describeAppearance(resolveAppearance(wt, 'worktop', 'b1', 'base')!, 'worktop')).toBe('Aspect chêne naturel, mat, veinage dans la longueur');
  });

  it('[PRD-G5-07] choix illisible : rendu neutre et note, jamais corrigé en silence', () => {
    const ix = indexScheme(scheme([A('fronts', 'all', 'inconnu'), A('worktop', 'all', 'parquet-chene'), A('walls', 'all', 'enduit-clair', { finish: 'gloss' })]));
    expect(resolveAppearance(ix, 'fronts', 'b1', 'base')).toBeNull();
    expect(resolveAppearance(ix, 'worktop', 'b1', 'base')).toBeNull();
    expect(resolveAppearance(ix, 'walls', null, null)).toBeNull();
    expect(ix.notes.map((n) => n.reason)).toEqual(['unknown_appearance', 'surface_not_allowed', 'finish_not_allowed']);
  });

  it('[PRD-G5-07] fast-check : la résolution indexée égale la définition (priorité module > groupe > tout)', () => {
    const okAspect = (s: PresentationSurface) => fc.constantFrom(...aspectsFor(s).map((a) => a.id));
    const scopes = fc.constantFrom('all', ...PRESENTATION_GROUPS.map((g) => `group:${g}`), 'module:m1', 'module:m2');
    const asg = fc.constantFrom(...PRESENTATION_SURFACES).chain((surface) =>
      fc.record({ surface: fc.constant(surface), scope: (ROOM_SURFACES as readonly string[]).includes(surface) ? fc.constant('all') : scopes, appearance: okAspect(surface) }));
    fc.assert(fc.property(fc.array(asg, { maxLength: 30 }), fc.constantFrom('m1', 'm2', 'm3'), fc.constantFrom<PresentationGroup | null>(...PRESENTATION_GROUPS, null), (raw, mod, grp) => {
      const seen = new Set<string>();
      const list = raw.filter((x) => !seen.has(`${x.surface}|${x.scope}`) && seen.add(`${x.surface}|${x.scope}`))
        .map((x) => A(x.surface, x.scope, x.appearance));
      const ix = indexScheme(scheme(list));
      for (const s of PRESENTATION_SURFACES) {
        const room = (ROOM_SURFACES as readonly string[]).includes(s);
        const find = (sc: string) => list.find((x) => x.surface === s && x.scope === sc);
        const ref = room ? find('all') : (find(`module:${mod}`) ?? (grp ? find(`group:${grp}`) : undefined) ?? find('all'));
        const got = resolveAppearance(ix, s, room ? null : mod, room ? null : grp);
        if (ref) expect(got?.aspect.id).toBe(ref.choice.appearance);
        else if (s !== 'carcass' && s !== 'plinth') expect(got).toBeNull();
      }
    }), { numRuns: 300 });
  });
});

describe('validateur `presentation` (extension additive D-R11-55)', () => {
  it('[PRD-G5-11] absent : octets identiques ; présent : accepté puis relu à l’identique', () => {
    expect(canonicalJson(project())).not.toMatch(/presentation/);
    for (const p of PRESETS) {
      const pr = pres(p.assign);
      const r = parseProjectContent(JSON.parse(canonicalJson(project(pr))));
      expect(r.ok, p.id).toBe(true);
      expect(r.ok && r.value.presentation).toEqual(pr);
      expect(indexScheme(scheme(p.assign)).notes, p.id).toEqual([]);
    }
    const multi: Presentation = { version: 1, light: 'evening', active: 2, schemes: [scheme([]), scheme([]), { name: 'Îlot noyer', assign: [{ surface: 'fronts', scope: 'module:mb1', choice: { appearance: 'noyer', finish: 'satin', grain: 'horizontal' } }] }] };
    expect(parseProjectContent(project(multi)).ok).toBe(true);
  });

  it('[PRD-G5-11] présent : strict (forme, énumérations, portées, doublons, meuble existant)', () => {
    const ok = (x: unknown) => parseProjectContent(project(x)).ok;
    const good = pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie' } }]);
    expect(ok(good)).toBe(true);
    const bad: unknown[] = [
      null, 'jour', { ...good, version: 2 }, { ...good, light: 'nuit' }, { ...good, extra: 1 }, { ...good, schemes: [] },
      { ...good, schemes: [scheme([]), scheme([]), scheme([]), scheme([])] }, { ...good, active: 1 }, { ...good, active: -1 }, { ...good, active: 0.5 },
      { ...good, schemes: [{ name: '', assign: [] }] }, { ...good, schemes: [{ name: 'x'.repeat(41), assign: [] }] },
      { ...good, schemes: [{ name: 'V', assign: [], sku: 'X' }] },
      pres([{ surface: 'ceiling', scope: 'all', choice: { appearance: 'uni-craie' } } as never]),
      pres([{ surface: 'fronts', scope: 'group:filler', choice: { appearance: 'uni-craie' } } as never]),
      pres([{ surface: 'fronts', scope: 'module:absent', choice: { appearance: 'uni-craie' } }]),
      pres([{ surface: 'floor', scope: 'group:base', choice: { appearance: 'parquet-chene' } }]),
      pres([{ surface: 'walls', scope: 'module:mb1', choice: { appearance: 'peinture-craie' } }]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie' } }, { surface: 'fronts', scope: 'all', choice: { appearance: 'uni-encre' } }]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'Uni Craie' } }]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie', finish: 'poli' } } as never]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie', grain: 'diagonal' } } as never]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie', thicknessMm: 19 } } as never]),
      pres([{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-craie' }, product: 'X' } as never]),
    ];
    bad.forEach((b, i) => expect(ok(b), `cas ${i}`).toBe(false));
    for (const g of GRAIN_DIRECTIONS) expect(ok(pres([{ surface: 'fronts', scope: 'module:mw1', choice: { appearance: 'noyer', grain: g } }]))).toBe(true);
  });
});
