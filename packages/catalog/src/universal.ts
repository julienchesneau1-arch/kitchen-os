/**
 * Catalogue universel multimarque (R9) — modèle fonctionnel indépendant des fabricants, passe P1.
 *
 * Invariants (Masterbrief R11, catalogue R9) :
 * - Fonction ≠ fabricant : une famille universelle décrit ce que fait le meuble, une variante fabricant décrit une offre documentée.
 * - Provenance PAR CHAMP ; inconnue = null (jamais 0) ; ambiguïté conservée avec ses candidats, jamais tranchée en silence.
 * - Hauteur de caisson, de façade, de socle et de pose sont distinctes ; aucune cote n'est déduite d'un code de référence.
 * - Une référence de famille ou de motif n'est jamais un SKU ; aucune référence n'est fabriquée par concaténation.
 * - Prix toujours null ; droits UNKNOWN tant qu'aucune autorisation n'est établie ; aucune commande automatique.
 * - Conversion de marque = nouvelle révision PROPOSÉE + différences ; l'original n'est jamais modifié ; conversion incomplète = devis non qualifié.
 * Aucun profil fabricant n'est livré dans ce module : les tests utilisent des profils SYNTHETIC.
 */
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import type { Catalog, CatalogVariant } from './index';
import { variantById } from './index';

/* --------------------------------- Familles fonctionnelles --------------------------------- */

export type FamilyRole = 'base' | 'corner_base' | 'wall' | 'tall' | 'island' | 'filler' | 'hood';
export type ApplianceRole = 'sink' | 'dishwasher' | 'hob' | 'oven' | 'fridge' | 'hood';
export type OpeningType = 'hinged' | 'drawers' | 'mixed' | 'appliance' | 'none';

export interface FamilyComposition {
  readonly doorCount: number | null;
  readonly visibleDrawerCount: number | null;
  readonly visiblePulloutCount: number | null;
  readonly internalDrawerCount: number | null;
  readonly shelves: number | null;
}

export interface UniversalFamily {
  /** Identifiant fonctionnel (sans largeur) : deux variantes de même fonction partagent ce code. */
  readonly familyId: string;
  readonly role: FamilyRole;
  readonly composition: FamilyComposition | null;
  readonly applianceRole: ApplianceRole | null;
  readonly openingType: OpeningType | null;
  readonly nominalWidthMm: number | null;
}

const APPLIANCES: readonly ApplianceRole[] = ['sink', 'dishwasher', 'hob', 'oven', 'fridge', 'hood'];

/** Correspondance d'une variante générique vers sa famille fonctionnelle, dérivée de ses seules données. O(1). */
export function familyOfGeneric(v: CatalogVariant): UniversalFamily {
  const appliance = APPLIANCES.find((a) => v.tags.includes(a)) ?? null;
  const corner = v.tags.includes('corner');
  const role: FamilyRole = corner ? 'corner_base' : appliance === 'hood' ? 'hood' : v.family;
  const span = v.front.spanToMm - v.front.spanFromMm;
  const c = v.front.clearanceMm;
  const doors = v.front.kind !== 'door' || c === null ? 0 : Math.abs(c - span) <= 1 ? 1 : Math.abs(2 * c - span) <= 1 ? 2 : null;
  const openingType: OpeningType = v.front.kind === 'door' ? 'hinged' : v.front.kind === 'drawers' ? 'drawers' : v.front.kind === 'appliance_door' ? 'appliance' : 'none';
  // Tiroirs génériques : nombre non documenté → null (jamais supposé).
  const composition: FamilyComposition = {
    doorCount: doors,
    visibleDrawerCount: v.front.kind === 'drawers' ? null : 0,
    visiblePulloutCount: v.front.kind === 'drawers' ? null : 0,
    internalDrawerCount: null,
    shelves: null,
  };
  const fn = appliance ?? (v.front.kind === 'drawers' ? 'drawers' : doors === null ? 'door' : `${doors}door`);
  return { familyId: `${role}.${fn}`, role, composition, applianceRole: appliance, openingType, nominalWidthMm: v.widthMm };
}

/* ---------------------------------- Variantes fabricant ---------------------------------- */

export type FieldStatus = 'documented' | 'ambiguous' | 'unknown';

