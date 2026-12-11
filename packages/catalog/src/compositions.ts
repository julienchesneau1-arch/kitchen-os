/**
 * Compositions GÉNÉRIQUES de façades (D-R11-52, Julien 11/12) : choisies par le particulier pour se projeter,
 * jamais une référence certifiée ; la validation finale reste au professionnel, dans son catalogue.
 *
 * - Les rangées (tiroirs, coulissants, portes) sont la seule donnée : `kind` et `clearanceMm` de la façade en sont
 *   DÉRIVÉS (mêmes conventions que les variantes : vantail = portée / vantaux, course de tiroir `DRAWER_TRAVEL_MM`).
 * - Proportions d'affichage non documentées : poids H-44 (tiroir 1, coulissant 2, portes 3), toujours dites génériques.
 * - Compatibilité famille × largeur : proposition CTO H-46, remplaçable par BR-FRONT-COMPOSITION (jamais validée ici).
 * - Une combinaison incompatible est refusée avec un motif : jamais ajustée en silence.
 */
import type { BusinessRuleConfig, CompositionId, CompositionRow, CompositionRowKind, FrontSpec, HandleSystem, IsoDateTime, PlacedModule, RuleUse } from '@kitchenos/domain';
import { COMPOSITION_IDS, COMPOSITION_ROWS, DEFAULT_BUSINESS_RULES, known, provenance, useRule } from '@kitchenos/domain';
import { DRAWER_TRAVEL_MM, FRONT_BASIS } from './index';

export type RowKind = CompositionRowKind;

export interface GenericComposition {
  readonly id: CompositionId;
  /** Libellé destiné au particulier. */
  readonly label: string;
  /** Rangées de haut en bas. */
  readonly rows: readonly CompositionRow[];
}

/** Poids d'affichage des rangées (H-44) : proportions génériques, jamais des cotes. */
export const ROW_WEIGHT: Readonly<Record<RowKind, number>> = Object.freeze({ drawer: 1, pullout: 2, door: 3 });
export const GENERIC_PROPORTIONS_NOTE = 'Proportions génériques (non documentées) : composition à valider par votre concepteur dans son catalogue';

const LABEL: Readonly<Record<CompositionId, string>> = {
  door1: '1 porte', door2: '2 portes', drawer1_door1: '1 tiroir + 1 porte', drawer1_door2: '1 tiroir + 2 portes',
  pullout2: '2 coulissants', drawer1_pullout2: '1 tiroir + 2 coulissants', drawer3: '3 tiroirs', drawer4: '4 tiroirs',
};

/** Table ordonnée (ordre d'affichage) : rangées issues de `COMPOSITION_ROWS` (domaine), libellés pour le particulier. */
export const GENERIC_COMPOSITIONS: readonly GenericComposition[] = Object.freeze(
  COMPOSITION_IDS.map((id) => Object.freeze({ id, label: LABEL[id], rows: COMPOSITION_ROWS[id] })),
);

const BY_ID = new Map(GENERIC_COMPOSITIONS.map((x) => [x.id, x]));
export const compositionById = (id: CompositionId): GenericComposition => BY_ID.get(id)!;
export const isCompositionId = (x: unknown): x is CompositionId => typeof x === 'string' && (COMPOSITION_IDS as readonly string[]).includes(x);

/** Politique de compatibilité (valeur de BR-FRONT-COMPOSITION). */
export interface CompositionPolicy {
  /** Largeur de vantail admise [min ; max] (mm). */
  readonly doorLeafMinMm: number;
  readonly doorLeafMaxMm: number;
}

/**
 * Proposition CTO H-46, NON VALIDÉE : bornes de vantail = extrêmes déjà présents dans le catalogue générique
 * (vantail le plus étroit 300 mm, le plus large 600 mm). Aucune borne de largeur pour les tiroirs (non sourcée).
 */
export const CTO_COMPOSITION_POLICY: CompositionPolicy = Object.freeze({ doorLeafMinMm: 300, doorLeafMaxMm: 600 });

export interface PolicyUse {
  readonly policy: CompositionPolicy;
  /** Libellé toujours affiché : proposition CTO ou état de BR-FRONT-COMPOSITION. */
  readonly label: string;
  readonly rule: RuleUse<CompositionPolicy>;
}

export function compositionPolicy(rules: BusinessRuleConfig = DEFAULT_BUSINESS_RULES): PolicyUse {
  const rule = useRule<CompositionPolicy>(rules, 'BR-FRONT-COMPOSITION');
  return rule.value
    ? { policy: rule.value, label: rule.label, rule }
    : { policy: CTO_COMPOSITION_POLICY, label: `Proposition CTO H-46 (vantail ${CTO_COMPOSITION_POLICY.doorLeafMinMm}–${CTO_COMPOSITION_POLICY.doorLeafMaxMm} mm) — ${rule.label}`, rule };
}

const LOCKED_TAGS = ['corner', 'appliance', 'filler', 'hood', 'dishwasher', 'oven', 'fridge'];

