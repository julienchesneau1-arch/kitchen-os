/**
 * Garde d'applicabilité d'une règle fabricant (Masterbrief R11 : « IA suggère seulement » ; aucune règle tierce sans source).
 * Une règle fabricant ne s'applique qu'à la cible exacte qu'elle décrit ; sinon le verdict est UNKNOWN, jamais PASS.
 * - Identité exacte : fabricant, référence, version, marché (aucune correspondance approchée, aucune casse ignorée).
 * - Règle approuvée par un humain, source non vide, unité « mm », minimum entier ≥ 0.
 * - Mesure observée entière ≥ 0 ; null = inconnue (null ≠ 0).
 * Aucun minimum fabricant n'est livré : les valeurs des tests sont SYNTHETIC et ne sont pas des prescriptions.
 */
import type { RuleStatus } from './rules';

export interface ManufacturerMinimumRule {
  readonly manufacturer: string;
  readonly reference: string;
  readonly version: string;
  readonly market: string;
  readonly approved: boolean;
  readonly source: string;
  readonly unit: string;
  readonly minimumMm: number;
}

export interface ApplicabilityTarget {
  readonly manufacturer: string | null;
  readonly reference: string | null;
  readonly version: string | null;
  readonly market: string | null;
  readonly observedMm: number | null;
}

export type ApplicabilityReason =
  | 'applies'
  | 'identity_mismatch'
  | 'not_approved'
  | 'source_missing'
  | 'unit_not_mm'
  | 'minimum_invalid'
  | 'observed_unknown'
  | 'observed_invalid';

export interface ApplicabilityVerdict {
  readonly status: Extract<RuleStatus, 'PASS' | 'FAIL' | 'UNKNOWN'>;
  readonly reason: ApplicabilityReason;
  readonly marginMm: number | null;
}

const IDENTITY = ['manufacturer', 'reference', 'version', 'market'] as const;
const isMmInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Verdict d'une règle « distance minimale » sur une cible. O(1). */
export function applyManufacturerMinimum(rule: ManufacturerMinimumRule, target: ApplicabilityTarget): ApplicabilityVerdict {
  const unknown = (reason: ApplicabilityReason): ApplicabilityVerdict => ({ status: 'UNKNOWN', reason, marginMm: null });
  if (IDENTITY.some((k) => target[k] === null || target[k] !== rule[k])) return unknown('identity_mismatch');
  if (rule.approved !== true) return unknown('not_approved');
  if (typeof rule.source !== 'string' || rule.source.trim() === '') return unknown('source_missing');
  if (rule.unit !== 'mm') return unknown('unit_not_mm');
  if (!isMmInt(rule.minimumMm)) return unknown('minimum_invalid');
  if (target.observedMm === null) return unknown('observed_unknown');
  if (!isMmInt(target.observedMm)) return unknown('observed_invalid');
  const marginMm = target.observedMm - rule.minimumMm;
  return { status: marginMm >= 0 ? 'PASS' : 'FAIL', reason: 'applies', marginMm };
}
