/**
 * @kitchenos/catalog — catalogue GÉNÉRIQUE de variantes de modules (PRD CAT-01, CAT-05, décision D04).
 *
 * Invariants :
 * - Aucun prix, aucun SKU, aucune référence fabricant, aucun statut de vente (D01, AI-02).
 * - Dimensions = proposition CTO (`to_validate`) tant que Julien ne les a pas validées (CAT-01).
 * - Débattement de façade inconnu → `null`, jamais 0 (M03-05).
 * - Une entrée ambiguë est mise en QUARANTAINE avec motif, jamais corrigée silencieusement (CAT-05).
 */
import type { CatalogRef, FrontKind, ModuleFamily, PlacedModule, Provenance } from '@kitchenos/domain';
import { known, provenance, unknown } from '@kitchenos/domain';
import type { CornerPlan } from './universal';

export type VariantStatus = 'to_validate' | 'validated';

export interface CatalogVariant {
  /** Identifiant stable : jamais réutilisé pour une autre géométrie. */
  readonly variantId: string;
  readonly label: string;
  readonly family: ModuleFamily;
  readonly tags: readonly string[];
  readonly widthMm: number;
  readonly depthMm: number;
  /** Hauteur du caisson (+ socle pour les meubles au sol), plan de travail EXCLU. */
  readonly heightMm: number;
  /** Hauteur du dessous du module au-dessus du sol fini. */
  readonly elevationMm: number;
  readonly front: {
    readonly kind: FrontKind;
    readonly clearanceMm: number | null;
    readonly clearanceBasis: string;
    /** Partie ouvrante le long de x local (angle : partie aveugle exclue). */
    readonly spanFromMm: number;
    readonly spanToMm: number;
  };
  readonly hasWorktop: boolean;
  /** Meuble d'angle : plan sur deux axes documenté (R9-CAT04). Absent ou null → angle non qualifiable (R-LAY-012). */
  readonly cornerPlan?: CornerPlan | null;
  readonly status: VariantStatus;
  /** Validation des dimensions par le propriétaire produit (null tant que non faite). */
  readonly dimensionsValidated: { readonly by: string; readonly at: string } | null;
}

export interface Catalog {
  readonly catalogId: string;
  readonly version: string;
  readonly title: string;
  /** Droits d'usage : générique interne ; aucun catalogue fabricant tant que les droits ne sont pas établis (PRD §7). */
  readonly rights: { readonly status: 'internal_generic'; readonly note: string };
  readonly source: string;
  readonly validFrom: string;
  readonly validUntil: string | null;
  readonly variants: readonly CatalogVariant[];
}

export interface QuarantinedEntry {
  readonly index: number;
  readonly variantId: string | null;
  readonly reasons: readonly string[];
}

export interface CatalogValidation {
  readonly catalog: Catalog;
  readonly quarantined: readonly QuarantinedEntry[];
}

const FAMILIES: readonly ModuleFamily[] = ['base', 'wall', 'tall', 'island', 'filler'];
const FRONTS: readonly FrontKind[] = ['door', 'drawers', 'appliance_door', 'open', 'none'];
const ID_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;
const TAG_RE = /^[a-z][a-z_]{0,31}$/;
/** Champs commerciaux interdits (D01, AI-02) : leur présence met l'entrée en quarantaine. */
export const FORBIDDEN_CATALOG_KEYS: readonly string[] = Object.freeze([
  'price', 'priceCents', 'sku', 'ean', 'manufacturerRef', 'discount', 'partnerId', 'saleStatus', 'stock', 'supplier',
]);

const DOOR = 'Largeur de vantail = largeur du module (1 vantail) — géométrie, à valider';
const DOOR2 = 'Largeur de vantail = largeur / 2 (2 vantaux) — géométrie, à valider';
const DRAWER = 'Course de tiroir supposée 500 mm (proposition CTO) — à valider';
/** Course de tiroir supposée (proposition CTO, à valider) : seule source, réutilisée par les compositions génériques. */
export const DRAWER_TRAVEL_MM = 500;
/** Justifications des débattements génériques (mêmes textes que les variantes). */
export const FRONT_BASIS = Object.freeze({ door: DOOR, door2: DOOR2, drawer: DRAWER });
const APPLIANCE = 'Débattement d’appareil inconnu : dépend du modèle choisi (jamais supposé)';
const NONE = 'Sans façade ouvrante';

