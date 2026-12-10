/**
 * Scan du bundle web statique (apps/web/out) après build — D-R11-16.
 * 1) Toujours : aucun montant en €, aucun champ prix/SKU valorisé, aucun code de staging, aucun profil SYNTHETIC de test.
 *    Les listes de champs interdits (gardes) et la table d'encodage de pdf-lib sont des mots, pas des valeurs : tolérées.
 * 2) Si la liste privée existe (.private-data/, hors Git) : aucun nom fabricant ni référence R9. Sinon : ignoré = NOT_RUN.
 * Les échecs n'impriment que des chemins de fichiers et des catégories, jamais le terme trouvé.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { expect, test } from '@playwright/test';

const OUT = 'apps/web/out';
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg', '.map', '.webmanifest']);
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const bundle = (): { file: string; text: string }[] =>
  walk(OUT)
    .filter((f) => TEXT.has(extname(f)))
    .map((f) => ({ file: relative(OUT, f), text: readFileSync(f, 'utf8') }));

const RULES: readonly (readonly [string, RegExp])[] = [
  ['montant_eur', /\d[\s  ]?€|€[\s  ]?\d|\d[\s  ]?EUR\b/],
  ['prix_valorise', /["']?\b(price|priceCents|unitPrice|prix|tarif)\b["']?\s*:\s*-?\d/i],
  ['sku_valorise', /["']?\b(sku|ean|manufacturerRef)\b["']?\s*:\s*["'`][^"'`\s]+["'`]/i],
  ['code_staging', /gold_not_allowed_in_staging|rights_claim_unverified|@kitchenos\/catalog-staging/],
  ['profil_synthetique', /\bSYN-[ABC]\b/],
];

test('[L5-BUNDLE-01][V10-C16][V11-UX09] bundle web : aucun montant en €, aucun prix ni SKU valorisé, aucun code de staging', () => {
  const files = bundle();
  expect(files.length).toBeGreaterThan(10);
  const offences = files.flatMap(({ file, text }) => RULES.filter(([, re]) => re.test(text)).map(([cat]) => `${cat} @ ${file}`));
  expect(offences).toEqual([]);
});

test('[L5-BUNDLE-02][V10-C16][V11-UX09] bundle web : aucun nom fabricant ni référence R9 (liste privée hors Git)', () => {
  const list = '.private-data/bundle-denylist.txt';
  test.skip(!existsSync(list), 'liste d’exclusion privée absente (.private-data/, hors Git) : NOT_RUN');
  const terms = readFileSync(list, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
  expect(terms.length).toBeGreaterThan(0);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Frontières alphanumériques : « u60 » ne doit pas matcher l'intérieur d'un identifiant minifié.
  const re = new RegExp(`(?<![A-Za-z0-9])(?:${terms.map(esc).join('|')})(?![A-Za-z0-9])`, 'i');
  const hits = bundle().filter(({ text }) => re.test(text)).map(({ file }) => file);
  expect(hits).toEqual([]);
});