/** Valeur documentée avec sa source ; ambiguë = plusieurs candidats sourcés, valeur null tant qu'un humain n'a pas tranché. */
export interface Sourced<T> {
  readonly value: T | null;
  readonly status: FieldStatus;
  readonly candidates: readonly { readonly value: T; readonly source: string }[];
  readonly source: string | null;
}
export const documented = <T>(value: T, source: string): Sourced<T> => ({ value, status: 'documented', candidates: [{ value, source }], source });
export const ambiguous = <T>(...candidates: { value: T; source: string }[]): Sourced<T> => ({ value: null, status: 'ambiguous', candidates, source: null });
export const unknownField = <T>(): Sourced<T> => ({ value: null, status: 'unknown', candidates: [], source: null });

export interface HeightProfile {
  readonly carcassMm: Sourced<number>;
  readonly frontMm: Sourced<number>;
  readonly plinthMm: Sourced<number>;
  readonly installedMm: Sourced<number>;
}

/** Plan d'angle sur deux axes : sans lui, aucun meuble d'angle n'est qualifiable (R9-CAT04). */
export interface CornerPlan {
  readonly axisAMm: number;
  readonly axisBMm: number;
  readonly doorWidthMm: number;
  readonly orientation: 'left' | 'right';
  readonly blindMm: number;
  readonly fillerMm: number | null;
}

export type SideFinish = 'not_exposed' | 'integrated_decor' | 'visible_side_option' | 'end_panel' | 'UNKNOWN';
export interface SurfaceSpec {
  readonly visibleLeft: SideFinish;
  readonly visibleRight: SideFinish;
  readonly exposedBack: SideFinish;
}

export type ManufacturerVariantStatus = 'SILVER' | 'QUARANTINE' | 'GOLD';
export type ReferenceKind = 'exact' | 'family' | 'pattern';

export interface ManufacturerVariant {
  /** Clé interne opaque ; jamais présentée comme référence de commande. */
  readonly key: string;
  readonly manufacturer: string;
  readonly market: string;
  readonly collection: string;
  /** Système de hauteurs (ex. standard / grand format) : jamais mélangé automatiquement. */
  readonly system: string;
  readonly reference: string;
  readonly referenceKind: ReferenceKind;
  readonly familyId: string;
  readonly supportedWidthsMm: readonly number[];
  readonly heights: HeightProfile;
  readonly bodyDepthMm: Sourced<number>;
  readonly corner: CornerPlan | null;
  readonly surfaces: SurfaceSpec;
  readonly status: ManufacturerVariantStatus;
  readonly price: null;
  readonly rights: 'UNKNOWN';
}

export interface ManufacturerProfile {
  readonly profileId: string;
  readonly manufacturer: string;
  readonly market: string;
  readonly variants: readonly ManufacturerVariant[];
}

/** Statut d'une variante : ambiguïté ou contradiction → QUARANTINE ; GOLD exige une référence exacte et des droits établis (jamais ici). */
export function variantStatus(v: Omit<ManufacturerVariant, 'status'>): ManufacturerVariantStatus {
  const fields = [v.heights.carcassMm, v.heights.frontMm, v.heights.plinthMm, v.heights.installedMm, v.bodyDepthMm];
  if (fields.some((f) => f.status === 'ambiguous')) return 'QUARANTINE';
  return 'SILVER';
}

/* ------------------------------------- Correspondance ------------------------------------- */

export type MappingKind = 'exact_function' | 'approximate_function' | 'unsupported' | 'unknown';

export interface MappingDelta {
  readonly field: 'carcassMm' | 'frontMm' | 'plinthMm' | 'installedMm' | 'bodyDepthMm';
  readonly fromMm: number | null;
  readonly toMm: number | null;
}

export interface MappingResult {
  readonly kind: MappingKind;
  readonly target: ManufacturerVariant | null;
  /** Référence cible telle que documentée (famille / motif ≠ SKU) ; null si aucune cible. */
  readonly reference: { readonly value: string; readonly kind: ReferenceKind; readonly orderable: false } | null;
  readonly deltas: readonly MappingDelta[];
  readonly limitations: readonly string[];
}

const HEIGHT_FIELDS = ['carcassMm', 'frontMm', 'plinthMm', 'installedMm'] as const;

