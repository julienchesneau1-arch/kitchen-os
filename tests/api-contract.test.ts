/**
 * Contrat d'API L2 (PRD ARC-05 / API-01) : la table déclarée (ROUTE_TABLE), les routes réellement
 * enregistrées dans le routeur et le document docs/API_L2.md ne peuvent pas diverger.
 * Régénérer le document : UPDATE_API_DOC=1 npx vitest run tests/api-contract.test.ts
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { ROUTE_TABLE } from '../packages/server/src/api';
import { SERVER_QUOTAS, SHARE_POLICY } from '../packages/domain/src/policy';

const SRC = 'packages/server/src';
const DOC = 'docs/API_L2.md';

function registeredRoutes(): string[] {
  const src = readFileSync(`${SRC}/api.ts`, 'utf8');
  return [...src.matchAll(/\badd\('(GET|POST|PATCH|DELETE)', '([^']+)'/g)].map((m) => `${m[1]} ${m[2]}`).sort();
}

function errorCodes(): { status: number; code: string }[] {
  const seen = new Map<string, number>();
  for (const f of readdirSync(SRC).filter((x) => x.endsWith('.ts'))) {
    const src = readFileSync(`${SRC}/${f}`, 'utf8');
    // Tout code d'erreur doit être un littéral (sinon il échappe au contrat) : un appel dynamique fait échouer le test.
    expect(src.match(/fail\(\d{3}, [^']/g) ?? [], `${f} : code d'erreur non littéral`).toEqual([]);
    for (const m of src.matchAll(/fail\((\d{3}), '([a-z_]+)'|json\((\d{3}), \{ error: '([a-z_]+)'/g)) {
      const status = Number(m[1] ?? m[3]);
      const code = (m[2] ?? m[4])!;
      if (!seen.has(`${status} ${code}`)) seen.set(`${status} ${code}`, status);
    }
  }
  return [...seen.keys()].map((k) => ({ status: Number(k.slice(0, 3)), code: k.slice(4) }))
    .sort((a, b) => a.status - b.status || a.code.localeCompare(b.code));
}

export function renderApiDoc(): string {
  const mib = (n: number) => `${n / (1024 * 1024)} Mio`;
  const rows = ROUTE_TABLE.map((r) => `| ${r.method} | \`${r.pattern}\` | ${r.auth} | ${r.idempotencyKey ? 'obligatoire' : '—'} |`);
  const errs = errorCodes().map((e) => `| ${e.status} | \`${e.code}\` |`);
  return [
    '# Contrat d’API L2 — bac à sable local',
    '',
    '> Document GÉNÉRÉ depuis `ROUTE_TABLE` (packages/server/src/api.ts) et les codes d’erreur du code serveur.',
    '> Ne pas éditer à la main : `UPDATE_API_DOC=1 npx vitest run tests/api-contract.test.ts`. Test de dérive : `[L2-API-01]`.',
    '',
    'Serveur `127.0.0.1` uniquement, aucun compte, aucune donnée réelle. Aucune route de prix, devis, commande ou paiement (`[L2-ARCH-02]`).',
    '',
    '## Conventions',
    '',
    '- Jetons uniquement dans `Authorization: Bearer <jeton>` : propriétaire `kos_o_…`, partage `kos_s_…`. Jamais dans l’URL.',
    '- Écritures : en-tête `Idempotency-Key` obligatoire là où indiqué ; une relecture identique renvoie la même réponse avec `Idempotent-Replayed: true` ; même clé + contenu différent → `422 idempotency_key_reuse`.',
    '- Révisions : `PATCH …/revisions` exige `expectedRevision` ; révision dépassée → `409 stale_revision` (aucun écrasement silencieux).',
    '- Corps JSON : `Content-Type: application/json`, au plus ' + `${SERVER_QUOTAS.maxJsonBodyBytes / 1024} Kio.`,
    `- Fichiers : au plus ${mib(SERVER_QUOTAS.maxFileBytes)} par fichier, ${SERVER_QUOTAS.maxFilesPerProject} fichiers et ${mib(SERVER_QUOTAS.maxBytesPerProject)} par projet (HYPOTHÈSE H-32).`,
    `- Partage : consentement \`${SHARE_POLICY.consentVersion}\` obligatoire, durée ${SHARE_POLICY.defaultExpiryDays} jours par défaut, ${SHARE_POLICY.maxExpiryDays} jours au plus (HYPOTHÈSE H-31) ; jeton inconnu → \`404 invalid_link\`, lien révoqué → \`410 revoked\`, expiré → \`410 expired\` (chaque accès journalisé, visible du client).`,
    '- Réponses API : `Cache-Control: no-store`, jamais compressées ; aucun GET ne déclenche d’envoi ni de tâche.',
    '',
    '## Routes',
    '',
    '| Méthode | Chemin | Autorisation | Idempotency-Key |',
    '|---|---|---|---|',
    ...rows,
    '',
    '## Codes d’erreur',
    '',
    'Corps : `{"error": "<code>", "issues"?: [...], "detail"?: {...}}`.',
    '',
    '| Statut | Code |',
    '|---|---|',
    ...errs,
    '',
  ].join('\n');
}

describe('contrat d’API', () => {
  it('[L2-API-01][PRD-ARC-05][PRD-API-01] routes déclarées = routes enregistrées ; document généré à jour', () => {
    const declared = ROUTE_TABLE.map((r) => `${r.method} ${r.pattern}`).sort();
    expect(registeredRoutes()).toEqual(declared);
    expect(new Set(declared).size).toBe(declared.length);
    const doc = renderApiDoc();
    if (process.env.UPDATE_API_DOC === '1') writeFileSync(DOC, doc);
    expect(readFileSync(DOC, 'utf8')).toBe(doc);
  });

  it('[L2-API-02][PRD-SEC-03] toute écriture non-GET est authentifiée sauf la création anonyme ; toute écriture destructive exige une clé d’idempotence', () => {
    for (const r of ROUTE_TABLE.filter((x) => x.method !== 'GET')) {
      if (r.pattern === '/api/projects' && r.method === 'POST') continue;
      if (r.pattern.endsWith('/validate')) continue; // calcul pur, sans écriture
      expect(r.auth, r.pattern).toMatch(/propriétaire/);
    }
    for (const r of ROUTE_TABLE.filter((x) => x.method === 'DELETE' || x.method === 'PATCH')) expect(r.idempotencyKey, r.pattern).toBe(true);
  });
});
