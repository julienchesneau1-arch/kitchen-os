/**
 * Migrations du contenu projet. Pures, déterministes, idempotentes, chaînées (v1 → v2 → v3).
 * - v1 → v2 : découverte entièrement INCONNUE (`not_yet_asked`, provenance `system`) et sources vides.
 * - v2 → v3 : implantation vide (aucun module, débord du plan inconnu).
 * Aucune réponse n'est inventée ; les données existantes sont conservées octet pour octet.
 */
import { emptyDiscovery, emptyLayout, emptySources } from './builders';
import type { IsoDateTime } from './model';

export const MIGRATIONS = Object.freeze([
  { from: 1, to: 2, id: 'content-v1-to-v2-discovery-sources' },
  { from: 2, to: 3, id: 'content-v2-to-v3-layout' },
]);

export type MigrationResult =
  | { readonly migrated: false; readonly content: unknown }
  | { readonly migrated: true; readonly from: number; readonly to: number; readonly content: unknown };

/** `at` : horodatage de la migration (injecté pour le déterminisme). Entrée non-objet : rendue telle quelle (le validateur refusera). */
export function migrateContent(input: unknown, at: IsoDateTime): MigrationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { migrated: false, content: input };
  const o = input as Record<string, unknown>;
  const from = o['schemaVersion'];
  if (from !== 1 && from !== 2) return { migrated: false, content: input };
  let c: Record<string, unknown> = structuredClone(o);
  if (c['schemaVersion'] === 1) c = { ...c, schemaVersion: 2, discovery: emptyDiscovery(at, 'system'), sources: emptySources() };
  if (c['schemaVersion'] === 2) c = { ...c, schemaVersion: 3, layout: emptyLayout(at, 'system') };
  return { migrated: true, from, to: 3, content: c };
}
