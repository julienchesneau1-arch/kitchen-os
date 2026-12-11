/**
 * Registre des règles métier NON ENCORE TRANCHÉES (instruction de Julien du 10/12, D-R11-19).
 *
 * Invariants :
 * - Chaque règle naît `NOT_VALIDATED`, valeur `null` ; seule une validation datée, sourcée et attribuée à Julien la
 *   fait passer `VALIDATED` (aucun appel de validation dans le code produit : la décision vient d'un ADR).
 * - Une valeur peut être CONFIGURÉE pour explorer (démo, test) sans être validée : tout résultat qui en dépend porte
 *   l'état de la règle ; une règle non validée ne produit jamais un verdict qualifié (PASS, devis contractuel).
 * - Aucune règle n'est inventée : chaque entrée cite la question ouverte qui la motive (R9 QUESTIONS_METIER, Q-R11-*).
 * - Une règle inconnue ne bloque que ce qui en dépend : le reste du produit progresse.
 */

export type BusinessRuleId =
  | 'BR-DIM-USAGE'
  | 'BR-SIDE-FINISH'
  | 'BR-FILLER'
  | 'BR-CORNER-PLAN'
  | 'BR-HEIGHTS-PLINTH'
  | 'BR-DEPTH-660'
  | 'BR-WORKTOP'
  | 'BR-PRICING'
  | 'BR-FRONT-COMPOSITION';

export type BusinessRuleStatus = 'NOT_VALIDATED' | 'VALIDATED';

/** Valeur de BR-DIM-USAGE : pour un usage, la désignation documentée à retenir parmi des cotes coexistantes. */
export type DimensionUsage = 'layout' | 'bom' | 'display';
export type DimensionUsageValue = Readonly<Partial<Record<DimensionUsage, string>>>;

export interface BusinessRule {
  readonly id: BusinessRuleId;
  /** Question posée à Julien, telle qu'elle reste ouverte. */
  readonly question: string;
  /** Origine de la question (aucune règle inventée). */
  readonly refs: readonly string[];
  /** Exigences dont le verdict dépend de la règle. */
  readonly affects: readonly string[];
  readonly owner: 'Julien';
  readonly status: BusinessRuleStatus;
  /** Valeur configurée (exploration) ou validée ; null = non configurée. */
  readonly value: unknown;
  readonly validatedBy: string | null;
  readonly validatedAt: string | null;
  readonly decisionRef: string | null;
}

const open = (id: BusinessRuleId, question: string, refs: readonly string[], affects: readonly string[]): BusinessRule =>
  Object.freeze({ id, question, refs: Object.freeze([...refs]), affects: Object.freeze([...affects]), owner: 'Julien', status: 'NOT_VALIDATED', value: null, validatedBy: null, validatedAt: null, decisionRef: null });

export type BusinessRuleConfig = Readonly<Record<BusinessRuleId, BusinessRule>>;

