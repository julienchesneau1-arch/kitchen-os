# PLAN — KitchenOS, exécution R11 (passes P0 → P7)

- Référence normative depuis le 2026-12-10 : **Masterbrief R11** et PRD V5 → V11, catalogue R9 (ordre normatif : ADR-004 §1).
  Le PRD V3 et les ateliers restent applicables quand ils sont compatibles.
- Historique : L0–L3 ont été livrés contre le PRD V3 (sections ci-dessous, inchangées). Ils forment le socle des passes R11 ;
  rien n'est réécrit sans mesure.
- Objectif : **intégrer Winner, pas le concurrencer** (W0 dossier KitchenOS ; W1 BLOCKED sans accès autorisé ; W2/W3 HOLD).
- Traçabilité : chaque exigence a un ID dans `docs/requirements.csv` (T, A, M, PRD-* pour V3 ; V5-…, V6-…, V7-…, V8-…, V9-…,
  V10-…, V11-…, R9-CAT… pour R11, ADR-004 §2). `docs/TEST_MATRIX.md` et `execution/TRACEABILITY.csv` sont générés depuis
  les exécutions ; ce qui n'est pas testé reste NOT_RUN, BLOCKED ou NOT_APPLICABLE avec motif.
- Suivi d'exécution : `execution/STATE.md` (état), `execution/EVIDENCE.md` (preuves), `execution/DECISIONS.md`, `execution/RELEASE.md`.

## Passes R11 (une branche `claude/r11-<passe>` et une PR par passe, fusion après `npm run verify` vert)

