/**
 * Rapport de staging R9 (exécution locale, hors Git) : n'imprime que des COMPTES, jamais de nom ni de référence.
 * Exécution : R9_CSV=<chemin hors dépôt> npx vitest run --config scripts/vitest.scripts.config.ts scripts/r9-staging-report.ts
 * Sans R9_CSV : ignoré (le CSV réel n'est jamais versionné tant que le dépôt est public et les droits non établis).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { importR9Candidates, stagingSummary } from '@kitchenos/catalog-staging';
import { it } from 'vitest';

const path = process.env['R9_CSV'];

it.skipIf(!path)('r9 staging report (comptes seulement)', () => {
  const raw = readFileSync(path!);
  const rep = importR9Candidates(raw.toString('utf8'), { file: basename(path!), importedAt: new Date().toISOString() });
  // Empreinte du fichier source pour la preuve reproductible ; aucun contenu imprimé.
  process.stdout.write(JSON.stringify({ sha256: createHash('sha256').update(raw).digest('hex'), ...stagingSummary(rep) }, null, 2) + "\n");
});