const v = (
  variantId: string, label: string, family: ModuleFamily, tags: string[],
  w: number, d: number, h: number, elev: number,
  front: CatalogVariant['front'], hasWorktop: boolean,
): CatalogVariant => ({
  variantId, label, family, tags, widthMm: w, depthMm: d, heightMm: h, elevationMm: elev, front, hasWorktop,
  status: 'to_validate', dimensionsValidated: null,
});

const CORNER = 'Angle : partie aveugle de 600 mm (devant laquelle passe la ligne perpendiculaire), porte de 300 mm — proposition CTO, à valider';
const door = (w: number) => ({ kind: 'door' as const, clearanceMm: w, clearanceBasis: DOOR, spanFromMm: 0, spanToMm: w });
const door2 = (w: number) => ({ kind: 'door' as const, clearanceMm: w / 2, clearanceBasis: DOOR2, spanFromMm: 0, spanToMm: w });
const drawers = (w: number) => ({ kind: 'drawers' as const, clearanceMm: DRAWER_TRAVEL_MM, clearanceBasis: DRAWER, spanFromMm: 0, spanToMm: w });
const appliance = (w: number) => ({ kind: 'appliance_door' as const, clearanceMm: null, clearanceBasis: APPLIANCE, spanFromMm: 0, spanToMm: w });
const none = (w: number) => ({ kind: 'none' as const, clearanceMm: null, clearanceBasis: NONE, spanFromMm: 0, spanToMm: w });

/**
 * 22 variantes génériques (PRD CAT-01 : 15–25). Valeurs = PROPOSITION CTO, statut `to_validate`.
 * Repères usuels du métier non sourcés ici : la validation des dimensions appartient à Julien.
 */
export const GENERIC_CATALOG: Catalog = Object.freeze({
  catalogId: 'kitchenos-generic',
  version: '0.1.0',
  title: 'Catalogue générique KitchenOS (bac à sable)',
  rights: { status: 'internal_generic', note: 'Variantes génériques sans marque ni référence fabricant. Aucun catalogue tiers utilisé.' },
  source: 'Proposition CTO L3 (2026-12-08) — dimensions à valider par Julien (PRD CAT-01)',
  validFrom: '2026-12-08',
  validUntil: null,
  variants: [
    v('gen-base-300', 'Meuble bas 30 cm', 'base', ['storage'], 300, 600, 870, 0, door(300), true),
    v('gen-base-400', 'Meuble bas 40 cm', 'base', ['storage'], 400, 600, 870, 0, door(400), true),
    v('gen-base-450', 'Meuble bas 45 cm', 'base', ['storage'], 450, 600, 870, 0, door(450), true),
    v('gen-base-600', 'Meuble bas 60 cm', 'base', ['storage'], 600, 600, 870, 0, door(600), true),
    v('gen-base-600-drawers', 'Meuble bas 60 cm à tiroirs', 'base', ['storage', 'drawers'], 600, 600, 870, 0, drawers(600), true),
    v('gen-base-800', 'Meuble bas 80 cm (2 portes)', 'base', ['storage'], 800, 600, 870, 0, door2(800), true),
    // Angle « fin de mur » : partie aveugle côté x élevé (vers la fin du mur) ; « début de mur » : côté x bas.
    v('gen-base-corner-900-end', 'Meuble bas d’angle 90 cm (angle en fin de mur)', 'base', ['storage', 'corner'], 900, 600, 870, 0, { kind: 'door', clearanceMm: 300, clearanceBasis: CORNER, spanFromMm: 0, spanToMm: 300 }, true),
    v('gen-base-corner-900-start', 'Meuble bas d’angle 90 cm (angle en début de mur)', 'base', ['storage', 'corner'], 900, 600, 870, 0, { kind: 'door', clearanceMm: 300, clearanceBasis: CORNER, spanFromMm: 600, spanToMm: 900 }, true),
    v('gen-sink-600', 'Meuble sous-évier 60 cm', 'base', ['sink'], 600, 600, 870, 0, door2(600), true),
    v('gen-sink-800', 'Meuble sous-évier 80 cm', 'base', ['sink'], 800, 600, 870, 0, door2(800), true),
    v('gen-dishwasher-600', 'Lave-vaisselle intégrable 60 cm', 'base', ['dishwasher', 'appliance'], 600, 600, 870, 0, appliance(600), true),
    v('gen-hob-base-600', 'Meuble bas plaque de cuisson 60 cm', 'base', ['hob', 'drawers'], 600, 600, 870, 0, drawers(600), true),
    v('gen-wall-300', 'Meuble haut 30 cm', 'wall', ['storage'], 300, 350, 720, 1450, door(300), false),
    v('gen-wall-400', 'Meuble haut 40 cm', 'wall', ['storage'], 400, 350, 720, 1450, door(400), false),
    v('gen-wall-600', 'Meuble haut 60 cm', 'wall', ['storage'], 600, 350, 720, 1450, door(600), false),
    v('gen-wall-800', 'Meuble haut 80 cm (2 portes)', 'wall', ['storage'], 800, 350, 720, 1450, door2(800), false),
    v('gen-hood-600', 'Hotte 60 cm (emprise)', 'wall', ['hood', 'appliance'], 600, 350, 400, 1550, none(600), false),
    v('gen-tall-600', 'Colonne rangement 60 cm', 'tall', ['storage'], 600, 600, 2150, 0, door(600), false),
    v('gen-tall-oven-600', 'Colonne four 60 cm', 'tall', ['oven', 'appliance'], 600, 600, 2150, 0, appliance(600), false),
    v('gen-tall-fridge-600', 'Colonne réfrigérateur intégrable 60 cm', 'tall', ['fridge', 'appliance'], 600, 600, 2150, 0, appliance(600), false),
    v('gen-island-1200', 'Îlot 120 × 90 cm', 'island', ['storage', 'island'], 1200, 900, 870, 0, door2(1200), true),
    v('gen-filler-50', 'Fileur 5 cm', 'filler', ['filler'], 50, 600, 870, 0, none(50), false),
  ],
} satisfies Catalog);

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const posInt = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x > 0 && x <= max;

