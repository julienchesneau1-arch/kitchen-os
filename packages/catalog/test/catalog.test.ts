import { describe, expect, it } from 'vitest';
import { FORBIDDEN_CATALOG_KEYS, findVariant, GENERIC_CATALOG, matchesVariant, moduleFromVariant, validateCatalog, variantById } from '../src/index';

const AT = '2026-12-08T10:00:00.000Z';
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('catalogue générique L3', () => {
  it('[L3-CAT-01][PRD-CAT-01] 15–25 variantes génériques, identifiant stable, l/h/p, façade, provenance, statut « à valider »', () => {
    const v = GENERIC_CATALOG.variants;
    expect(v.length).toBeGreaterThanOrEqual(15);
    expect(v.length).toBeLessThanOrEqual(25);
    expect(new Set(v.map((x) => x.variantId)).size).toBe(v.length);
    for (const x of v) {
      expect(x.variantId).toMatch(/^gen-[a-z0-9-]+$/);
      for (const d of [x.widthMm, x.depthMm, x.heightMm]) expect(Number.isInteger(d) && d > 0).toBe(true);
      expect(Number.isInteger(x.elevationMm) && x.elevationMm >= 0).toBe(true);
      expect(x.front.spanFromMm).toBeGreaterThanOrEqual(0);
      expect(x.front.spanToMm).toBeLessThanOrEqual(x.widthMm);
      expect(x.front.clearanceBasis.length).toBeGreaterThan(0);
      // Aucune dimension n'est déclarée validée tant que Julien ne l'a pas fait (CAT-01 reste PARTIAL).
      expect(x.status).toBe('to_validate');
      expect(x.dimensionsValidated).toBeNull();
    }
    // Le catalogue embarqué passe son propre validateur sans quarantaine.
    const r = validateCatalog(clone(GENERIC_CATALOG));
    expect('error' in r ? r.error : r.quarantined).toEqual([]);
  });

  it('[L3-CAT-02][PRD-CAT-05][V6-T13] version, droits, source, validité ; toute ambiguïté part en quarantaine motivée', () => {
    expect(GENERIC_CATALOG).toMatchObject({ catalogId: 'kitchenos-generic', version: '0.1.0', rights: { status: 'internal_generic' } });
    expect(GENERIC_CATALOG.source.length).toBeGreaterThan(0);
    expect(GENERIC_CATALOG.validFrom).toMatch(/^\d{4}-\d{2}-\d{2}/);
    const raw = clone(GENERIC_CATALOG) as unknown as { variants: unknown[] };
    const base = raw.variants[0] as Record<string, unknown>;
    raw.variants.push(
      { ...base },                                            // identifiant dupliqué
      { ...base, variantId: 'gen-x-price', priceCents: 1000 }, // champ commercial
      { ...base, variantId: 'gen-x-sku', sku: 'ABC-1' },
      { ...base, variantId: 'gen-x-frac', widthMm: 600.5 },   // dimension non entière
      { ...base, variantId: 'gen-x-family', family: 'cupboard' },
      { ...base, variantId: 'gen-x-span', front: { ...(base['front'] as object), spanFromMm: 0, spanToMm: 9999 } },
      { ...base, variantId: 'gen-x-valid', status: 'validated' }, // « validé » sans trace
      'pas un objet',
    );
    const r = validateCatalog(raw);
    if ('error' in r) throw new Error(r.error);
    expect(r.catalog.variants.length).toBe(GENERIC_CATALOG.variants.length);
    const reasons = r.quarantined.map((q) => q.reasons.join(' | '));
    expect(r.quarantined).toHaveLength(8);
    expect(reasons.join('\n')).toMatch(/identifiant dupliqué/);
    expect(reasons.join('\n')).toMatch(/champ commercial interdit : priceCents/);
    expect(reasons.join('\n')).toMatch(/champ commercial interdit : sku/);
    expect(reasons.join('\n')).toMatch(/widthMm : entier mm/);
    expect(reasons.join('\n')).toMatch(/famille inconnue/);
    expect(reasons.join('\n')).toMatch(/partie ouvrante/);
    expect(reasons.join('\n')).toMatch(/sans trace de validation/);
    expect(reasons.join('\n')).toMatch(/entrée non objet/);
    // Droits non établis (ex. catalogue fabricant) : refus global, rien n'est importé.
    expect(validateCatalog({ ...clone(GENERIC_CATALOG), rights: { status: 'manufacturer', note: '' } })).toEqual({ error: expect.stringMatching(/droits non établis/) });
    expect(FORBIDDEN_CATALOG_KEYS).toEqual(expect.arrayContaining(['priceCents', 'sku', 'ean', 'discount']));
  });

  it('[L3-CAT-03][T11][M05-08][V7-04][V9-S11] référence absente → null, jamais inventée ; module générique sans référence fabricant', () => {
    const ref = { catalogId: 'kitchenos-generic', catalogVersion: '0.1.0', variantId: 'gen-base-600' };
    expect(findVariant(GENERIC_CATALOG, ref)?.variantId).toBe('gen-base-600');
    expect(findVariant(GENERIC_CATALOG, { ...ref, variantId: 'gen-base-650' })).toBeNull();
    expect(findVariant(GENERIC_CATALOG, { ...ref, catalogVersion: '0.2.0' })).toBeNull();
    expect(findVariant(GENERIC_CATALOG, { ...ref, catalogId: 'fabricant-x' })).toBeNull();
    const v = variantById(GENERIC_CATALOG, 'gen-dishwasher-600')!;
    const m = moduleFromVariant({ catalog: GENERIC_CATALOG, variant: v, id: 'mod-1', at: AT, placement: { xMm: 0, yMm: 0, rotationDeg: 0 } });
    expect(m.provenance.sourceType).toBe('catalog_generic');
    expect(m.provenance.sourceRef).toBe('kitchenos-generic@0.1.0#gen-dishwasher-600');
    // Débattement d'appareil inconnu : unknown, jamais 0.
    expect(m.front.clearanceMm).toMatchObject({ kind: 'unknown', unknownReason: 'not_measured' });
    expect(JSON.stringify(m)).not.toMatch(/price|sku|ean|manufacturerRef|discount/i);
    expect(matchesVariant(m, v)).toBe(true);
    expect(matchesVariant({ ...m, widthMm: 650 }, v)).toBe(false);
  });
});
