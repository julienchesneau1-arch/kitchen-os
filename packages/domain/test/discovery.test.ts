import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  checkInspirationUrl,
  contentChecksum,
  emptyDiscovery,
  emptyLayout,
  emptyRoom,
  emptySources,
  known,
  migrateContent,
  parseProjectContent,
  provenance,
  stampPreferenceRevisions,
  unknownBudget,
} from '../src/index';
import type { Discovery, Preference, ProjectContent, ProjectContentV1 } from '../src/index';

const AT = '2026-12-08T10:00:00.000Z';
const P = provenance({ sourceType: 'user_input', enteredBy: 'client', enteredAt: AT });

function base(): ProjectContent {
  return {
    schemaVersion: 3,
    name: 'Projet fictif découverte',
    room: emptyRoom('room-1', 'Cuisine', AT),
    budget: unknownBudget(AT),
    discovery: emptyDiscovery(AT),
    sources: emptySources(),
    layout: emptyLayout(AT),
  };
}

const pref = (id: string, label: string, over: Partial<Preference> = {}): Preference => ({
  id,
  type: 'wish',
  label,
  priority: 'must_have',
  applianceAction: null,
  note: '',
  provenance: P,
  revision: 1,
  ...over,
});

const withDiscovery = (d: Partial<Discovery>): ProjectContent => {
  const c = base();
  return { ...c, discovery: { ...c.discovery, ...d } };
};

describe('découverte v2', () => {
  it('[L2-DOM-01][PRD-S02][M02-11] découverte vierge : chaque question est INCONNUE (not_yet_asked), jamais une valeur par défaut', () => {
    const d = emptyDiscovery(AT);
    for (const k of ['motivation', 'household', 'usages', 'projectKind', 'horizon', 'storage', 'backKitchen'] as const) {
      expect(d[k]).toMatchObject({ kind: 'unknown', unknownReason: 'not_yet_asked' });
    }
    expect(d.preferences).toEqual([]);
    expect(parseProjectContent(base()).ok).toBe(true);
  });

  it('[L2-DOM-02][A01][M02-01] liste de Noël sans budget : « îlot » indispensable, budget inconnu → contenu valide', () => {
    const c = withDiscovery({ preferences: [pref('pref-1', 'îlot central')] });
    expect(c.budget.envelope.kind).toBe('unknown');
    expect(parseProjectContent(c).ok).toBe(true);
  });

  it('[L2-DOM-03][PRD-PREF-01][V5-U03] préférence : type, valeur, provenance, état, révision — contrôles stricts', () => {
    const ok = withDiscovery({
      preferences: [
        pref('pref-1', 'Four à hauteur', { type: 'appliance', applianceAction: 'add', priority: 'nice_to_have' }),
        pref('pref-2', 'Lave-vaisselle actuel', { type: 'appliance', applianceAction: 'keep', priority: 'unknown' }),
      ],
    });
    expect(parseProjectContent(ok).ok).toBe(true);
    const bad = withDiscovery({
      preferences: [
        pref('pref-1', 'Four', { type: 'appliance', applianceAction: null }),
        pref('pref-2', 'Îlot', { applianceAction: 'keep' }),
        pref('pref-3', '   '),
        { ...pref('pref-4', 'x'), priority: 'urgent' as never },
        pref('pref-5', 'y', { revision: 0 }),
      ],
    });
    const r = parseProjectContent(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const codes = r.issues.map((i) => `${i.path}:${i.code}`);
      expect(codes).toEqual(
        expect.arrayContaining([
          '$.discovery.preferences[0].applianceAction:enum',
          '$.discovery.preferences[1].applianceAction:not_appliance',
          '$.discovery.preferences[2].label:empty',
          '$.discovery.preferences[3].priority:enum',
          '$.discovery.preferences[4].revision:revision',
        ]),
      );
    }
  });

  it('[L2-DOM-04] foyer, usages, horizon : bornes et énumérations contrôlées', () => {
    const r = parseProjectContent(
      withDiscovery({
        household: known({ adults: 0, children: 0 }, P),
        usages: known([] as never[], P),
        horizon: known('demain' as never, P),
      }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['empty_household', 'type', 'enum']));
    expect(
      parseProjectContent(
        withDiscovery({
          household: known({ adults: 2, children: 1 }, P),
          usages: known(['daily_cooking', 'hosting'] as const, P),
          horizon: known('3_6_months', P),
          projectKind: known('renovation', P),
          storage: known('more_than_now', P),
          backKitchen: known('wanted', P),
          motivation: known('Cuisine trop petite pour recevoir', P),
        }),
      ).ok,
    ).toBe(true);
  });
});

