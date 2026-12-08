# ADR-002 — Persistance, partage et synchronisation du bac à sable L2

- Statut : **ACCEPTÉ pour le bac à sable L2**. Réversible. Aucune production, aucun déploiement.
- Date : 2026-12-08.
- Décideurs : CTO pour les choix techniques réversibles ; Julien pour la base et l’hébergement de production, la conservation des données, les durées de partage et les quotas (§6).

## Contexte

- Le PRD V3 §4 demande PostgreSQL après le prototype local, avec migrations versionnées, stockage privé de fichiers, jobs asynchrones simples et adaptateurs isolés (factices en bac à sable, étiquette visible).
- Le PRD V3 §5 fixe l’API (projets, révisions avec `expectedRevision`, validation, Passports, partages) et exige idempotence, 409 / 422 / 403, aucun envoi déclenché par un GET.
- Interdits : aucun service payant, aucun déploiement, aucun envoi réel, aucun secret dans le dépôt.
- Contrainte « sans compte » (PRD S01, PAR-A2) : sauvegarde par lien sécurisé.

## Décisions

1. **Base : PostgreSQL embarqué (PGlite 0.6.2, WASM), fichier local.**
   - Même dialecte SQL que PostgreSQL ; migrations versionnées (`packages/server/src/migrations.ts`) ; sauvegarde et restauration testées (`[L2-DB-03]`).
   - Aucun service ni compte tiers ; démarrage en une commande.
   - Écarté pour L2 : Supabase ou PostgreSQL hébergé (service externe, données hors poste, décision de Julien) ; SQLite (dialecte différent de la cible).
   - Limite : processus unique, pas de connexions concurrentes multiples ; acceptable pour un bac à sable.

2. **Serveur HTTP local `127.0.0.1` uniquement** (démarrage refusé sinon, `[L2-HTTP-01]`).
   - Routeur testable sans socket (Fetch API `Request → Response`).
   - Sert aussi l’export statique Next : une seule origine, donc `connect-src 'self'`.
   - CSP stricte : scripts limités à l’origine et aux empreintes SHA-256 des scripts en ligne de l’export, calculées au service (`[L2-HTTP-02]`).
   - Fichiers statiques compressés (br, sinon gzip) ; API jamais compressée (BREACH, `[L2-HTTP-05]`).

3. **Jetons sans compte.**
   - Propriétaire `kos_o_` = HMAC(clé serveur, identifiant) ; partage `kos_s_` = 32 octets aléatoires.
   - Seule l’empreinte SHA-256 des jetons est stockée.
   - Clé serveur hors de la base, fichier 0600, à côté du répertoire de données : une sauvegarde de la base ne contient aucun secret (`[L2-KEY-01]`).
   - Transport : en-tête `Authorization` uniquement. Les liens portent le jeton dans le fragment `#`, effacé de l’adresse après lecture.

4. **Révisions immuables, concurrence optimiste.**
   - `PATCH …/revisions` exige `expectedRevision` ; un écart renvoie `409 stale_revision`.
   - Côté client, chaque onglet garde sa propre révision de base. Le conflit est présenté explicitement : télécharger mon brouillon, reprendre la version du serveur, ou écraser après confirmation (`[L2-SYNC-06]`, `[L2-E2E-05]`).
   - Idempotence : `Idempotency-Key` obligatoire sur les écritures ; même clé avec un contenu différent → `422` (`[L2-API-04]`).
   - Hors ligne : l’opération en attente (clé + contenu exact) est enregistrée avant l’appel, puis rejouée à l’identique au retour du réseau (`[L2-SYNC-02]`, `[L2-SYNC-03]`, `[L2-E2E-04]`).

5. **Brouillon local = source d’édition.**
   - Le navigateur garde le brouillon (localStorage) ; le serveur garde les révisions validées.
   - Migration de schéma v1 → v2 en mémoire, sans réécriture silencieuse du stockage (`[L2-MIG-03]`).

6. **Partage.**
   - Un partage vise une **révision figée** (Passport généré par un job), avec un consentement versionné.
   - Expiration 14 jours par défaut, 30 au plus (H-31) ; révocation ; journal d’accès.
   - Fichiers et inspirations privés par défaut ; publication par élément.
   - E-mails : adaptateur factice qui écrit dans une boîte d’envoi locale étiquetée « SANDBOX » ; aucun envoi réel.

7. **Découpage du code client.**
   - Sous-chemins d’export du paquet Passport (`/labels`, `/publish`, `/dossier`, `sideEffects: false`).
   - Le générateur PDF (pdf-lib, pako) est chargé à la demande.
   - Le cadre de page (navigation, titre) est pré-rendu.
   - Mesure : LCP p75 de 0,47 à 1,7 s en Slow 4G + CPU ×4 (`[L2-PERF-01]`, `evidence/runs/perf-l2.json`).

## Conséquences

- Tout ce qui précède tourne hors ligne, sans compte tiers ni coût.
- La bascule vers une production demande une nouvelle ADR. Points à trancher :
  - base hébergée et sous-traitant (RGPD) ;
  - chiffrement au repos de la clé et des sauvegardes (TM-14, TM-15) ;
  - limitation de débit (TM-07) ;
  - retrait de la route `GET /api/sandbox/outbox` (TM-13) ;
  - envoi d’e-mails réel ;
  - politique de conservation.

## Décisions requises de Julien (non prises ici)

| Sujet | Options | Bloque |
|---|---|---|
| Base et hébergement de production | PostgreSQL hébergé UE (Supabase, Scaleway, OVH…), auto-hébergé | L7 pilote |
| Durées de partage (H-31) | 14 / 30 jours proposés | Validation métier |
| Quotas de fichiers (H-32) | 10 Mio / 30 fichiers / 100 Mio par projet proposés | Validation métier |
| Conservation et purge (projets abandonnés, sauvegardes) | Durées à fixer | L7 (RGPD) |
| Fournisseur d’e-mails réel | Aucun en L2 | L5 / L7 |
