# Sécurité — matrice des menaces et registre des incidents (PRD SEC-11)

> Périmètre : **bac à sable local L2** (`127.0.0.1` uniquement, aucune donnée réelle, aucun compte, aucun envoi réel).
> Cette matrice ne vaut pas pour une production : hébergement, base de production et sous-traitants sont des décisions de Julien (ADR-002 §6).
> Maintenance : le test `[L2-SEC-01]` échoue si une route de l’API n’est pas couverte ci-dessous, si une menace référencée n’existe pas, ou si une preuve citée ne correspond à aucun test.

## 1. Actifs

| Actif | Contenu | Où |
|---|---|---|
| Contenu projet | Pièce, découverte (foyer, motivations, usages, souhaits), budget déclaré, sources | Navigateur (localStorage) ; serveur (PGlite, révisions immuables) |
| Fichiers | Photos, PDF, croquis importés | Serveur (table `files`), jamais transmis à un tiers |
| Jeton propriétaire `kos_o_` | Accès complet au projet | Navigateur (localStorage + lien de reprise) ; serveur : empreinte SHA-256 uniquement |
| Jeton de partage `kos_s_` | Lecture d’une révision figée | Lien envoyé (boîte d’envoi factice) ; serveur : empreinte SHA-256 uniquement |
| Clé serveur | HMAC des jetons propriétaires | Fichier `<data>.server.key`, mode 0600, hors répertoire de données |
| Journaux | Événements serveur | Sortie standard ; jetons et données personnelles masqués |
| Sauvegardes | Archive gzip du répertoire PGlite | Fichier local désigné par l’opérateur |

## 2. Matrice des menaces

| ID | Menace | Actif | Vecteur | Contrôle en place | Preuve | Risque résiduel | Propriétaire |
|---|---|---|---|---|---|---|---|
| TM-01 | Accès à un projet sans en être propriétaire | Contenu, fichiers | Requête sans jeton ou avec le jeton d’un autre projet | Autorisation par objet sur chaque route ; jeton lié au projet | `[L2-API-02]` `[L2-FILE-05]` | Faible | CTO |
| TM-02 | Fuite de jeton par l’URL (journaux, historique, Referer) | Jetons | Jeton en paramètre d’URL | Jetons uniquement en `Authorization` ; liens en fragment `#` effacé après lecture ; `Referrer-Policy: no-referrer` | `[L1-ARCH-03]` `[L2-HTTP-02]` `[L2-E2E-06]` | Faible | CTO |
| TM-03 | Vol du jeton propriétaire stocké dans le navigateur | Jeton propriétaire | XSS, poste partagé | CSP sans `unsafe-inline` pour les scripts (empreintes) ; aucun script tiers ; « Oublier ce lien » dans Mes données | `[L2-HTTP-02]` `[L2-E2E-06]` | **Moyen** : un poste partagé ou une extension malveillante lit localStorage ; pas de compte ni d’expiration du jeton propriétaire en L2 | Julien (choix « sans compte ») |
| TM-04 | Écrasement silencieux entre onglets ou appareils | Contenu | Écritures concurrentes | `expectedRevision` + `409 stale_revision` ; base de révision par onglet ; écran de conflit explicite | `[L2-API-03]` `[L2-SYNC-06]` `[L2-E2E-05]` | Faible | CTO |
| TM-05 | Double exécution (double clic, rejeu réseau) | Contenu, fichiers, partages | Requête répétée | `Idempotency-Key` obligatoire sur les écritures ; même clé + contenu différent refusé | `[L2-API-04]` `[L2-SYNC-07]` | Faible | CTO |
| TM-06 | Fichier malveillant ou trompeur | Serveur, destinataire | Type déclaré ≠ contenu ; fichier vide ; taille | Liste blanche MIME + signature binaire ; quotas ; aucun OCR ni exécution ; téléchargement en `attachment` | `[L2-FILE-01]` `[L2-FILE-03]` `[L2-FILE-04]` | Faible (pas d’antivirus en L2) | CTO |
| TM-07 | Saturation de stockage | Serveur | Envoi massif | Quotas par fichier / projet ; corps JSON limité | `[L2-FILE-03]` `[L2-HTTP-04]` | **Moyen** : aucune limitation de débit (rate limiting) en L2 | CTO |
| TM-08 | Partage sans consentement ou au-delà de sa durée | Dossier | Lien créé sans accord, lien ancien | Consentement versionné obligatoire ; expiration ≤ 30 jours ; révocation ; journal d’accès | `[T19]` `[L2-API-09]` `[L2-API-10]` `[L2-API-11]` `[L2-API-12]` | Faible | Julien (durées H-31) |
| TM-09 | Le destinataire voit des données privées | Fichiers, inspirations | Aperçu ou export de partage | Chaque fichier et inspiration est privé par défaut ; publication explicite ; aperçu avant partage | `[L2-PASS-03]` `[L2-E2E-03]` | Faible | CTO |
| TM-10 | Données personnelles ou jetons dans les journaux | Jetons, contenu | Journalisation serveur | Masquage centralisé ; aucun corps de requête journalisé | `[L2-LOG-01]` | Faible | CTO |
| TM-11 | Envoi déclenché par une simple lecture | Destinataires | GET préchargé par un client mail ou un robot | Aucun GET n’envoie ni ne lance de tâche (adaptateur e-mail refusant en lecture) | `[L2-API-13]` | Faible | CTO |
| TM-12 | Exposition réseau du bac à sable | Tout | Écoute sur une interface publique | Démarrage refusé hors `127.0.0.1` | `[L2-HTTP-01]` | Faible | CTO |
| TM-13 | Boîte d’envoi factice lisible sans jeton | Liens de partage | `GET /api/sandbox/outbox` | Bac à sable local uniquement ; étiquette visible « SANDBOX » | `[L2-E2E-03]` | **Accepté en L2 uniquement** : cette route doit disparaître hors bac à sable | CTO |
| TM-14 | Vol de la clé serveur | Jetons propriétaires | Lecture du fichier clé | Fichier 0600 hors répertoire de données (hors sauvegarde) ; démarrage refusé si lisible par d’autres ; supprimé avec `--fresh` | `[L2-KEY-01]` | **Moyen** : la clé n’est pas chiffrée au repos ; sa compromission permet de forger des jetons propriétaires | Julien (hébergement) |
| TM-15 | Sauvegarde lisible | Contenu, fichiers | Copie de l’archive | Archive locale à l’initiative de l’opérateur | `[L2-DB-03]` | **Moyen** : archive non chiffrée en L2 | Julien (hébergement) |
| TM-16 | Fichier supprimé encore cité par une ancienne révision ou un Passport partagé | Fichiers | Suppression après partage | Suppression refusée si la révision courante cite le fichier ; ancienne révision → `404 file_deleted` (effacement prioritaire) | `[L2-FILE-05]` `[L2-FILE-06]` | Faible (comportement voulu, signalé au destinataire) | Julien (règle) |
| TM-17 | Compression exploitée pour déduire un secret (BREACH) | Jetons | Réponse compressée contenant un secret et une donnée contrôlée | Compression réservée aux fichiers statiques ; API jamais compressée | `[L2-HTTP-05]` | Faible | CTO |
| TM-18 | Appel vers un tiers (fuite, scraping, IA externe) | Contenu, photos | Code client ou serveur | Aucun appel sortant serveur ; client limité à sa propre origine (`connect-src 'self'`) | `[L2-ARCH-03]` `[L2-NET-01]` | Faible | CTO |
| TM-19 | Effacement incomplet à la demande du client | Contenu, fichiers, partages | Suppression | Suppression transactionnelle avec confirmation saisie ; export complet préalable | `[L2-RGPD-01]` `[L2-E2E-06]` | Faible (sauvegardes antérieures non purgées : TM-15) | Julien (politique de conservation) |

