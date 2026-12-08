/**
 * Migration du contenu projet v1 (L1) → v2 (L2). Pure, déterministe, idempotente.
 * Ajoute une découverte entièrement INCONNUE (`not_yet_asked`, provenance `system`) et des sources vides :
 * aucune réponse n'est inventée. Les données v1 (pièce, budget, nom) sont conservées octet pour octet.
 */
import { emptyDiscovery, emptySources } from './builders';
import type { IsoDateTime } from './model';

export const MIGRATIONS = Object.freeze([{ from: 1, to: 2, id: 'content-v1-to-v2-discovery-sources' }]);

export type MigrationResult =
  | { readonly migrated: false; readonly content: unknown }
  | { readonly migrated: true; readonly from: number; readonly to: number; readonly content: unknown };

/** `at` : horodatage de la migration (injecté pour le déterminisme). Entrée non-objet : rendue telle quelle (le validateur refusera). */
export function migrateContent(input: unknown, at: IsoDateTime): MigrationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { migrated: false, content: input };
  const o = input as Record<string, unknown>;
  if (o['schemaVersion'] !== 1) return { migrated: false, content: input };
  const migrated = {
    ...structuredClone(o),
    schemaVersion: 2,
    discovery: emptyDiscovery(at, 'system'),
    sources: emptySources(),
  };
  return { migrated: true, from: 1, to: 2, content: migrated };
}