/**
 * Valide un catalogue importé. Les entrées ambiguës (dimension non entière, famille inconnue, identifiant
 * dupliqué, champ commercial…) sont mises en QUARANTAINE avec motifs ; aucune n'est corrigée. O(n).
 */
export function validateCatalog(raw: unknown): CatalogValidation | { readonly error: string } {
  if (!isObj(raw)) return { error: 'catalogue: objet attendu' };
  for (const k of ['catalogId', 'version', 'title', 'source', 'validFrom'] as const) {
    if (typeof raw[k] !== 'string' || (raw[k] as string).length === 0) return { error: `catalogue: ${k} manquant` };
  }
  const rights = raw['rights'];
  if (!isObj(rights) || rights['status'] !== 'internal_generic') return { error: 'catalogue: droits non établis (seul « internal_generic » est accepté en L3)' };
  if (!Array.isArray(raw['variants'])) return { error: 'catalogue: variants attendu' };
  const seen = new Map<string, number>();
  const accepted: CatalogVariant[] = [];
  const quarantined: QuarantinedEntry[] = [];
  (raw['variants'] as unknown[]).forEach((e, index) => {
    const reasons: string[] = [];
    if (!isObj(e)) {
      quarantined.push({ index, variantId: null, reasons: ['entrée non objet'] });
      return;
    }
    const id = typeof e['variantId'] === 'string' ? e['variantId'] : null;
    if (id === null || !ID_RE.test(id)) reasons.push('identifiant absent ou invalide');
    else if (seen.has(id)) reasons.push(`identifiant dupliqué (entrée ${seen.get(id)})`);
    for (const k of FORBIDDEN_CATALOG_KEYS) if (k in e) reasons.push(`champ commercial interdit : ${k}`);
    if (typeof e['label'] !== 'string' || e['label'].length === 0) reasons.push('libellé absent');
    if (!FAMILIES.includes(e['family'] as ModuleFamily)) reasons.push('famille inconnue');
    const tags = e['tags'];
    if (!Array.isArray(tags) || tags.length > 8 || !tags.every((t) => typeof t === 'string' && TAG_RE.test(t))) reasons.push('étiquettes invalides');
    for (const k of ['widthMm', 'depthMm', 'heightMm'] as const) if (!posInt(e[k], 10_000)) reasons.push(`${k} : entier mm > 0 attendu`);
    if (!(typeof e['elevationMm'] === 'number' && Number.isInteger(e['elevationMm']) && e['elevationMm'] >= 0)) reasons.push('elevationMm : entier mm ≥ 0 attendu');
    const f = e['front'];
    if (!isObj(f) || !FRONTS.includes(f['kind'] as FrontKind)) reasons.push('façade invalide');
    else {
      const c = f['clearanceMm'];
      if (!(c === null || (typeof c === 'number' && Number.isInteger(c) && c >= 0 && c <= 2000))) reasons.push('débattement : entier mm ou null (inconnu) attendu');
      if (typeof f['clearanceBasis'] !== 'string' || f['clearanceBasis'].length === 0) reasons.push('débattement : justification absente');
      const from = f['spanFromMm'];
      const to = f['spanToMm'];
      if (!Number.isInteger(from) || !Number.isInteger(to) || (from as number) < 0 || (to as number) <= (from as number) || (typeof e['widthMm'] === 'number' && (to as number) > e['widthMm'])) {
        reasons.push('partie ouvrante [from ; to] invalide');
      }
    }
    if (typeof e['hasWorktop'] !== 'boolean') reasons.push('hasWorktop booléen attendu');
    if (e['status'] !== 'to_validate' && e['status'] !== 'validated') reasons.push('statut inconnu');
    if (e['status'] === 'validated' && !isObj(e['dimensionsValidated'])) reasons.push('statut « validated » sans trace de validation');
    if (id !== null && !seen.has(id)) seen.set(id, index);
    if (reasons.length) quarantined.push({ index, variantId: id, reasons });
    else accepted.push(e as unknown as CatalogVariant);
  });
  const catalog: Catalog = {
    catalogId: raw['catalogId'] as string,
    version: raw['version'] as string,
    title: raw['title'] as string,
    rights: rights as Catalog['rights'],
    source: raw['source'] as string,
    validFrom: raw['validFrom'] as string,
    validUntil: typeof raw['validUntil'] === 'string' ? raw['validUntil'] : null,
    variants: accepted,
  };
  return { catalog, quarantined };
}