## 3. Couverture des routes

| Route | Menaces |
|---|---|
| `GET /api/health` | TM-12 |
| `POST /api/projects` | TM-05, TM-07, TM-12 |
| `GET /api/projects/:id` | TM-01, TM-02 |
| `GET /api/projects/:id/revisions` | TM-01 |
| `GET /api/projects/:id/revisions/:rev` | TM-01 |
| `PATCH /api/projects/:id/revisions` | TM-01, TM-04, TM-05, TM-07 |
| `POST /api/projects/:id/validate` | TM-01 |
| `POST /api/projects/:id/files` | TM-01, TM-05, TM-06, TM-07 |
| `GET /api/projects/:id/files` | TM-01 |
| `GET /api/projects/:id/files/:fid` | TM-01, TM-06 |
| `DELETE /api/projects/:id/files/:fid` | TM-01, TM-05, TM-16 |
| `POST /api/projects/:id/passports` | TM-01, TM-05, TM-11 |
| `GET /api/projects/:id/passports` | TM-01 |
| `GET /api/passports/:pid` | TM-01 |
| `GET /api/passports/:pid/export` | TM-01 |
| `POST /api/projects/:id/share-grants` | TM-01, TM-05, TM-08, TM-09 |
| `GET /api/projects/:id/share-grants` | TM-01, TM-08 |
| `DELETE /api/share-grants/:gid` | TM-01, TM-05, TM-08 |
| `GET /api/shared` | TM-02, TM-08, TM-09 |
| `GET /api/shared/export` | TM-08, TM-09 |
| `GET /api/shared/files/:fid` | TM-08, TM-09, TM-16 |
| `GET /api/projects/:id/data-export` | TM-01, TM-19 |
| `DELETE /api/projects/:id` | TM-01, TM-05, TM-19 |
| `GET /api/sandbox/outbox` | TM-13 |

## 4. Registre des incidents

Format : `INC-AAAA-NNN | date | détection | gravité | actifs | description | mesure | statut`.

| ID | Date | Détection | Gravité | Actifs | Description | Mesure | Statut |
|---|---|---|---|---|---|---|---|
| — | 2026-12-08 | — | — | — | Aucun incident de sécurité. Bac à sable local, aucune donnée réelle, aucun utilisateur externe. | — | — |

Défauts de conception trouvés par les tests (non des incidents, aucune donnée exposée) :

| Date | Défaut | Correctif | Test de non-régression |
|---|---|---|---|
| 2026-12-08 | Un onglet resté ouvert pouvait lire la dernière révision connue d’un autre onglet et écraser ses modifications sans conflit | Base de révision propre à chaque onglet | `[L2-SYNC-06]` `[L2-E2E-05]` |
| 2026-12-08 | Deux codes d’erreur calculés dynamiquement échappaient au contrat d’API | Codes rendus littéraux ; le test refuse tout code non littéral | `[L2-API-01]` |
| 2026-12-08 | `--fresh` supprimait `<data>.server.key` tel que saisi, alors que la clé est créée sur le chemin normalisé : avec un « / » final, l’ancienne clé survivait | Chemin de clé calculé en un seul endroit (`keyFilePath`) | `[L2-KEY-01]` |