/**
 * Correspondance fonctionnelle d'une variante (famille + largeur) vers un profil cible, dans un système donné.
 * - Aucune variante de même fonction → unsupported ; largeur hors liste → unsupported (jamais d'arrondi).
 * - Système non précisé alors que le profil en a plusieurs → unknown (pas de mélange automatique).
 * - Champ ambigu ou inconnu, ou angle sans plan à deux axes → unknown, candidats conservés.
 * - Écart de cote → approximate_function avec écarts ; sinon exact_function.
 * O(v) avec v variantes du profil.
 */
export function mapVariant(
  source: { readonly familyId: string; readonly widthMm: number; readonly heights?: HeightProfile; readonly bodyDepthMm?: Sourced<number> },
  profile: ManufacturerProfile,
  system: string | null,
): MappingResult {
  const none = (kind: MappingKind, why: string): MappingResult => ({ kind, target: null, reference: null, deltas: [], limitations: [why] });
  const sameFunction = profile.variants.filter((v) => v.familyId === source.familyId);
  if (sameFunction.length === 0) return none('unsupported', `Aucune variante ${profile.profileId} de fonction ${source.familyId}.`);
  const systems = [...new Set(sameFunction.map((v) => v.system))].sort();
  if (system === null && systems.length > 1) return none('unknown', `Système à choisir parmi ${systems.join(' / ')} : aucun mélange automatique.`);
  const inSystem = sameFunction.filter((v) => system === null || v.system === system);
  if (inSystem.length === 0) return none('unsupported', `Fonction ${source.familyId} absente du système ${system}.`);
  const target = inSystem.find((v) => v.supportedWidthsMm.includes(source.widthMm));
  if (!target) return none('unsupported', `Largeur ${source.widthMm} mm hors de la liste documentée (${[...new Set(inSystem.flatMap((v) => v.supportedWidthsMm))].sort((a, b) => a - b).join(', ')} mm) : aucun arrondi.`);
  const limitations: string[] = [];
  let kind: MappingKind = 'exact_function';
  const deltas: MappingDelta[] = [];
  const compare = (field: MappingDelta['field'], from: Sourced<number> | undefined, to: Sourced<number>) => {
    if (to.status !== 'documented') {
      kind = 'unknown';
      limitations.push(to.status === 'ambiguous'
        ? `${field} cible ambiguë (${to.candidates.map((c) => `${c.value} mm — ${c.source}`).join(' ; ')}) : à trancher par un humain.`
        : `${field} cible non documenté.`);
      return;
    }
    if (from === undefined) return;
    if (from.status !== 'documented') { kind = 'unknown'; limitations.push(`${field} source ${from.status === 'ambiguous' ? 'ambiguë' : 'inconnue'}.`); return; }
    if (from.value !== to.value) {
      deltas.push({ field, fromMm: from.value, toMm: to.value });
      if (kind === 'exact_function') kind = 'approximate_function';
    }
  };
  for (const f of HEIGHT_FIELDS) compare(f, source.heights?.[f], target.heights[f]);
  compare('bodyDepthMm', source.bodyDepthMm, target.bodyDepthMm);
  if (target.familyId.startsWith('corner_base.') && target.corner === null) {
    kind = 'unknown';
    limitations.push('Meuble d’angle sans plan à deux axes (largeur de porte ≠ encombrement) : qualification bloquée.');
  }
  if (target.referenceKind !== 'exact') limitations.push(`Référence de ${target.referenceKind === 'family' ? 'famille' : 'motif'} : ce n’est pas une référence de commande.`);
  return { kind, target, reference: { value: target.reference, kind: target.referenceKind, orderable: false }, deltas, limitations };
}

/* ------------------------------------ Conversion de marque ------------------------------------ */

export interface ConversionLine {
  readonly moduleId: string;
  readonly familyId: string | null;
  readonly mapping: MappingResult;
}

export interface BrandConversion {
  /** Contenu PROPOSÉ (copie) : l'original n'est jamais modifié. */
  readonly proposed: ProjectContent;
  readonly lines: readonly ConversionLine[];
  readonly changes: readonly { readonly moduleId: string; readonly field: 'heightMm' | 'depthMm'; readonly from: number; readonly to: number }[];
  /** Conversion complète et sans inconnue → toujours « non contractuel » (tarif absent) ; sinon non qualifiée. */
  readonly quote: 'non_qualifie' | 'non_contractuel';
  readonly price: null;
}

