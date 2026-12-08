# Contrat d’API L2 — bac à sable local

> Document GÉNÉRÉ depuis `ROUTE_TABLE` (packages/server/src/api.ts) et les codes d’erreur du code serveur.
> Ne pas éditer à la main : `UPDATE_API_DOC=1 npx vitest run tests/api-contract.test.ts`. Test de dérive : `[L2-API-01]`.

Serveur `127.0.0.1` uniquement, aucun compte, aucune donnée réelle. Aucune route de prix, devis, commande ou paiement (`[L2-ARCH-02]`).

## Conventions

- Jetons uniquement dans `Authorization: Bearer <jeton>` : propriétaire `kos_o_…`, partage `kos_s_…`. Jamais dans l’URL.
- Écritures : en-tête `Idempotency-Key` obligatoire là où indiqué ; une relecture identique renvoie la même réponse avec `Idempotent-Replayed: true` ; même clé + contenu différent → `422 idempotency_key_reuse`.
- Révisions : `PATCH …/revisions` exige `expectedRevision` ; révision dépassée → `409 stale_revision` (aucun écrasement silencieux).
- Corps JSON : `Content-Type: application/json`, au plus 1024 Kio.
- Fichiers : au plus 10 Mio par fichier, 30 fichiers et 100 Mio par projet (HYPOTHÈSE H-32).
- Partage : consentement `consent-share/0.1` obligatoire, durée 14 jours par défaut, 30 jours au plus (HYPOTHÈSE H-31) ; jeton inconnu → `404 invalid_link`, lien révoqué → `410 revoked`, expiré → `410 expired` (chaque accès journalisé, visible du client).
- Réponses API : `Cache-Control: no-store`, jamais compressées ; aucun GET ne déclenche d’envoi ni de tâche.

## Routes

| Méthode | Chemin | Autorisation | Idempotency-Key |
|---|---|---|---|
| GET | `/api/health` | aucune | — |
| POST | `/api/projects` | aucune (création sans compte) | obligatoire |
| GET | `/api/projects/:id` | propriétaire | — |
| GET | `/api/projects/:id/revisions` | propriétaire | — |
| GET | `/api/projects/:id/revisions/:rev` | propriétaire | — |
| PATCH | `/api/projects/:id/revisions` | propriétaire | obligatoire |
| POST | `/api/projects/:id/validate` | propriétaire | — |
| POST | `/api/projects/:id/files` | propriétaire | obligatoire |
| GET | `/api/projects/:id/files` | propriétaire | — |
| GET | `/api/projects/:id/files/:fid` | propriétaire | — |
| DELETE | `/api/projects/:id/files/:fid` | propriétaire | obligatoire |
| POST | `/api/projects/:id/passports` | propriétaire | obligatoire |
| GET | `/api/projects/:id/passports` | propriétaire | — |
| GET | `/api/passports/:pid` | propriétaire | — |
| GET | `/api/passports/:pid/export` | propriétaire | — |
| POST | `/api/projects/:id/share-grants` | propriétaire + consentement | obligatoire |
| GET | `/api/projects/:id/share-grants` | propriétaire | — |
| DELETE | `/api/share-grants/:gid` | propriétaire | obligatoire |
| GET | `/api/shared` | lien de partage | — |
| GET | `/api/shared/export` | lien de partage | — |
| GET | `/api/shared/files/:fid` | lien de partage | — |
| GET | `/api/projects/:id/data-export` | propriétaire | — |
| DELETE | `/api/projects/:id` | propriétaire + confirmation | obligatoire |
| GET | `/api/sandbox/outbox` | bac à sable local | — |

## Codes d’erreur

Corps : `{"error": "<code>", "issues"?: [...], "detail"?: {...}}`.

| Statut | Code |
|---|---|
| 400 | `invalid_json` |
| 401 | `unauthenticated` |
| 403 | `forbidden` |
| 404 | `file_deleted` |
| 404 | `invalid_link` |
| 404 | `no_route` |
| 404 | `not_found` |
| 404 | `passport_not_found` |
| 405 | `method_not_allowed` |
| 409 | `active_grant_exists` |
| 409 | `file_referenced` |
| 409 | `passport_failed` |
| 409 | `passport_not_ready` |
| 409 | `request_in_progress` |
| 409 | `stale_revision` |
| 410 | `expired` |
| 410 | `revoked` |
| 413 | `body_too_large` |
| 413 | `file_too_large` |
| 413 | `quota_exceeded` |
| 415 | `json_required` |
| 415 | `mime_mismatch` |
| 415 | `unsupported_type` |
| 422 | `confirmation_required` |
| 422 | `consent_outdated` |
| 422 | `consent_required` |
| 422 | `corrupt_file` |
| 422 | `empty_file` |
| 422 | `idempotency_key_required` |
| 422 | `idempotency_key_reuse` |
| 422 | `invalid_content` |
| 422 | `invalid_expected_revision` |
| 422 | `invalid_expiry` |
| 422 | `invalid_format` |
| 422 | `invalid_kind` |
| 422 | `invalid_origin` |
| 422 | `invalid_origin_ref` |
| 422 | `invalid_passport` |
| 422 | `invalid_recipient` |
| 422 | `invalid_revision` |
| 422 | `object_expected` |
| 500 | `internal` |
