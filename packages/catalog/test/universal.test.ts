/**
 * Catalogue universel R9 — tests 1 à 10 de la spécification R9, exécutés sur des profils SYNTHETIC.
 * Les valeurs des profils A, B, C sont VOLONTAIREMENT différentes de celles des fabricants : ce ne sont pas des prescriptions.
 * Les profils fabricants réels ne sont pas chargés (dépôt public, droits non établis).
 */
import { describe, expect, it } from 'vitest';
import type { ManufacturerProfile, ManufacturerVariant } from '../src/index';
import {
  ambiguous, coexisting, convertBrand, documented, familyOfGeneric, GENERIC_CATALOG, mapVariant, panelsFor, unknownField, variantById, variantStatus,
} from '../src/index';
import { content, placeModules, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { configureRule, DEFAULT_BUSINESS_RULES } from '@kitchenos/domain';
import { analyzeRoom } from '@kitchenos/rules';

const SURF = { visibleLeft: 'UNKNOWN', visibleRight: 'UNKNOWN', exposedBack: 'not_exposed' } as const;
const WIDTHS = [300, 400, 450, 500, 600, 800, 900];
const mv = (p: Partial<ManufacturerVariant> & Pick<ManufacturerVariant, 'key' | 'manufacturer' | 'system' | 'reference' | 'familyId'>, h: [number, number, number, number], depth: number): ManufacturerVariant => {
  const src = `fixture:synthetic:${p.key}`;
  const base: Omit<ManufacturerVariant, 'status'> = {
    market: 'FR', collection: 'SYN', referenceKind: 'exact', supportedWidthsMm: WIDTHS, corner: null, surfaces: SURF, price: null, rights: 'UNKNOWN',
    heights: { carcassMm: documented(h[0], src), frontMm: documented(h[1], src), plinthMm: documented(h[2], src), installedMm: documented(h[3], src) },
    bodyDepthMm: documented(depth, src),
    ...p,
  };
  return { ...base, status: variantStatus(base) };
};

// Profil A : un système ; une variante « sans poignée » dont la hauteur de façade est ambiguë (titre ≠ dessin).
const A_HANDLELESS = mv({ key: 'a-hl', manufacturer: 'SYNTHETIC-A', system: 'S1', reference: 'SYN-A-HL60', familyId: 'base.1door' }, [700, 0, 100, 800], 570);
const A: ManufacturerProfile = {
  profileId: 'SYNTHETIC-A', manufacturer: 'SYNTHETIC-A', market: 'FR', variants: [
    mv({ key: 'a-1d2p', manufacturer: 'SYNTHETIC-A', system: 'S1', reference: 'SYN-A-U60', familyId: 'base.1d2p' }, [700, 760, 100, 800], 570),
    { ...A_HANDLELESS, heights: { ...A_HANDLELESS.heights, frontMm: ambiguous({ value: 805, source: 'SYN-A titre' }, { value: 770, source: 'SYN-A dessin' }) }, status: 'QUARANTINE' },
  ],
};
// Profil B : deux systèmes de hauteur (std / xl), références de FAMILLE (jamais des SKU), angle sans plan.
const B: ManufacturerProfile = {
  profileId: 'SYNTHETIC-B', manufacturer: 'SYNTHETIC-B', market: 'FR', variants: [
    mv({ key: 'b-std', manufacturer: 'SYNTHETIC-B', system: 'std', reference: 'SB', referenceKind: 'family', familyId: 'base.1d2p' }, [730, 715, 120, 850], 560),
    mv({ key: 'b-xl', manufacturer: 'SYNTHETIC-B', system: 'xl', reference: 'SB', referenceKind: 'family', familyId: 'base.1d2p' }, [805, 790, 120, 925], 560),
    mv({ key: 'b-1door', manufacturer: 'SYNTHETIC-B', system: 'std', reference: 'SB', referenceKind: 'family', familyId: 'base.1door' }, [730, 715, 120, 850], 560),
    mv({ key: 'b-corner', manufacturer: 'SYNTHETIC-B', system: 'std', reference: 'SBE*', referenceKind: 'pattern', familyId: 'corner_base.1door' }, [730, 715, 120, 850], 560),
  ],
};
// Profil C : le nombre du code (« 72 ») n'est PAS la cote ; la cote documentée vaut 725. Angle avec plan à deux axes.
const C: ManufacturerProfile = {
  profileId: 'SYNTHETIC-C', manufacturer: 'SYNTHETIC-C', market: 'FR', variants: [
    mv({ key: 'c-1d2p', manufacturer: 'SYNTHETIC-C', system: 'C1', reference: 'SYN-C-72', familyId: 'base.1d2p', supportedWidthsMm: [400, 600, 800] }, [725, 710, 110, 835], 575),
    mv({ key: 'c-1door', manufacturer: 'SYNTHETIC-C', system: 'C1', reference: 'SYN-C-72-1', familyId: 'base.1door' }, [725, 710, 110, 835], 575),
    mv({ key: 'c-corner', manufacturer: 'SYNTHETIC-C', system: 'C1', reference: 'SYN-C-E', familyId: 'corner_base.1door', corner: { axisAMm: 1000, axisBMm: 600, doorWidthMm: 450, orientation: 'left', blindMm: 550, fillerMm: 50 } }, [725, 710, 110, 835], 575),
  ],
};
const F01 = ROOM_FIXTURES.F01_RECT;
const frames = analyzeRoom(F01).frames;
const project = () => ({ ...content('R9', F01), layout: { ...content('R9', F01).layout, modules: placeModules(frames, [
  { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
  { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 600 },
]) } });

describe('catalogue universel R9 (profils SYNTHETIC)', () => {
  it('[L5-CAT-00][R9-CAT01] familles : 22 variantes génériques rapprochées ; 600 mm 1 tiroir + 2 coulissants dans trois profils → même fonction, hauteurs différentes', () => {
    const fams = GENERIC_CATALOG.variants.map(familyOfGeneric);
    expect(fams).toHaveLength(22);
    expect(familyOfGeneric(variantById(GENERIC_CATALOG, 'gen-base-600')!)).toMatchObject({ familyId: 'base.1door', role: 'base', nominalWidthMm: 600, composition: { doorCount: 1 } });
    expect(familyOfGeneric(variantById(GENERIC_CATALOG, 'gen-base-800')!).familyId).toBe('base.2door');
    expect(familyOfGeneric(variantById(GENERIC_CATALOG, 'gen-base-corner-900-end')!).familyId).toBe('corner_base.1door');
    expect(familyOfGeneric(variantById(GENERIC_CATALOG, 'gen-base-600-drawers')!).composition).toMatchObject({ visibleDrawerCount: null }); // nombre de tiroirs non documenté
    expect(familyOfGeneric(variantById(GENERIC_CATALOG, 'gen-hood-600')!).role).toBe('hood');
    const src = { familyId: 'base.1d2p', widthMm: 600 };
    const targets = [mapVariant(src, A, null), mapVariant(src, B, 'std'), mapVariant(src, C, null)];
    for (const t of targets) expect(t.target!.familyId).toBe('base.1d2p');
    expect(new Set(targets.map((t) => t.target!.heights.installedMm.value)).size).toBe(3);
    const bToA = mapVariant({ ...src, heights: B.variants[0]!.heights, bodyDepthMm: B.variants[0]!.bodyDepthMm }, A, null);
    expect(bToA.kind).toBe('approximate_function');
    expect(bToA.deltas).toEqual([
      { field: 'carcassMm', fromMm: 730, toMm: 700 }, { field: 'frontMm', fromMm: 715, toMm: 760 },
      { field: 'plinthMm', fromMm: 120, toMm: 100 }, { field: 'installedMm', fromMm: 850, toMm: 800 }, { field: 'bodyDepthMm', fromMm: 560, toMm: 570 },
    ]);
  });

  it('[L5-CAT-02][R9-CAT02] décor intégré → joue 16 mm SYNTHETIC : +16 mm hors tout, mur trop proche diagnostiqué, nomenclature +1, prix null', () => {
    const m = { id: 'm', widthMm: 600, depthMm: 600, heightMm: 870 };
    expect(panelsFor(m, [{ side: 'right', finish: 'integrated_decor' }], 16)).toEqual({ panels: [], overallWidthMm: 600, unresolved: [] });
    const p = panelsFor(m, [{ side: 'right', finish: 'end_panel' }], 16);
    expect(p.overallWidthMm).toBe(616);
    expect(p.panels).toEqual([{ panelId: 'm:right', moduleId: 'm', side: 'right', thicknessMm: 16, heightMm: 870, depthMm: 600, external: true, bom: { kind: 'end_panel', quantity: 1, price: null } }]);
    expect(panelsFor(m, [{ side: 'left', finish: 'UNKNOWN' }], 16).unresolved).toEqual(['left']);
  });

  it('[L5-CAT-03][R9-CAT03] îlot à deux côtés et dos visibles : 3 joues, aucun double compte même si une face est confirmée deux fois', () => {
    const island = { id: 'i', widthMm: 1200, depthMm: 900, heightMm: 870 };
    const confirmed = [
      { side: 'left', finish: 'end_panel' }, { side: 'right', finish: 'end_panel' }, { side: 'back', finish: 'end_panel' },
      { side: 'left', finish: 'end_panel' }, { side: 'right', finish: 'integrated_decor' },
    ] as const;
    const r = panelsFor(island, confirmed, 16);
    expect(r.panels.map((x) => x.panelId)).toEqual(['i:left', 'i:right', 'i:back']);
    expect(r.overallWidthMm).toBe(1232);
    expect(r.panels.find((x) => x.side === 'back')).toMatchObject({ external: false, depthMm: 1200 });
  });

  it('[L5-CAT-05][R9-CAT05] systèmes std / xl : aucun mélange automatique, choix explicite requis', () => {
    const src = { familyId: 'base.1d2p', widthMm: 600 };
    const none = mapVariant(src, B, null);
    expect(none.kind).toBe('unknown');
    expect(none.limitations[0]).toMatch(/Système à choisir parmi std \/ xl : aucun mélange automatique/);
    expect(mapVariant(src, B, 'std').target!.heights.carcassMm.value).toBe(730);
    expect(mapVariant(src, B, 'xl').target!.heights.carcassMm.value).toBe(805);
    const c = convertBrand(project(), GENERIC_CATALOG, B, 'std');
    expect(c.lines.every((l) => l.mapping.target === null || l.mapping.target.system === 'std')).toBe(true);
  });

  it('[L5-CAT-06][R9-CAT06][V6-T03] hauteur de façade ambiguë (titre ≠ dessin) : QUARANTINE, candidats conservés, aucun choix silencieux', () => {
    const v = A.variants[1]!;
    expect(variantStatus(v)).toBe('QUARANTINE');
    const r = mapVariant({ familyId: 'base.1door', widthMm: 600 }, A, null);
    expect(r.kind).toBe('unknown');
    expect(r.target!.heights.frontMm.value).toBeNull();
    expect(r.limitations.join(' ')).toMatch(/805 mm — SYN-A titre ; 770 mm — SYN-A dessin/);
  });

  it('[L5-CAT-14][R9-CAT06] cotes coexistantes (SYNTHETIC, cf. consigne du 10/12) : distinction conservée, aucune fusion ni choix implicite ; usage = règle configurable NON VALIDÉE', () => {
    // Valeurs volontairement fictives : la sémantique réelle des cotes fabricant viendra de l'addendum R12.
    const src = 'fixture:synthetic:d';
    const base: Omit<ManufacturerVariant, 'status'> = {
      key: 'd-1', manufacturer: 'SYNTHETIC-D', market: 'FR', collection: 'SYN', system: 'T1', reference: 'SYN-D-60', referenceKind: 'exact', familyId: 'base.1door',
      supportedWidthsMm: [600], corner: null, surfaces: SURF, price: null, rights: 'UNKNOWN',
      heights: {
        carcassMm: documented(730, src), plinthMm: documented(100, src),
        frontMm: coexisting({ value: 812, source: `${src} p.12`, designation: 'nominale' }, { value: 774, source: `${src} p.40`, designation: 'dessin' }),
        installedMm: coexisting({ value: 912, source: `${src} p.12`, designation: 'nominale' }, { value: 874, source: `${src} p.40`, designation: 'dessin' }),
      },
      bodyDepthMm: documented(560, src),
      documentedDimensions: [
        { valueMm: 812, designation: 'nominale', source: `${src} p.12`, field: 'frontMm' },
        { valueMm: 774, designation: 'dessin', source: `${src} p.40`, field: 'frontMm' },
        { valueMm: 790, designation: 'hauteur titre', source: `${src} p.3`, field: null },
      ],
    };
    const D: ManufacturerProfile = { profileId: 'SYN-D', manufacturer: 'SYNTHETIC-D', market: 'FR', variants: [{ ...base, status: variantStatus(base) }] };
    const frozen = structuredClone(D);
    // Coexistence ≠ contradiction : pas de quarantaine.
    expect(D.variants[0]!.status).toBe('SILVER');
    // Règle non configurée : aucune cote retenue, les deux listées avec leur désignation, cote non attribuée signalée.
    const r0 = mapVariant({ familyId: 'base.1door', widthMm: 600 }, D, null);
    expect(r0.kind).toBe('unknown');
    expect(r0.qualified).toBe(false);
    expect(r0.effective.frontMm).toBeUndefined();
    expect(r0.rules.map((u) => [u.ruleId, u.state])).toEqual([['BR-DIM-USAGE', 'UNSET']]);
    const t0 = r0.limitations.join(' ');
    expect(t0).toMatch(/812 mm « nominale » .* ; 774 mm « dessin »/);
    expect(t0).toMatch(/sans attribution établie, conservées et non utilisées : 790 mm « hauteur titre »/);
    // Règle configurée pour explorer : la cote désignée est utilisée, l'état « NON VALIDÉE » l'accompagne partout.
    const cfg = configureRule(DEFAULT_BUSINESS_RULES, 'BR-DIM-USAGE', { layout: 'dessin' });
    const r1 = mapVariant({ familyId: 'base.1door', widthMm: 600 }, D, null, cfg);
    expect(r1.effective).toMatchObject({ frontMm: 774, installedMm: 874, carcassMm: 730 });
    expect(r1.rules.map((u) => [u.ruleId, u.state])).toEqual([['BR-DIM-USAGE', 'CONFIGURED_NOT_VALIDATED']]);
    expect(r1.qualified).toBe(false);
    expect(r1.limitations.join(' ')).toMatch(/774 mm « dessin » retenue .*NON VALIDÉE ; autres cotes conservées \(812 mm « nominale »/);
    // Distinction préservée : la variante n'est jamais réécrite, aucune moyenne (793) ni valeur fusionnée.
    expect(D).toEqual(frozen);
    expect(r1.target!.heights.frontMm.candidates.map((c) => [c.value, c.designation])).toEqual([[812, 'nominale'], [774, 'dessin']]);
    expect(JSON.stringify([r0, r1])).not.toMatch(/\b793\b|\b893\b/);
    // Conversion : la cote configurée est proposée, mais le devis reste « non qualifié » tant que la règle n'est pas validée.
    const conv = convertBrand(project(), GENERIC_CATALOG, D, null, cfg);
    expect(conv.quote).toBe('non_qualifie');
    expect(conv.changes.filter((c) => c.field === 'heightMm').map((c) => c.to)).toEqual([874, 874]); // b1 et b2 : base.1door 600
  });

  it('[L5-CAT-07][R9-CAT07] référence de famille jamais transformée en SKU ; largeur hors liste rejetée sans arrondi', () => {
    const r = mapVariant({ familyId: 'base.1d2p', widthMm: 600 }, B, 'std');
    expect(r.reference).toEqual({ value: 'SB', kind: 'family', orderable: false });
    expect(JSON.stringify(r)).not.toMatch(/SB-?600|SB60/);
    expect(r.limitations.join(' ')).toMatch(/ce n’est pas une référence de commande/);
    const off = mapVariant({ familyId: 'base.1d2p', widthMm: 700 }, B, 'std');
    expect(off.kind).toBe('unsupported');
    expect(off.limitations[0]).toMatch(/700 mm hors de la liste documentée/);
  });

  it('[L5-CAT-08][R9-CAT08] le nombre d’un code n’est pas une cote : seule la cote documentée (725) est reportée', () => {
    const r = mapVariant({ familyId: 'base.1d2p', widthMm: 600, heights: B.variants[0]!.heights }, C, null);
    expect(r.target!.reference).toBe('SYN-C-72');
    expect(r.deltas.find((d) => d.field === 'carcassMm')).toEqual({ field: 'carcassMm', fromMm: 730, toMm: 725 });
    expect(JSON.stringify(r.deltas)).not.toMatch(/\b720\b/);
  });

  it('[L5-CAT-09][R9-CAT09] changement de marque : révision d’origine intacte, révision proposée et liste des différences', () => {
    const original = project();
    const snapshot = structuredClone(original);
    const c = convertBrand(original, GENERIC_CATALOG, C, null);
    expect(original).toEqual(snapshot);
    expect(c.proposed).not.toBe(original);
    expect(c.changes).toEqual([
      { moduleId: 'b1', field: 'heightMm', from: 870, to: 835 }, { moduleId: 'b1', field: 'depthMm', from: 600, to: 575 },
      { moduleId: 'b2', field: 'heightMm', from: 870, to: 835 }, { moduleId: 'b2', field: 'depthMm', from: 600, to: 575 },
    ]);
    expect(c.proposed.layout.modules.map((m) => m.heightMm)).toEqual([835, 835]);
  });

  it('[L5-CAT-10][R9-CAT10] tarif absent, droits non confirmés : prix null partout, devis jamais contractuel, aucune variante GOLD', () => {
    const full = convertBrand(project(), GENERIC_CATALOG, C, null);
    expect(full.quote).toBe('non_contractuel');
    expect(full.price).toBeNull();
    const partial = convertBrand(project(), GENERIC_CATALOG, A, null); // hauteur de façade ambiguë → non qualifié
    expect(partial.quote).toBe('non_qualifie');
    expect(partial.changes).toEqual([]);
    for (const p of [A, B, C]) for (const v of p.variants) { expect(v.price).toBeNull(); expect(v.rights).toBe('UNKNOWN'); expect(v.status).not.toBe('GOLD'); }
    expect(unknownField<number>()).toEqual({ value: null, status: 'unknown', candidates: [], source: null });
  });

  it('[L5-CAT-04][R9-CAT04] angle : largeur de porte ≠ encombrement ; sans plan à deux axes → unknown ; plan documenté → rapprochable', () => {
    const src = { familyId: 'corner_base.1door', widthMm: 900 };
    const b = mapVariant(src, B, 'std');
    expect(b.kind).toBe('unknown');
    expect(b.limitations.join(' ')).toMatch(/sans plan à deux axes/);
    const c = mapVariant(src, C, null);
    expect(c.kind).not.toBe('unknown');
    expect(c.target!.corner!.doorWidthMm).not.toBe(c.target!.corner!.axisAMm);
  });
});
