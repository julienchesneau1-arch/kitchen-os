/**
 * Construit la liste d'exclusion PRIVÉE du scan de bundle (D-R11-16) à partir du CSV R9 : noms de fabricants et
 * références (≥ 4 caractères alphanumériques et au moins un chiffre, pour éviter les faux positifs sur des sigles).
 * Écrit `.private-data/bundle-denylist.txt` (gitignoré) et n'imprime que des comptes.
 * Pourquoi pas d'empreintes sha256 versionnées : une référence courte se retrouve par force brute → aucune dérivée dans Git.
 * Exécution : R9_CSV=<chemin hors dépôt> npx vitest run --config scripts/vitest.scripts.config.ts scripts/r9-denylist.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { importR9Candidates } from '@kitchenos/catalog-staging';
import { it } from 'vitest';

const path = process.env['R9_CSV'];
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

it.skipIf(!path)('r9 denylist (privée, hors Git)', () => {
  const rep = importR9Candidates(readFileSync(path!, 'utf8'), { file: 'r9', importedAt: new Date().toISOString() });
  const terms = new Set<string>();
  let skippedShort = 0;
  for (const c of rep.candidates) {
    const m = c.manufacturer.value?.trim();
    if (m) for (const v of [m, fold(m), fold(m.replace(/ü/gi, 'ue'))]) terms.add(v.toLowerCase());
    const ref = c.reference.value?.replace(/\*/g, '').trim();
    if (!ref) continue;
    const alnum = ref.replace(/[^A-Za-z0-9]/g, '');
    if (alnum.length >= 4 && /\d/.test(alnum)) terms.add(ref.toLowerCase());
    else skippedShort++;
  }
  mkdirSync('.private-data', { recursive: true });
  writeFileSync('.private-data/bundle-denylist.txt', [...terms].sort().join('\n') + '\n');
  process.stdout.write(JSON.stringify({ terms: terms.size, skippedShortReferences: skippedShort }) + '\n');
});