/**
 * Proposition de conversion vers un profil : chaque module générique est rapproché par fonction + largeur.
 * Seules les cotes DOCUMENTÉES de la cible sont reportées (hauteur posée, profondeur de caisson) ; rien n'est déduit d'un code.
 * O(n × v).
 */
export function convertBrand(content: ProjectContent, catalog: Catalog, profile: ManufacturerProfile, system: string | null): BrandConversion {
  const lines: ConversionLine[] = [];
  const changes: BrandConversion['changes'][number][] = [];
  const modules: PlacedModule[] = content.layout.modules.map((m) => {
    const v = m.catalogRef ? variantById(catalog, m.catalogRef.variantId) : null;
    if (!v) {
      lines.push({ moduleId: m.id, familyId: null, mapping: { kind: 'unknown', target: null, reference: null, deltas: [], limitations: ['Variante source absente du catalogue.'] } });
      return m;
    }
    const fam = familyOfGeneric(v);
    const mapping = mapVariant({ familyId: fam.familyId, widthMm: m.widthMm }, profile, system);
    lines.push({ moduleId: m.id, familyId: fam.familyId, mapping });
    if (!mapping.target || mapping.kind === 'unknown' || mapping.kind === 'unsupported') return m;
    let next = m;
    const h = mapping.target.heights.installedMm.value;
    const d = mapping.target.bodyDepthMm.value;
    if (h !== null && h !== m.heightMm) { changes.push({ moduleId: m.id, field: 'heightMm', from: m.heightMm, to: h }); next = { ...next, heightMm: h }; }
    if (d !== null && d !== m.depthMm) { changes.push({ moduleId: m.id, field: 'depthMm', from: m.depthMm, to: d }); next = { ...next, depthMm: d }; }
    return next;
  });
  const complete = lines.every((l) => l.mapping.kind === 'exact_function' || l.mapping.kind === 'approximate_function');
  return {
    proposed: { ...content, layout: { ...content.layout, modules } },
    lines,
    changes,
    quote: complete ? 'non_contractuel' : 'non_qualifie',
    price: null,
  };
}

/* ---------------------------------- Faces visibles et joues ---------------------------------- */

export type Side = 'left' | 'right' | 'back';

/** Joue = objet géométrique ET ligne de nomenclature ; prix toujours null. */
export interface Panel {
  readonly panelId: string;
  readonly moduleId: string;
  readonly side: Side;
  readonly thicknessMm: number;
  readonly heightMm: number;
  readonly depthMm: number;
  /** Joue rapportée à l'extérieur : la largeur hors tout augmente de l'épaisseur. */
  readonly external: boolean;
  readonly bom: { readonly kind: 'end_panel'; readonly quantity: 1; readonly price: null };
}

/**
 * Joues proposées pour les côtés exposés CONFIRMÉS par un humain (détection par voisinage = suggestion seulement).
 * Une même face confirmée plusieurs fois ne compte qu'une joue ; « décor intégré » n'ajoute aucune joue ni aucune largeur.
 * O(k).
 */
export function panelsFor(
  m: Pick<PlacedModule, 'id' | 'heightMm' | 'depthMm' | 'widthMm'>,
  confirmed: readonly { readonly side: Side; readonly finish: SideFinish }[],
  thicknessMm: number,
): { readonly panels: readonly Panel[]; readonly overallWidthMm: number; readonly unresolved: readonly Side[] } {
  const seen = new Map<Side, SideFinish>();
  for (const c of confirmed) if (!seen.has(c.side)) seen.set(c.side, c.finish);
  const panels: Panel[] = [];
  const unresolved: Side[] = [];
  for (const [side, finish] of seen) {
    if (finish === 'UNKNOWN') unresolved.push(side);
    if (finish !== 'end_panel') continue;
    panels.push({
      panelId: `${m.id}:${side}`, moduleId: m.id, side, thicknessMm, heightMm: m.heightMm,
      depthMm: side === 'back' ? m.widthMm : m.depthMm, external: side !== 'back',
      bom: { kind: 'end_panel', quantity: 1, price: null },
    });
  }
  const sidePanels = panels.filter((p) => p.side !== 'back').length;
  return { panels, overallWidthMm: m.widthMm + sidePanels * thicknessMm, unresolved };
}
