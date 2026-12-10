# Rapport de lot — L3 (Studio 2D/3D, modules génériques)

- Date : 2026-12-09.
- Référence : PRD V3 §8, ligne L3 : « Studio 2D/3D, modules génériques — synchronisation et collisions vérifiées ».
- Décision de Julien (2026-12-08) : continuer le PRD point par point ; import Winner reporté.
- Risque assumé : L3 est construit sans preuve G2/G3 (PRD §8). C’est un laboratoire, pas une validation produit.

## 1. Périmètre

**Fait**
- **Modèle v3**.
  - Implantation : modules placés (position et dimensions en mm, rotation au centième, façade, provenance, existant ou projeté, mobilité), débord du plan de travail (inconnu par défaut), refus mémorisés.
  - Migration v2 → v3 **à la lecture** : le stockage n’est jamais réécrit (ADR-003 §3).
- **Catalogue générique versionné** : 22 variantes, statut `to_validate`, droits « interne générique ».
  - Les entrées ambiguës sont mises en quarantaine avec leur motif, jamais corrigées.
  - Aucun champ commercial : prix, SKU, statut de vente.
- **Scène unique** : une seule description géométrique alimente le plan 2D, la vue 3D et le Passport. Une empreinte la prouve.
- **11 règles d’implantation** R-LAY-001 à 011, chacune versionnée et sourcée : limites de la pièce, chevauchements, éléments fixes, baies de porte, débattement des portes, fenêtres, ouverture des façades, passage de confort, référence catalogue, zone technique, plafond.
  - Aucun verdict global.
  - Le passage de 900 mm est une **cible de confort**, jamais une norme PMR.
- **Assistant d’implantation déterministe**, sans aucun modèle de langage.
  - Stratégies : linéaire, en L, parallèle.
  - Chaque proposition est signée, cite les champs utilisés et est validée à nouveau au moment de l’application.
  - Confirmation obligatoire ; refus mémorisé ; questions de prix renvoyées au magasin ; instructions cachées dans les documents neutralisées.
- **Passport 0.3** : plan d’implantation, vue axonométrique, liste des modules (repère pièce) et empreinte de scène (mots-clés du PDF). Le golden F01 a été revu visuellement.
- **Studio web** `/studio/` :
  - plan éditable : glisser avec aimantation au mur, clavier complet, inspecteur ;
  - palette (parcours libre) ;
  - contrôles en direct (les deux modules d’un chevauchement en rouge) ;
  - propositions avec aperçu, confirmation et refus (parcours assisté) ;
  - débord du plan ;
  - vue 3D WebGL chargée à la demande, avec une description textuelle équivalente.
- **Mesure CAT-02** sur un corpus synthétique de 20 cas (C01–C20).
- ADR-003 : scène unique, comparaison 3D (ARC-07), migration à la lecture.

**Non fait, avec motif**
- PRD-ROOM-EXT (gaz, ventilation, gaines, sous-pentes, plinthes, seuils, tolérances) : **BLOCKED**. Ces règles techniques doivent être fournies et validées par Julien ; aucune n’est inventée.
- A03, M03-08, M03-09, M03-12 (estimation, budget par postes) : déplacés vers **L4** (lignes de budget déclaratives).
- Branchement d’un modèle de langage réel (PRD-AI-05) : **BLOCKED** (L9 : service payant, données, autorisation).

## 2. Commits

| Empreinte | Contenu |
|---|---|
| `5329d46` | L3 (noyau) : catalogue générique, scène unique, règles d’implantation, protocole d’assistant, Passport 0.3 |
| (ce lot) | L3 : Studio web 2D/3D, E2E, ADR-003, traçabilité |

## 3. Commandes exactes

```bash
npm ci
npm run verify                     # format → typecheck → unitaires → PDF fixtures + mesure CAT-02 → build web → build serveur → E2E → matrice → audit → licences
# Étapes isolées :
npx vitest run packages/catalog packages/layout packages/rules packages/assist apps/web/lib
npx vitest run --config scripts/vitest.scripts.config.ts      # evidence/passport/F11.* + evidence/corpus/cat-02-coverage.json
npx playwright test apps/web/e2e/l3.spec.ts --trace off
# Bac à sable manuel :
npm run build:server && npm run build:web && npm run sandbox   # http://127.0.0.1:3100/studio/
```

## 4. Résultats

Les chiffres viennent de `evidence/runs/` (exécution de `npm run verify` du 2026-12-09, toutes étapes OK).
Environnement : `evidence/runs/environment.json`, conteneur cloud avec 4 vCPU. Ce n’est pas un desktop de référence.

