# PLAN — KitchenOS, laboratoire L0 → L6 (L7–L10 préparés)

- Référence : PRD KitchenOS V3.0, §8 (lots et gates) et §12 (instruction de démarrage).
- Périmètre initial : L0 + L1, arrêt à la revue L1.
- **Décision de Julien, 2026-12-08 : « continue la suite du PRD point par point, sans zone d'ombre » ; import Winner reporté.** Le laboratoire continue sur L2 → L6, en local et en bac à sable.
- Risque assumé et signalé : le PRD (§8) conditionne l'ampleur L3–L6 à G2/G3. Aucune preuve G2/G3 n'existe encore ; ce qui est construit reste un laboratoire à valider par des entretiens réels.
- Traçabilité : **chaque point du PRD** (V3, V2, addenda 01–04, atelier 05) a un identifiant dans `docs/requirements.csv` (T, A, M, PRD-*), un lot et un statut. La matrice `docs/TEST_MATRIX.md` est générée depuis les exécutions ; ce qui n'est pas testé reste NOT_RUN, BLOCKED ou NOT_APPLICABLE avec motif.

## Principes appliqués

- Un relevé saisi n'est **jamais corrigé ni complété en silence**. Inconnu ≠ 0. Pas de verdict global.
- Pas de prix ni de devis. Pas d'IA ni d'OCR réels. Données de démo fictives.
- Bac à sable uniquement : serveur local (`127.0.0.1`), aucun envoi d'e-mail réel (boîte d'envoi locale étiquetée), aucun paiement, aucun déploiement, aucun service payant.
- Aucun export nommé Winner avant qualification G0.
- Tests réels uniquement : un test non exécuté vaut NOT_RUN ; la matrice est générée depuis les rapports d'exécution.

## L0 — Fondations : FAIT

| Étape | Livrable | Sortie |
|---|---|---|
| L0.1 | Isolation dans `kitchenos/` de CAO-LEGO, puis déplacement vers le dépôt privé dédié `kitchen-os` avec son historique (décision de Julien) | CAO-LEGO restauré à l'identique |
| L0.2 | ADR-001 architecture et build/buy | `docs/adr/ADR-001-architecture-build-buy.md` |
| L0.3 | Vérification des sources officielles Winner | `docs/G0_WINNER_REPORT.md` → **BLOCKED**, fallback PDF / JSON |
| L0.4 | Contrats géométriques et modèle canonique (`Measured<T>`, provenance, révisions) | `packages/geometry`, `packages/domain` |
| L0.5 | Corpus gelé synthétique F01–F09 | `packages/fixtures` |
| L0.6 | Registre d'hypothèses | `docs/HYPOTHESES.md` |

## L1 — Prototype Room + Passport local : FAIT, revue de Julien en attente

| Étape | Livrable | Tests clés |
|---|---|---|
| L1.1 | 15 règles versionnées (fermeture, angles, gabarit, polygone simple, unités, ouvertures, obstacles, niveaux, réseaux) | T03–T07, A05, A07, M02-04/06 |
| L1.2 | Passport : instantané figé, PDF A4 coté déterministe, export JSON à double empreinte, détection de périmé | T14, T17, T27, M05-01, L1-PASS-* |
| L1.3 | Éditeur Room : murs (mm), angles, gabarits rectangle / L, portes et fenêtres, obstacles, niveaux, budget déclaratif, annuler / refaire, zoom, erreurs sur place | L1-UI-*, T29 |
| L1.4 | Révisions locales immuables, conflit entre onglets (409), stockage corrompu, import JSON vérifié | L1-UI-02/05/06/07 |
| L1.5 | E2E Chromium, desktop + mobile émulé, aucune requête sortante, mesure de latence | T28, T29, L1-NET-01, L1-PERF-01 |
| L1.6 | Garde-fous : architecture, absence de secrets, licences, audit npm | L1-ARCH-*, T31 |

**Condition de sortie L1** (PRD §8) : « Dossier PDF fidèle, édition, tests géométrie ».
- Preuves : `docs/TEST_MATRIX.md`, `evidence/`, `docs/L1_REPORT.md`.
- Revue : Julien.

## L2 — Découverte et partage bac à sable : FAIT, revue de Julien en attente

| Étape | Livrable | Tests clés |
|---|---|---|
| L2.1 | Modèle v2 : découverte (motif, foyer, usages, neuf/rénovation, horizon, souhaits, appareils, rangement, arbitrages), sources ; migration v1 → v2 | L2-DOM-*, L2-MIG-* |
| L2.2 | Serveur local `127.0.0.1` : PGlite, migrations, révisions immuables, idempotence, fichiers privés, jobs, sauvegarde | L2-API-*, L2-DB-*, L2-FILE-*, L2-HTTP-* |
| L2.3 | Passport figé par révision, aperçu de partage, partage consenti, expirant et révocable, boîte d'envoi factice | L2-PASS-*, T19, T30, L2-E2E-03 |
| L2.4 | Interface : accueil, lien partenaire, découverte, sources, dossier, vue destinataire, reprise, mes données | L2-E2E-01..07 |
| L2.5 | Synchronisation : hors ligne, rejeu, conflit entre onglets explicite | L2-SYNC-*, L2-E2E-04/05 |
| L2.6 | Qualité : accessibilité ciblée, reflow 320 px, mobile, premier écran p75 | L2-A11Y-*, L2-MOB-01, L2-PERF-01 |
| L2.7 | Contrat d'API généré, format, CI manuelle, matrice des menaces | L2-API-01, L2-FMT-*, L2-SEC-01 |