/** Le module accepte-t-il une composition générique ? Motif sinon. O(étiquettes). */
export function compositionTarget(m: Pick<PlacedModule, 'family' | 'tags' | 'front' | 'widthMm'>): { readonly ok: true; readonly doorsOnly: boolean } | { readonly ok: false; readonly reason: string } {
  if (m.family === 'filler') return { ok: false, reason: 'Fileur : sans façade ouvrante.' };
  const locked = m.tags.find((t) => LOCKED_TAGS.includes(t));
  if (locked) return { ok: false, reason: `Élément « ${locked} » : façade définie par l’appareil ou l’angle, composition non modifiable ici.` };
  if (m.front.kind !== 'door' && m.front.kind !== 'drawers') return { ok: false, reason: 'Façade sans ouverture configurable.' };
  if (m.front.spanFromMm !== 0 || m.front.spanToMm !== m.widthMm) return { ok: false, reason: 'Partie ouvrante partielle : composition à définir avec votre concepteur.' };
  const doorsOnly = m.family === 'wall' || m.family === 'tall' || m.tags.includes('sink');
  return { ok: true, doorsOnly };
}

export type CompositionCheck = { readonly id: CompositionId; readonly ok: true } | { readonly id: CompositionId; readonly ok: false; readonly reason: string };

/** Vérifie une composition pour un module (famille, largeur de vantail). O(rangées). */
export function checkComposition(m: Pick<PlacedModule, 'family' | 'tags' | 'front' | 'widthMm'>, id: CompositionId, policy: CompositionPolicy): CompositionCheck {
  const t = compositionTarget(m);
  if (!t.ok) return { id, ok: false, reason: t.reason };
  const comp = compositionById(id);
  if (t.doorsOnly && comp.rows.some((r) => r.kind !== 'door')) {
    return { id, ok: false, reason: m.family === 'wall' ? 'Meuble haut : portes seulement.' : m.family === 'tall' ? 'Colonne : portes seulement.' : 'Sous-évier : portes seulement (canalisations).' };
  }
  for (const r of comp.rows) {
    if (r.kind !== 'door') continue;
    const leaf = m.widthMm / r.leaves;
    if (leaf < policy.doorLeafMinMm || leaf > policy.doorLeafMaxMm) {
      return { id, ok: false, reason: `Vantail de ${Math.round(leaf)} mm hors de la plage proposée ${policy.doorLeafMinMm}–${policy.doorLeafMaxMm} mm.` };
    }
  }
  return { id, ok: true };
}

/** Toutes les compositions avec leur verdict pour ce module (ordre de la table). O(compositions × rangées). */
export const compositionsFor = (m: Pick<PlacedModule, 'family' | 'tags' | 'front' | 'widthMm'>, policy: CompositionPolicy): readonly CompositionCheck[] =>
  GENERIC_COMPOSITIONS.map((x) => checkComposition(m, x.id, policy));

/**
 * Façade dérivée d'une composition : la rangée de portes fixe le débattement (vantail), sinon la course de tiroir.
 * Une composition mixte reste `door` ; R-LAY-007 ajoute alors le rectangle des tiroirs (union).
 */
export function frontFromComposition(m: Pick<PlacedModule, 'widthMm' | 'front'>, id: CompositionId, at: IsoDateTime): FrontSpec {
  const comp = compositionById(id);
  const doorRow = comp.rows.find((r) => r.kind === 'door');
  const span = m.front.spanToMm - m.front.spanFromMm;
  const ref = `kitchenos-generic composition ${id}`;
  const prov = provenance({ sourceType: 'catalog_generic', sourceRef: `${ref} — ${doorRow ? (doorRow.leaves === 2 ? FRONT_BASIS.door2 : FRONT_BASIS.door) : FRONT_BASIS.drawer}`, enteredBy: 'system', enteredAt: at });
  return {
    kind: doorRow ? 'door' : 'drawers',
    // Largeur impaire à 2 vantaux : arrondi au mm SUPÉRIEUR (débattement conservatif, écart ≤ 1 mm toléré par R-LAY-007).
    clearanceMm: known(doorRow ? Math.ceil(span / doorRow.leaves) : DRAWER_TRAVEL_MM, prov),
    spanFromMm: m.front.spanFromMm,
    spanToMm: m.front.spanToMm,
    composition: { id, source: 'user_generic' },
  };
}

/** Rangées d'une façade composée qui contiennent des tiroirs ou coulissants (union R-LAY-007). */
export const hasDrawerRows = (id: CompositionId): boolean => compositionById(id).rows.some((r) => r.kind !== 'door');

/** Libellés FR des systèmes de prise génériques (D-R11-54) : intention de l'utilisateur, jamais une référence. */
export const HANDLE_SYSTEM_LABELS: Readonly<Record<HandleSystem, string>> = Object.freeze({
  bar: 'Barre',
  knob: 'Bouton',
  profile: 'Profil',
  push: 'Sans poignée apparente',
  gorge: 'Gorge',
});
/** Mention de sortie (nomenclature W0, PDF) : composition générique, jamais une référence certifiée. */
export const GENERIC_TO_VALIDATE = 'générique, à valider';