describe('sources v2', () => {
  it('[L2-DOM-05][M03-13][PRD-S03] lien d’inspiration : http(s) seulement, sans identifiants ; l’URL est conservée telle quelle', () => {
    expect(checkInspirationUrl('https://www.pinterest.fr/pin/123/')).toBeNull();
    expect(checkInspirationUrl('javascript:alert(1)')).toMatch(/http/);
    expect(checkInspirationUrl('data:text/html,x')).toMatch(/http/);
    expect(checkInspirationUrl('https://user:pw@example.org/')).toMatch(/identifiants/);
    expect(checkInspirationUrl('pas une url')).toMatch(/invalide/);
    const url = 'https://www.pinterest.fr/pin/123/?utm=1';
    const c: ProjectContent = {
      ...base(),
      sources: { files: [], inspirations: [{ id: 'insp-1', url, label: 'Cuisine bois clair', note: '', shareWithRecipient: true, provenance: P }] },
    };
    const r = parseProjectContent(c);
    expect(r.ok && r.value.sources.inspirations[0]!.url).toBe(url);
  });

  it('[L2-DOM-06][PRD-SEC-06] référence de fichier : MIME autorisé, empreinte SHA-256, taille bornée, pas de doublon', () => {
    const f = {
      id: 'src-1',
      fileId: 'f1',
      kind: 'photo' as const,
      label: 'Mur évier',
      mime: 'image/jpeg' as const,
      sizeBytes: 1234,
      sha256: 'a'.repeat(64),
      shareWithRecipient: false,
      provenance: P,
    };
    expect(parseProjectContent({ ...base(), sources: { files: [f], inspirations: [] } }).ok).toBe(true);
    const r = parseProjectContent({
      ...base(),
      sources: { files: [{ ...f, mime: 'image/svg+xml' as never }, { ...f, id: 'src-2', sha256: 'XYZ' }], inspirations: [] },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['enum', 'duplicate_file', 'sha256']));
  });
});

describe('migration v1 → v2', () => {
  const v1: ProjectContentV1 = { schemaVersion: 1, name: 'Projet L1 fictif', room: emptyRoom('room-1', 'Cuisine', AT), budget: unknownBudget(AT) };

  it('[L2-MIG-01][PRD-SEC-02] v1 migré : pièce/budget/nom conservés à l’identique, découverte INCONNUE, sources vides, contenu au schéma courant valide', () => {
    const m = migrateContent(v1, '2026-12-09T00:00:00.000Z');
    expect(m.migrated).toBe(true);
    const c = m.content as ProjectContent;
    expect(canonicalJson(c.room)).toBe(canonicalJson(v1.room));
    expect(canonicalJson(c.budget)).toBe(canonicalJson(v1.budget));
    expect(c.name).toBe(v1.name);
    expect(c.discovery.motivation).toMatchObject({ kind: 'unknown', unknownReason: 'not_yet_asked', provenance: { enteredBy: 'system' } });
    expect(c.sources).toEqual({ files: [], inspirations: [] });
    expect(parseProjectContent(c).ok).toBe(true);
  });

  it('[L2-MIG-02] migration déterministe, idempotente ; v1 non migré refusé par le validateur (pas de migration silencieuse)', async () => {
    const a = migrateContent(v1, AT);
    const b = migrateContent(v1, AT);
    expect(await contentChecksum(a.content)).toBe(await contentChecksum(b.content));
    expect(migrateContent(a.content, AT).migrated).toBe(false);
    const r = parseProjectContent(v1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]).toMatchObject({ code: 'schema_version' });
    expect(v1.schemaVersion).toBe(1); // entrée non mutée
  });
});