export const DEFAULT_BUSINESS_RULES: BusinessRuleConfig = Object.freeze({
  'BR-DIM-USAGE': open('BR-DIM-USAGE', 'Quand plusieurs cotes documentées coexistent pour une même variante (ex. cote nominale et cote de dessin), laquelle sert à l’implantation, à la nomenclature et à l’affichage ?', ['R9 QUESTIONS_METIER Q1', 'Q-R11-01', 'Julien 10/12 : cotes coexistantes à distinguer'], ['R9-CAT06']),
  'BR-SIDE-FINISH': open('BR-SIDE-FINISH', 'Quels décors ont un côté intégré ; quand choisir un côté visible ou une joue ; épaisseur et débord selon la pose ?', ['R9 QUESTIONS_METIER Q2'], ['R9-CAT02', 'R9-CAT03']),
  'BR-FILLER': open('BR-FILLER', 'Fileur contre mur : règle selon charnière, poignée, coulissant, angle et profondeur ?', ['R9 QUESTIONS_METIER Q3', 'Q-R11-02'], ['V9-S18']),
  'BR-CORNER-PLAN': open('BR-CORNER-PLAN', 'Meuble d’angle : largeur de porte, encombrement, compensation et sens selon la référence ?', ['R9 QUESTIONS_METIER Q4'], ['R9-CAT04', 'V9-S12']),
  'BR-HEIGHTS-PLINTH': open('BR-HEIGHTS-PLINTH', 'Hauteurs préférées et plinthes selon le fabricant ; alignement des plans, niches et gorges ?', ['R9 QUESTIONS_METIER Q5'], ['R9-CAT01']),
  'BR-DEPTH-660': open('BR-DEPTH-660', 'Disponibilité de la profondeur 660 par référence ; largeurs spéciales ?', ['R9 QUESTIONS_METIER Q6'], ['R9-CAT07']),
  'BR-WORKTOP': open('BR-WORKTOP', 'Plan de travail en L / U : règles de coupe, de jonction et de retour ?', ['Q-R11-02'], ['V9-S20']),
  'BR-PRICING': open('BR-PRICING', 'Tarifs autorisés et droits d’usage des catalogues ?', ['R9 QUESTIONS_METIER Q7', 'Q-R11-02'], ['V9-S21', 'R9-CAT10']),
  'BR-FRONT-COMPOSITION': open('BR-FRONT-COMPOSITION', 'Compositions génériques de façades à proposer au particulier par famille et largeur (vantail mini / maxi, tiroirs autorisés), et proportions d’affichage des rangées ?', ['Julien 11/12 (D-R11-52 : composition générique choisie par le particulier, validation finale par le professionnel)', 'H-44', 'H-46'], ['PRD-G5-01']),
});

export type RuleState = 'UNSET' | 'CONFIGURED_NOT_VALIDATED' | 'VALIDATED';

export interface RuleUse<T> {
  readonly ruleId: BusinessRuleId;
  readonly value: T | null;
  readonly state: RuleState;
  /** Libellé à afficher à côté de tout résultat dépendant (jamais masqué). */
  readonly label: string;
}

/** Lecture d'une règle : la valeur n'est jamais retournée sans son état. */
export function useRule<T>(config: BusinessRuleConfig, id: BusinessRuleId): RuleUse<T> {
  const r = config[id];
  const state: RuleState = r.value === null ? 'UNSET' : r.status === 'VALIDATED' ? 'VALIDATED' : 'CONFIGURED_NOT_VALIDATED';
  const label = state === 'VALIDATED' ? `${id} validée (${r.decisionRef ?? '—'})` : state === 'UNSET' ? `${id} non configurée : à trancher par Julien` : `${id} configurée mais NON VALIDÉE`;
  return { ruleId: id, value: r.value as T | null, state, label };
}

/** Configure une valeur d'exploration : l'état reste NOT_VALIDATED (aucune validation implicite). */
export function configureRule(config: BusinessRuleConfig, id: BusinessRuleId, value: unknown): BusinessRuleConfig {
  return Object.freeze({ ...config, [id]: Object.freeze({ ...config[id], value, status: 'NOT_VALIDATED' as const, validatedBy: null, validatedAt: null, decisionRef: null }) });
}

/** Anomalies d'intégrité : une règle VALIDATED doit avoir valeur, validateur Julien, date et décision. O(r). */
export function ruleIntegrityIssues(config: BusinessRuleConfig): string[] {
  const out: string[] = [];
  for (const r of Object.values(config)) {
    if (r.refs.length === 0) out.push(`${r.id} : aucune question d’origine`);
    if (r.status === 'VALIDATED' && (r.value === null || r.validatedBy !== 'Julien' || !r.validatedAt || !r.decisionRef)) out.push(`${r.id} : validée sans valeur, validateur, date ou décision`);
    if (r.status === 'NOT_VALIDATED' && (r.validatedBy !== null || r.validatedAt !== null)) out.push(`${r.id} : non validée mais porte une validation`);
  }
  return out;
}