| Mesure | Résultat | Preuve |
|---|---|---|
| Tests unitaires et d’intégration (vitest) | **192 / 192 passés** | `evidence/runs/vitest.json` |
| E2E (Playwright, Chromium) | **31 / 31 passés** : 3 L3, 7 L2 parcours, 5 L2 qualité (Studio inclus dans l’audit d’accessibilité et le reflow à 320 px), 15 L1, 1 mobile | `evidence/runs/playwright.json` |
| Vue 3D | Rendu **WebGL réel** dans Chromium headless (`data-render="webgl"`) | `evidence/screenshots/l3-studio-3d-webgl.png` |
| Cohérence modèle ↔ exports (PERF-04) | 25 contenus, plus de 100 modules : empreinte de scène, JSON, CSV et mots-clés PDF identiques au modèle | `[L3-COH-01]` |
| Couverture CAT-02 (corpus **synthétique**) | **0,95** (19/20). Seul C14 (four demandé) n’est pas couvert | `evidence/corpus/cat-02-coverage.json` |
| Latence Studio : action clavier → scène redessinée | p50 2 ms · p95 3,4 ms (10 échantillons, conteneur headless) | `evidence/runs/perf-studio.json` |
| Poids du moteur 3D | Environ 750 Ko minifiés (environ 190 Ko gzip), absent des scripts initiaux de `/studio/` | ADR-003, `[L3-ARCH-02]` |
| Exigences (toutes) | 410 : PASS 305 · PARTIAL 10 · FAIL 0 · NOT_RUN 82 · BLOCKED 12 · NOT_APPLICABLE 1 | `docs/TEST_MATRIX.md` |
| Exigences lots L3 et L1/L3 (dont dérivées L3-*) | 87 : **81 PASS** · 5 PARTIAL (§6) · 1 BLOCKED (PRD-ROOM-EXT) | `evidence/runs/matrix.csv` |

### Mesure CAT-02 : avant / après correction du générateur

| Version du générateur | Couverture | Causes |
|---|---|---|
| Première mesure | 0,65 (13/20) | Murs face à face jamais détectés (stratégie parallèle jamais proposée) ; tiroirs posés avant la plaque ou le réfrigérateur, ce qui évinçait des besoins |
| Après correction | 0,95 (19/20) | Détection d’angle corrigée ; les tiroirs ne sont insérés que s’il reste de la place |

**Biais déclaré** : la mesure est faite sur le corpus qui a servi au réglage. Le 0,95 n’est pas une performance attendue sur des cuisines réelles (H-36).

## 5. Défauts trouvés et corrigés pendant le lot

| Défaut | Correctif | Test |
|---|---|---|
| Stratégie parallèle jamais proposée (erreur de calcul d’angle entre murs) | Écart angulaire normalisé | `[L3-AI-02]`, `[L3-AI-09]` |
| Tiroirs placés avant les appareils demandés | Ordre de pose « besoins d’abord » (`runOrder`) | `[L3-AI-09]` |
| Un chevauchement n’était rapporté que sur le second module de la paire : le premier restait sans alerte sur le plan | Le plan marque aussi les modules cités en preuve (`flaggedModules`) | `[L3-UI-02]`, `[L3-E2E-01]` |
| Distances au format français (espace fine insécable, virgule) non reconnues par les tests | Motif élargi | `[L3-RULE-05]` |
| Identifiants de traçabilité erronés (`PRD-T09`, `PRD-A01`, `PRD-A11`) qui créaient des lignes en double dans la matrice | Remplacés par `T09`, `A01`, `A11` ; A01 et A11 passent de NOT_RUN à PASS (tests L2 existants) | matrice |
| Étiquette PDF d’un module étroit qui débordait de son emprise | Étiquette tournée ou omise selon la place | golden F01 |

## 6. Couverture partielle déclarée (PARTIAL, jamais PASS)

| Exigence | Couvert | Restant |
|---|---|---|
| PRD-CAT-01 | 22 variantes génériques : structure, provenance, statut, identifiant stable | Validation des dimensions par Julien (H-34) |
| PRD-CAT-02 | Mesure outillée et reproductible | Corpus réel, non vu pendant le réglage (H-36) |
| PRD-ARC-07 | three.js MIT, rendu WebGL exécuté, comparaison sur les 5 critères (ADR-003) | Colonne « solution sous licence » : [DONNÉE_MANQUANTE] (aucun devis, aucun éditeur contacté) |
| PRD-AI-03, PRD-SEC-08 | Documents traités comme des données ; injection neutralisée sur le protocole et l’adaptateur factice | Aucun modèle de langage réel branché (PRD-AI-05 BLOCKED) |

## 7. Dette et risques résiduels

- **Dimensions génériques non validées** : chaque module affiche « à valider » (R-LAY-009). Un utilisateur pourrait les prendre pour des cotes réelles. Le PDF et le Studio le disent explicitement.
- **Interaction tactile du Studio** : le glisser utilise les Pointer Events, sans test sur un appareil réel. Le plan reste utilisable au clavier et par l’inspecteur. Le mobile n’est vérifié que pour le reflow à 320 px.
- **Couverture CAT-02 surestimée** (corpus de réglage), voir §4.
- **Murs 3D** : épaisseur conventionnelle de 50 mm (H-38). C’est une représentation et non une mesure ; elle n’est pas visible dans le PDF.
- Le PRD §8 conditionne l’ampleur de L3 à G2/G3 ; aucune preuve G2/G3 n’existe (décision de Julien de continuer, consignée dans `PLAN.md`).

## 8. UNKNOWN

- Coût, licence, formats d’export et accessibilité d’une solution 3D sous licence (ADR-003).
- Débattement réel des portes d’appareils : il reste INCONNU (H-35), jamais de faux PASS.
- Ressenti des utilisateurs sur le Studio et sur le parcours assisté (G2).

## 9. Décisions attendues de Julien

1. Valider ou modifier les dimensions du catalogue générique (H-34) et les débattements (H-35).
2. Fournir un corpus réel pour mesurer CAT-02 sans biais (H-36).
3. Fournir et valider les règles techniques de PRD-ROOM-EXT : gaz, ventilation, gaines, sous-pentes, plinthes, seuils, tolérances.
4. Revue visuelle UX-04 du Studio : `evidence/screenshots/l3-studio-*.png`.
5. Faut-il demander un devis à un éditeur 3D sous licence (ARC-07) ? Aucun contact n’est pris sans accord.
