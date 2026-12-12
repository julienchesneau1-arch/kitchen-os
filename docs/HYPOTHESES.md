# Registre des hypothèses — KitchenOS L0/L1

**Statuts**
- **DECLARED** : affirmé par Julien ou le PRD, non vérifié.
- **HYPOTHESIS** : proposition à valider.
- **VERIFIED** : prouvé par une source citée ou un test exécuté.
- **UNKNOWN** : inconnu.

Règle : une hypothèse ne devient VERIFIED qu'avec une preuve (source datée ou test).

## Winner / G0

| ID | Énoncé | Statut | Propriétaire | Preuve / validation |
|---|---|---|---|---|
| H-01 | L'import JSON « Room definition(s) » exige une extension ajoutée au compte Winner | **VERIFIED** (doc officielle, lue le 2026-12-08) | — | G0 §2 S1 |
| H-02 | Un schéma public du JSON d'import est disponible | **UNKNOWN** : aucun schéma ni exemple lié sur la page officielle | Julien → éditeur | G0 §5, demande 1 |
| H-03 | L'import IFC n'accepte que des IFC exportés par Autodesk Revit, après activation par le support | **VERIFIED** | — | G0 §2 S2 → voie exclue |
| H-04 | .prw et .drw sont des formats de transfert entre installations Winner : ne pas les fabriquer | **VERIFIED** + règle PRD | — | G0 §2 S3 |
| H-05 | L'import .egi exige une extension, possiblement payante | **VERIFIED** | — | G0 §2 S4 |
| H-06 | Les portes et fenêtres importées en JSON prennent les paramètres par défaut de Winner (perte d'attributs probable) | **VERIFIED** (doc) ; ampleur **UNKNOWN** | CTO | Protocole G0 §4, T16 |
| H-07 | Winner exporte le plan en DXF, ce qui permet un diff automatisé de coordonnées | **VERIFIED** (doc S5) ; diff non testé | CTO | Protocole G0 §4 |
| H-08 | Prix de l'extension, droit d'intégration commerciale, restrictions | **UNKNOWN** | Julien | G0 §5 |

## Géométrie et saisie

| ID | Énoncé | Statut | Propriétaire | Preuve / validation |
|---|---|---|---|---|
| H-09 | Repère local en mm, x à droite et y en haut ; murs en sens antihoraire, intérieur à gauche ; angle intérieur saisi **en fin de mur** | HYPOTHESIS (convention CTO, réversible) | CTO ; test UX par Julien | Tests T01–T04, L1-PROP |
| H-10 | La position d'une ouverture se mesure du début du mur au premier tableau | **DECLARED** (validé par Julien le 2026-12-08) | Julien | Libellé UI ; R-OPEN-001 |
| H-11 | Résolution des longueurs : mm entiers | HYPOTHESIS | Julien | Validation `integer_mm` |
| H-12 | Tolérance de fermeture : 1 mm. C'est une tolérance de **sérialisation**, pas de métré. **Implantation (10/12, D-R11-13)** : contact exact = OK ; 0–1 mm = « à vérifier » (UNKNOWN, jamais validé) ; > 1 mm = conflit | **DECLARED** (validé par Julien le 2026-12-08 ; gradation validée le 2026-12-10) | Julien | `DEFAULT_PARAMS.closureToleranceMm`, R-ROOM-002 v1.0.1 ; `layoutToleranceMm`, R-LAY-* v1.1.0, [L5-OR-04] |
| H-13 | Tolérance sur la somme des angles : 0,01° | HYPOTHESIS | CTO | R-ROOM-003 |
| H-14 | Suspicion d'unité cm si tous les murs mesurent moins de 1000 mm, ou si un mur est inférieur à 0,125 × la médiane | **DECLARED** (validé par Julien le 2026-12-08) | Julien | R-UNIT-001 v1.0.1 (`DECLARED_OWNER`), T06 ; faux positifs possibles sur petites pièces |
| H-15 | Les angles d'un gabarit (90° / 270°) sont des suppositions, signalées jusqu'à confirmation | DECLARED (PRD : pas d'hypothèse silencieuse) | CTO | R-ROOM-004, L1-DOM-06 |
| H-16 | Un changement de niveau n'est pas dessiné en 2D. Il est signalé et bloque l'export technique, pas l'exploration | DECLARED (A07) | Julien | R-LEVEL-001, A07 |
| H-17 | Hauteur sous plafond unique par pièce (pas de rampant ni de soffite en L1) | HYPOTHESIS | Julien | Modèle `ceilingHeightMm` |
| H-18 | En L1, les obstacles sont plaqués contre un mur. La collision avec d'autres murs n'est pas vérifiée | HYPOTHESIS / dette | CTO | R-OBS-001/002 |
| H-19 | Échelles d'impression 1:10 à 1:200 sur A4 paysage | HYPOTHESIS | Julien (usage pro) | L1-PASS-06 |

## Produit, économie, qualité (PRD — non testé en L1)

| ID | Énoncé | Statut | Propriétaire | Validation prévue |
|---|---|---|---|---|
| H-20 | Passage libre de 900 mm entre linéaire et îlot = **cible de confort**, jamais conformité PMR (D08) | DECLARED | Julien | Règles de passage en L3 (M03-01/02) ; source réglementaire à fournir |
| H-21 | Abonnement par point de vente à 99 / 199 / 299 EUR HT (D05) | HYPOTHESIS | Julien | Pilote L6/L7 ; non utilisé en L1 |
| H-22 | Gain de temps de rendez-vous ≥ 30 % net médian (210 → 105 min, ambitieux) (D06) | HYPOTHESIS | Julien | Chronométrage pilote L7 |
| H-23 | Interaction p95 < 100 ms sur un desktop de référence déclaré | HYPOTHESIS (PRD §9, non SLA) | CTO ; matériel de référence fourni par Julien | Mesuré en conteneur headless (L1-PERF-01) ; desktop de référence **UNKNOWN** |
| H-24 | Budget déclaré en centimes entiers, base TTC ou HT, purement déclaratif | HYPOTHESIS | Julien | M05-01, T27 |
| H-25 | Stockage local au navigateur acceptable pour le laboratoire L1 (aucun compte, aucun serveur) | HYPOTHESIS → **remplacée en L2** par ADR-002 (brouillon local + serveur bac à sable) | Julien (données) | ADR-001 ; ADR-002 |

## Technique / organisation

| ID | Énoncé | Statut | Propriétaire | Validation |
|---|---|---|---|---|
| H-26 | Next 16.5.1 en export statique est acceptable à la place de « Next 14 » par défaut (CVE critiques sur 14.x) | HYPOTHESIS (décision CTO réversible) | CTO ; information de Julien | `evidence/runs/npm-audit.log` |
| H-27 | KitchenOS vit dans un dépôt privé dédié, et non dans CAO-LEGO | **DECLARED** (décision Julien le 2026-12-08) | Julien | Dépôt privé `julienchesneau1-arch/kitchen-os` ; historique conservé (`git subtree split`) |
| H-28 | L'éditeur de Winner ouvre à un tiers comme KitchenOS l'import JSON de relevé de pièce (extension Room Survey), comme il l'a fait pour SimpliPlan | **UNKNOWN** (demande à envoyer par Julien, décision du 2026-12-08) | Julien (contrat) | Réponse écrite de l'éditeur à la demande `docs/G0_WINNER_REPORT.md` §5.1 |
| H-29 | Sans intégration, une fiche de ressaisie ordonnée (dans l'ordre de saisie d'un logiciel de conception) réduit le temps de ressaisie chez le pro | HYPOTHESIS (fiche livrée, gain **non mesuré**) | Julien (test métier) | Chronométrage pro : ressaisie depuis croquis vs depuis la fiche ; aucun chiffre avant mesure |

## Découverte, partage, bac à sable (L2)

| ID | Énoncé | Statut | Propriétaire | Validation prévue |
|---|---|---|---|---|
| H-30 | Les listes d'options de la découverte suffisent pour un premier entretien. Horizon : < 3 mois, 3–6, 6–12, > 12 mois. Usages : 7 choix. Rangement : plus / autant / moins qu'aujourd'hui. Arrière-cuisine : 3 choix. Priorités : indispensable / souhaité / optionnel / non tranché. Appareil : conservé / remplacé / ajouté. « Je ne sais pas » toujours possible | HYPOTHESIS (aucun entretien réel) | Julien | Entretiens G2 ; libellés dans `packages/passport/src/labels.ts`, modifiables sans migration |
| H-31 | Partage : expiration 14 jours par défaut, 30 jours au plus. Consentement versionné `consent-share/0.1`, texte affiché tel qu'enregistré | HYPOTHESIS | Julien (règle métier, RGPD) | `SHARE_POLICY` (`packages/domain/src/policy.ts`), `[L2-API-10]`, `[L2-API-12]` |
| H-32 | Quotas : 10 Mio par fichier, 30 fichiers et 100 Mio par projet, corps JSON 1 Mio. Types : JPEG, PNG, WebP, PDF (pas de SVG ni de HEIC en L2) | HYPOTHESIS | Julien (coûts de stockage) | `SERVER_QUOTAS`, `[L2-FILE-03]`, `[L2-FILE-04]` ; HEIC à décider (photos iPhone) |
| H-33 | Réseau de test PERF-02 = profil « Slow 4G » de Lighthouse (RTT 150 ms, 1,6 Mbit/s descendant, 750 kbit/s montant, CPU ×4), 10 chargements à froid par écran, Chromium headless en conteneur | HYPOTHESIS (le PRD dit « réseau de test documenté » sans le fixer) | CTO ; validation Julien | `[L2-PERF-01]`, `evidence/runs/perf-l2.json` ; mesure en conteneur, pas sur un appareil réel |

## Implantation, catalogue générique, assistant (L3)

| ID | Énoncé | Statut | Propriétaire | Validation prévue |
|---|---|---|---|---|
| H-34 | Catalogue générique de 22 variantes (CAT-01 : 15–25). Bas : profondeur 600, hauteur 870, posés au sol. Hauts : profondeur 350, hauteur 720, posés à 1450. Hotte : emprise 600 × 350 × 400, posée à 1550. Colonnes : 600 × 600 × 2150. Îlot : 1200 × 900 × 870. Fileur : 50 mm. Aucune marque, aucun prix | HYPOTHESIS (proposition CTO, statut `to_validate`) | Julien (dimensions) | `GENERIC_CATALOG` (`packages/catalog/src/index.ts`) ; R-LAY-009 affiche « dimensions génériques non encore validées » tant que Julien n’a pas validé |
| H-35 | Débattement de façade. Porte : largeur du vantail (moitié pour 2 portes). Tiroir : course de 500 mm. Appareil : **inconnu** (jamais de faux PASS). Angle : partie aveugle de 600 mm, porte de 300 mm | HYPOTHESIS | Julien | `[L3-RULE-04]`, `[L3-CAT-01]` ; à confirmer pour chaque gamme réelle |
| H-36 | CAT-02 : cible de 80 % des implantations simples couvertes. Mesure sur 20 cas **synthétiques** (C01–C20) : 0,65 avant correction du générateur, 0,95 après. Biais : le corpus de mesure est aussi le corpus de réglage | HYPOTHESIS (aucun corpus réel) | Julien (corpus réel) | `evidence/corpus/cat-02-coverage.json`, `[L3-AI-09]` ; mesure à refaire sur un corpus réel non vu |
| H-37 | Interaction du Studio. Aimantation au mur si le centre du module est à moins de 200 mm de sa position adossée (jamais pour un îlot). Pas clavier : 10 mm (100 mm avec Maj). Rotation : ±90° au clavier, valeur libre au centième dans l’inspecteur | HYPOTHESIS (choix d’ergonomie réversible) | CTO ; avis Julien | `[L3-UI-07]`, `[L3-E2E-01]` ; entretiens G2 |
| H-38 | En 3D, les murs sont affichés avec une épaisseur conventionnelle de 50 mm, extrudée vers l’extérieur depuis la face intérieure du relevé (0 mm d’intrusion dans la pièce depuis P3a2). C’est une représentation, pas une donnée du relevé (l’épaisseur n’est pas mesurée) | HYPOTHESIS | CTO | `WALL_DISPLAY_THICKNESS_MM` (`apps/web/lib/scene3d/geometry.ts`, remplace `three-scene.ts` supprimé en P3a2, D-R11-41) |
| H-39 | Migration à la lecture v2 → v3 : la date de migration est celle de la création de la révision (déterministe). Le stockage n’est jamais réécrit | DECLARED (ADR-003 §3) | CTO | `[L3-MIG-03]` |
| H-40 | En 3D (P3b1), les meubles posés au sol (hors hotte) ont un socle affiché de 100 mm de haut, en retrait de 50 mm sous la façade, dans l’enveloppe du module. Convention d’affichage, pas une donnée : la hauteur réelle du socle relève du fabricant (BR-HEIGHTS-PLINTH ouverte) | HYPOTHESIS | CTO (Julien pour la valeur métier) | `DISPLAY.plinthMm` (`apps/web/lib/scene3d/parts.ts`), `[PRD-G4-01]` |
| H-41 | En 3D, une façade a 19 mm d’épaisseur, prise DANS la profondeur du module ; joint de 3 mm entre façades et entre meubles adjacents. Convention d’affichage, jamais exportée | HYPOTHESIS | CTO | `DISPLAY.frontThicknessMm`, `DISPLAY.jointMm`, `[PRD-G4-02]` |
| H-42 | En 3D, le plan de travail est affiché avec 30 mm d’épaisseur AU-DESSUS de l’enveloppe (la hauteur du catalogue générique exclut le plan), sans débord : le débord canonique (`worktopOverhangMm`) n’est pas encore transporté par la scène | HYPOTHESIS | CTO | `DISPLAY.worktopMm`, `[PRD-G4-01]` |
| H-43 | Poignées (style) : barre de 128 mm en saillie de 30 mm (≤ 35 mm), bouton de 25 mm, profil de 20 mm, centrés sur chaque vantail ; prise à 40 mm du bord haut (meuble bas), du bord bas (meuble haut), à 1 050 mm du sol (porte de colonne). Gorge : 40 mm, en retrait de 12 mm. Valeurs d’affichage, ni ergonomie ni norme | HYPOTHESIS | CTO | `HANDLE`, `[PRD-G4-05]` |
| H-44 | Hauteurs des rangées de façades, faute de cotes : poids 1 pour un tiroir, 2 pour un coulissant, 3 pour la zone de portes (ex. 1 tiroir + 2 coulissants = 1:2:2) | HYPOTHESIS | CTO (Julien pour les cotes réelles) | `frontRows`, `[PRD-G4-03]` |
| H-45 | Crédence (style) : affichée seulement entre le dessus du plan et le dessous d’un meuble haut ou d’une hotte adossés à la même ligne de mur (tolérance 1 mm), sur leur recouvrement ; sans meuble haut, aucune crédence (hauteur inconnue, baie possible) | HYPOTHESIS | CTO | `splashbacks`, `[PRD-G4-07]` |
| H-46 | Compatibilités des compositions génériques (D-R11-52), en attendant BR-FRONT-COMPOSITION : meubles bas et îlot → toutes ; meubles hauts, colonnes et sous-évier → portes seules ; meuble sous plaque → comme un meuble bas ; angle, appareils (lave-vaisselle, four, réfrigérateur, hotte) et fileur → non modifiables ; vantail entre 300 et 600 mm (extrêmes des variantes génériques existantes). Proposition CTO, ni norme ni donnée fabricant | HYPOTHESIS | CTO (Julien pour la règle métier) | `CTO_COMPOSITION_POLICY`, `compositionTarget` (`packages/catalog/src/compositions.ts`), `[PRD-G5-03]` |
| H-47 | Rugosité d’affichage par finition choisie : mat 0,85, satiné 0,5, brillant 0,15 (`FINISH_ROUGHNESS`) ; avec une carte de rugosité, facteur ajusté pour viser la même valeur moyenne. Convention de rendu, ni mesure ni donnée fabricant | HYPOTHESIS | CTO | `packages/materials/test/materials.test.ts`, `[PRD-G5-08]` |
| H-48 | Sans fenêtre connue, la lumière du jour et de fin de journée vient du quadrant (−x, −y) de la pièce (`DEFAULT_SUN_AZIMUTH`) ; avec une fenêtre, elle entre par la première fenêtre connue. Convention d’affichage, aucune orientation géographique supposée | HYPOTHESIS | CTO | `apps/web/lib/scene3d/looks.test.ts`, `[PRD-G5-10]` |
| H-49 | Palier de qualité de départ (`initialTier`) : palier 1 (textures 512, sans normales ni ombres) si `MAX_TEXTURE_SIZE` < 4096, ≤ 2 cœurs, ≤ 2 Go de mémoire, ou pointeur tactile principal avec ≤ 4 Go ; sinon palier 0. Descente automatique ensuite inchangée (p95 > 33 ms). Seuils non validés sur appareils physiques (PRD-G2-04 BLOCKED) | HYPOTHESIS | CTO (Julien pour les appareils) | `apps/web/lib/scene3d/looks.test.ts`, `[PRD-G5-12]` |