| Passe | Contenu (Masterbrief R11) | Livrables principaux | Statut |
|---|---|---|---|
| P0 Audit | état git, baseline, architecture, licences ; cartographie V5–V11 ; audit OSS ; Replica | baseline 43c28b1, 135 exigences R11, `execution/`, `docs/OSS_REGISTER.csv`, `docs/REPLICA_METHOD.md`, ADR-004 | **fait** (PR #1, 77b371c) |
| Tranche verticale | pièce → meuble → déplacement → validation → 2D/3D → sauvegarde → W0 | enveloppe de commande, annuler/refaire du Studio, aimantation multi-candidats, dossier W0 + manifeste, E2E `vertical-slice` | **fait** (PR #2, 158366a) |
| P1 Vérité | canonique, géométrie, commandes, oracles R5/R7, génériques R9, diagnostics | oracles R5 portés en vitest (L5-OR-01..10), gradation H-12 (D-R11-13), R-LAY-007 exact (D-R11-14), R-LAY-012 angle, catalogue universel + profils SYNTHETIC, staging R9 privé, scan du bundle (D-R11-16) | **fait** (PR #3, 705fa91) |
| P1.1 Stabilisation | consignes Julien du 10/12 avant R12 | dérive de ré-aimantage corrigée + régression (D-R11-18), règles métier BR-* configurables NON VALIDÉES (D-R11-19), cotes coexistantes 761/798 (D-R11-20), registre de réutilisation R6–R8 (D-R11-21) | **fait** (PR #4, 57986a7) |
| P2a Studio 2D — interaction | pièce manuelle, glisser/aimanter, cotes, annuler, persistance, accessibilité | cotes exactes éditables (D-R11-22), tiroir contextuel unique (D-R11-23), sauvegarde réelle (D-R11-24), dérive mur oblique corrigée (D-R11-26), 20 modules alignés, crash/tactile | **fait** (PR #5, 6d93265) |
| P2b Maison vivante | DA R11 « Tout commence chez vous » (reprise du 11/12) | inventaire OSS (docs/DESIGN_P2B.md), jetons source unique + AA (D-R11-27), Studio plein écran (D-R11-28), cibles 44 px (D-R11-29), relevé sans perte au rechargement (D-R11-30), captures 1440/1024/390 avant/après + comparaison aux maquettes (D-R11-31) | **en cours de fusion** (`claude/r11-p2-maison-vivante`) |
| P3a1 Projection commune | une seule scène canonique pour 2D, W0, PDF et 3D (gate P2 de Julien, 11/12) | matrice PRD-G2-01..05, bandeau mobile, `kitchenos.scene/2` + `geometryHash`, chaînes et cotation extérieure, symboles 2D génériques, implantations de référence (D-R11-32..36) | **fait** (PR #7, 528a255) |
| P3a2 3D fidèle | projection 3D en mm exacts, caméras, sélection synchronisée, performance et repli | baseline de perf, murs sans intrusion, vrais trous, dollhouse / perspective / dessus / élévation, paliers, perte WebGL → repli, axonométrie SVG sans GPU ; corrections du gate P3a1 (« env. » au PDF, cotes mobiles et angles rentrants, battants des portes de la pièce) ; trois couches géométrie / apparence / décor (D-R11-37..48) | **fait** (PR #8, e69a5bb) |
| P3b1 Pièces paramétriques | représentation crédible sans référence fabricant (consigne Julien, clôture P3a2) | moteur pur de pièces dans l'enveloppe canonique : socle, caisson, façades jointées (portes, tiroirs, coulissants, façade d'appareil), poignées barre / bouton / profil, gorge, plan de travail, crédence, cuve, verre de plaque, hotte ; composition inconnue jamais inventée ; style sans effet sur `geometryHash`, la nomenclature ni la W0 (D-R11-50..53) | **fait** (PR de la passe) |
| P3b2a Façades | composition générique et système de prise, constructifs (consigne Julien, clôture P3b1) | compositions génériques par meuble (1 porte … 4 tiroirs) choisies dans l'inspecteur, jamais certifiées ; compatibilités H-46 (BR-FRONT-COMPOSITION non validée) ; système de prise global (barre, bouton, profil, sans poignée apparente, gorge) ; R-LAY-007 1.2.0 et R-LAY-013 ; 3D, symbole 2D, nomenclature W0 `/2`, PDF ; `geometryHash` inchangé (D-R11-52..56) | **fait** (PR #10, 456b75b) |
| P3b2b Matières | personnalisation esthétique hors géométrie (consigne Julien, clôture P3b1) | `content.presentation` hors scène et hors empreinte ; 20 aspects génériques sans marque, 10 jeux de textures CC0 (registre, sha256), JPEG retenu après spike (D-R11-57) ; changements globaux, par groupe et par meuble, bicolore, îlot contrasté, finitions, veinage, 1 à 3 variantes ; ambiances jour / fin de journée / soir (D-R11-58) ; paliers adaptés, chargement progressif, cache GPU partagé ; ombre statique, pause de mesure et environnement source libéré après régression mesurée (D-R11-59) ; écran « Matières », inspecteur, W0 et PDF | **fait** (PR #11) ; P3b2 validée par Julien le 12/12 ; écart résiduel de performance avec textures accepté (D-R11-59) |
| Audits R4 et intégration | compatibilité Surface Engine R4 et delta du dossier d'intégration Growth / Replica / marque candidate (Julien, 12/12) | documentation seule : `docs/audits/SURFACE_ENGINE_R4.md` (tests R4 hors dépôt, proposition S0..S6), `docs/audits/GROWTH_REPLICA_DELTA.md` (écarts, plan de PR bornées) ; aucune ligne de produit | PR de la passe ; aucune implémentation sans accord |
| P3c Living Engine | décor procédural déterministe hors géométrie technique, sans IA | objets générés en code, aucune collision, exclusion de `geometryHash`/BOM/W0 | à faire |
| P3d Visite écran | visite à hauteur d'œil par clics (reprise du 11/12 : aucun casque ni WebXR) | points accessibles calculés depuis le plan, aucun trajet traversant, reduced-motion, repli ; gate P3 (captures, `docs/PERF_P3.md`) | à faire |
| P4 Expérience | Explore, carnet, UX V11, découverte, CTA Connect, droits | jetons V11, Accueil/Explore/Inspiration/Mon projet/Présentation, rendus d'exemple fictifs | à faire |
| P5 Assistant | structuré et borné, confirmation, repli ; optionnel au pilote | analyseur français déterministe, propositions liées à la révision | à faire |
| P6 Réseau | W0, annuaire actif, consentement, e-mail bac à sable, états RDV, espace pro, W1 si preuve | migration `002_connect`, outbox avec rebond simulé, page pro à jeton | à faire |
| P7 Qualification | recette V6/V7/V9/V10/V11, appareils, humains, pilote, gates | RELEASE, RUNBOOK, COST_LEDGER, PILOT_PLAYBOOK, GO/NO-GO non signée | à faire |

Hors périmètre ou bloqué (ADR-004 §3) : pilote réel, acquisition, catalogue commercial, paiement, W1 réel (BLOCKED,
décisions de Julien) ; spike Rust (NOT_APPLICABLE sans profilage) ; marge/SAV (hors MVP).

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

## Historique V3 — lots suivants

Les lots L4–L10 du PRD V3 sont remplacés par les passes R11 ci-dessus (correspondance : ADR-004 §3). Les décisions de la
gate V3 restent acquises : dépôt dédié (2026-12-08), H-10/H-12/H-14 validés (2026-12-08), persistance bac à sable PGlite
(ADR-002), démarche éditeur Winner relancée par Julien (2026-12-08).

## Reproduire

```bash
npm ci
npm run verify   # format, typecheck, unitaires, PDF fixtures, build web + serveur, E2E, matrice, audit, licences → evidence/runs/
npm run build:server && npm run build:web && npm run sandbox   # bac à sable sur http://127.0.0.1:3100
```