describe('révision des préférences', () => {
  it('[L2-DOM-07][M02-02] préférence modifiée → nouvelle révision ; inchangée → révision d’origine conservée', () => {
    const r1 = stampPreferenceRevisions(null, withDiscovery({ preferences: [pref('a', 'îlot', { revision: 99 }), pref('b', 'cave à vin', { revision: 99 })] }), 1);
    expect(r1.discovery.preferences.map((p) => p.revision)).toEqual([1, 1]);
    const edited = { ...r1, discovery: { ...r1.discovery, preferences: [r1.discovery.preferences[0]!, { ...r1.discovery.preferences[1]!, priority: 'optional' as const }] } };
    const r2 = stampPreferenceRevisions(r1, edited, 2);
    expect(r2.discovery.preferences.map((p) => [p.id, p.revision])).toEqual([['a', 1], ['b', 2]]);
    // L'ancienne révision conserve l'ancienne valeur (historisation).
    expect(r1.discovery.preferences[1]!.priority).toBe('must_have');
  });
});

describe('migration v2 → v3 (implantation)', () => {
  const v2 = (() => {
    const { layout: _l, ...rest } = base();
    return { ...rest, schemaVersion: 2 as const };
  })();

  it('[L3-MIG-01][PRD-SEC-02] v2 migré : tout conservé à l’identique, implantation vide, débord du plan INCONNU (jamais 0), contenu valide', () => {
    const m = migrateContent(v2, AT);
    expect(m).toMatchObject({ migrated: true, from: 2, to: 3 });
    const c = m.content as ProjectContent;
    for (const k of ['name', 'room', 'budget', 'discovery', 'sources'] as const) expect(canonicalJson(c[k])).toBe(canonicalJson(v2[k]));
    expect(c.layout.modules).toEqual([]);
    expect(c.layout.worktopOverhangMm).toMatchObject({ kind: 'unknown', provenance: { enteredBy: 'system' } });
    expect(parseProjectContent(c).ok).toBe(true);
    expect(migrateContent(c, AT).migrated).toBe(false);
    const r = parseProjectContent(v2);
    expect(r.ok).toBe(false);
  });

  it('[L3-DATA-01][PRD-AI-02][V6-T13] un module portant un champ commercial (prix, SKU, statut de vente) est refusé par le validateur', () => {
    const at = AT;
    const mod = {
      id: 'm1', label: 'Bas 600', catalogRef: { catalogId: 'kitchenos-generic', catalogVersion: '0.1.0', variantId: 'gen-base-600' },
      family: 'base', tags: ['storage'], widthMm: 600, depthMm: 580, heightMm: 870, elevationMm: 0, xMm: 0, yMm: 0, rotationDeg: 0,
      front: { kind: 'door', clearanceMm: known(600, P), spanFromMm: 0, spanToMm: 600 }, hasWorktop: true, state: 'projected', mobility: 'movable', provenance: P,
    };
    const ok = { ...base(), layout: { ...emptyLayout(at), modules: [mod] } };
    expect(parseProjectContent(ok).ok).toBe(true);
    for (const extra of [{ priceCents: 1000 }, { sku: 'ABC-123' }, { saleStatus: 'sold' }]) {
      const r = parseProjectContent({ ...ok, layout: { ...ok.layout, modules: [{ ...mod, ...extra }] } });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues.map((i) => i.code)).toContain('forbidden_field');
    }
    const r = parseProjectContent({ ...ok, layout: { ...ok.layout, modules: [{ ...mod, xMm: 10.5, rotationDeg: 12.345 }] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.code).sort()).toEqual(['angle', 'integer_mm']);
    // Centième exact au sens décimal malgré l'arrondi flottant (0.07 × 100 = 7.000000000000001).
    expect(parseProjectContent({ ...ok, layout: { ...ok.layout, modules: [{ ...mod, rotationDeg: 0.07 }] } }).ok).toBe(true);
    const bad = parseProjectContent({ ...ok, layout: { ...ok.layout, modules: [{ ...mod, front: { ...mod.front, spanToMm: 700 } }] } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.map((i) => i.code)).toEqual(['span']);
  });
});