**Condition de sortie L2** (PRD §8) : « Test utilisateurs synthétique, permissions ».
- Permissions : testées (L2-API-02, L2-PASS-03, T19, T30).
- Test utilisateurs **synthétique** : parcours E2E scriptés uniquement. Les entretiens réels relèvent de G2 (NOT_RUN, Julien).
- Preuves : `docs/L2_REPORT.md`, `docs/API_L2.md`, `docs/SECURITY.md`, ADR-002.

## L3 — Studio 2D/3D et modules génériques : FAIT, revue de Julien en attente

| Étape | Livrable | Tests clés |
|---|---|---|
| L3.1 | Modèle v3 : implantation (modules placés, débord du plan, refus mémorisés) ; migration à la lecture v2 → v3, stockage jamais réécrit | L3-MIG-*, L3-DATA-01, L3-OBJ-01 |
| L3.2 | Catalogue générique versionné : 22 variantes à valider, quarantaine des entrées ambiguës, aucun champ commercial | L3-CAT-*, T11, M05-08 |
| L3.3 | Scène unique : repère module, scène, empreinte ; mêmes coordonnées pour 2D, 3D et dossier | L3-GEO-01, L3-SCENE-01, L3-3D-*, L3-COH-01, T09 |
| L3.4 | 11 règles d’implantation R-LAY (limites, chevauchements, éléments fixes, baies, portes, fenêtres, façades, passage de confort, catalogue, technique, plafond) | L3-RULE-01..11, M02-*, M03-*, M04-12 |
| L3.5 | Assistant déterministe « générer puis contrôler » : propositions signées et citées, confirmation, refus mémorisé, garde de périmètre, injection neutralisée ; aucun modèle de langage | L3-AI-01..09, PRD-AI-01/02, A06, A13 |
| L3.6 | Passport 0.3 : plan d’implantation, vue axonométrique, modules, empreinte de scène | L3-COH-01, golden F01 |
| L3.7 | Studio web : plan éditable (glisser, clavier, inspecteur), palette, contrôles, propositions, vue 3D WebGL chargée à la demande | L3-UI-01..08, L3-E2E-01..03, A08 |
| L3.8 | ADR-003 (scène unique, 3D, migration) ; mesure CAT-02 sur corpus synthétique | L3-ARCH-02, L3-AI-09 |

**Condition de sortie L3** (PRD §8) : « Synchronisation et collisions vérifiées ».
- Synchronisation 2D / 3D / dossier : vérifiée par l’empreinte de scène (L3-COH-01, L3-E2E-02).
- Collisions : vérifiées (L3-RULE-01, L3-E2E-01). Aucune correction automatique.
- Preuves : `docs/L3_REPORT.md`, ADR-003, `evidence/corpus/cat-02-coverage.json`, `evidence/passport/F11.*`.

## Gate suivante — décisions requises avant L2 (historique)

| Décision | Propriétaire | Bloque |
|---|---|---|
| Dépôt dédié vs sous-dossier CAO-LEGO | Julien | **Tranché le 2026-12-08 : dépôt privé dédié** |
| Validation H-10, H-12, H-14 (convention d'ouverture, tolérance 1 mm, heuristique cm) | Julien | **Validés le 2026-12-08** (règles en v1.0.1, jeu de règles 0.1.1-L1) |
| Persistance serveur (Supabase / PostgreSQL), hébergement, RGPD (ADR-002) | Julien | **Bac à sable tranché par ADR-002** (PGlite local). Base et hébergement de production : décision de Julien, bloque L7 |
| Démarche éditeur Winner (G0 §5) | Julien | **Relancée le 2026-12-08 (A + B)** : Julien envoie la demande (brouillon G0 §5.1) ; fiche de ressaisie PDF + CSV livrée en attendant |

## Suite du PRD — ordre d'exécution

| Lot | Livrable (PRD V3 §8) | Condition de sortie | Faisable en laboratoire | Statut |
|---|---|---|---|---|
| L2 | UX découverte et partage bac à sable | Test utilisateurs synthétique, permissions | Oui : serveur local, PostgreSQL embarqué, e-mails en boîte locale | **Fait**, revue de Julien en attente |
| L3 | Studio 2D/3D, modules génériques | Synchronisation et collisions vérifiées | Oui : catalogue fictif marqué « à valider par Julien » | **Fait**, revue de Julien en attente |
| L4 | Matières et variantes | Identité géométrique et droits des assets | Oui : échantillons génériques générés, aucun asset tiers | En cours |
| L5 | Parcours partenaire et RDV bac à sable | Statuts, dédoublonnage, notifications sans envoi externe | Oui : partenaires fictifs | À faire |
| L6 | Abonnement test et suivi des métriques | Aucun paiement réel ; isolation | Oui : facturation de test sans moyen de paiement | À faire |
| L7 | Pilote local autorisé | Dossiers réels consentis | **Non** : partenaires, consentements et paiements réels → BLOCKED, protocole préparé | À préparer |
| L8 | Acquisition locale et industrialisation | Rentabilité unitaire | **Non** : données réelles, revue RGPD → BLOCKED | À préparer |
| L9 | Catalogue commercial et intégrations | Droits, preuve d'import, sponsor | **Non** : licences, G0 → BLOCKED | À préparer |
| L10 | Marge / SAV | Projet distinct | Hors MVP → NOT_APPLICABLE | — |

Chaque lot se termine par : commit, `npm run verify`, matrice régénérée, rapport de lot (`docs/L<n>_REPORT.md`).

## Reproduire

```bash
npm ci
npm run verify   # format, typecheck, unitaires, PDF fixtures, build web + serveur, E2E, matrice, audit, licences → evidence/runs/
npm run build:server && npm run build:web && npm run sandbox   # bac à sable sur http://127.0.0.1:3100
```