/** Recherche exacte (catalogue, version, variante). Une référence absente renvoie null : jamais inventée (T11). */
export function findVariant(catalog: Catalog, ref: CatalogRef): CatalogVariant | null {
  if (ref.catalogId !== catalog.catalogId || ref.catalogVersion !== catalog.version) return null;
  return catalog.variants.find((x) => x.variantId === ref.variantId) ?? null;
}

export const variantById = (catalog: Catalog, variantId: string): CatalogVariant | null =>
  catalog.variants.find((x) => x.variantId === variantId) ?? null;

export const refOf = (catalog: Catalog, variant: CatalogVariant): CatalogRef => ({
  catalogId: catalog.catalogId, catalogVersion: catalog.version, variantId: variant.variantId,
});

/** Dimensions identiques à la variante ? (sinon : module modifié → à valider). */
export function matchesVariant(m: Pick<PlacedModule, 'widthMm' | 'depthMm' | 'heightMm' | 'elevationMm'>, variant: CatalogVariant): boolean {
  return m.widthMm === variant.widthMm && m.depthMm === variant.depthMm && m.heightMm === variant.heightMm && m.elevationMm === variant.elevationMm;
}

/**
 * Instancie un module à partir d'une variante. Provenance `catalog_generic` (ou `assistant_proposal` si accepté
 * depuis une proposition). Débattement inconnu → `unknown('not_measured')`, jamais 0.
 */
export function moduleFromVariant(args: {
  catalog: Catalog;
  variant: CatalogVariant;
  id: string;
  at: string;
  placement: { readonly xMm: number; readonly yMm: number; readonly rotationDeg: number };
  origin?: 'catalog_generic' | 'assistant_proposal';
  proposalRef?: string;
}): PlacedModule {
  const { catalog, variant } = args;
  const ref = `${catalog.catalogId}@${catalog.version}#${variant.variantId}`;
  const prov: Provenance = provenance({
    sourceType: args.origin ?? 'catalog_generic',
    sourceRef: args.proposalRef ? `${args.proposalRef}|${ref}` : ref,
    enteredBy: 'client',
    enteredAt: args.at,
  });
  const clearanceProv = provenance({ sourceType: 'catalog_generic', sourceRef: ref, enteredBy: 'system', enteredAt: args.at });
  return {
    id: args.id,
    label: variant.label,
    catalogRef: refOf(catalog, variant),
    family: variant.family,
    tags: [...variant.tags],
    widthMm: variant.widthMm,
    depthMm: variant.depthMm,
    heightMm: variant.heightMm,
    elevationMm: variant.elevationMm,
    xMm: args.placement.xMm,
    yMm: args.placement.yMm,
    rotationDeg: args.placement.rotationDeg,
    front: {
      kind: variant.front.kind,
      clearanceMm: variant.front.clearanceMm === null ? unknown('not_measured', clearanceProv) : known(variant.front.clearanceMm, clearanceProv),
      spanFromMm: variant.front.spanFromMm,
      spanToMm: variant.front.spanToMm,
    },
    hasWorktop: variant.hasWorktop,
    state: 'projected',
    mobility: 'movable',
    provenance: prov,
  };
}

export * from './universal';
export * from './compositions';
