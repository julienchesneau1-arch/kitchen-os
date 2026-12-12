# Registre de réutilisation — KitchenOS

Mis à jour le 10/12/2026 (passe P1.1). Source de vérité des licences et versions : `docs/OSS_REGISTER.csv`. Ce registre dit **ce que KitchenOS fait de chaque brique** : utilisée telle quelle, consultée comme concept, adaptée (code tiers modifié) ou développée spécifiquement. Il est contrôlé par `tests/reuse-ledger.test.ts` ([L5-REUSE-01], [L5-REUSE-02]) : toute dérive par rapport aux `package.json` ou au registre OSS fait échouer `npm run verify`.

Règles appliquées (PRD V8 §2–§3, consigne Julien du 10/12) :
- avant de construire une brique, vérifier les dépôts étudiés en R6–R8 ;
- une brique tierce n'est réutilisée qu'avec un SHA figé et une licence lue au clone ;
- licence absente ou copyleft forte → HOLD, lecture documentaire seulement ;
- « concept consulté » = lecture du code, **aucune ligne copiée** ; l'implémentation KitchenOS est originale et testée ;
- un dépôt n'est cité en concept que s'il a été réellement lu avant la conception du composant (pas de justification a posteriori).

Bilan au 11/12/2026 : **1 composant ADAPTED** (apps/web : deux fonctions d’openPlan3D, MIT, adaptées en P3a2 avec notice dans `THIRD_PARTY_NOTICES.md` ; aucun autre code tiers copié ni modifié).

## 1. Composants KitchenOS

Statuts : `BUILT` = développé spécifiquement · `ADAPTED` = contient du code tiers adapté (SHA et licence permissive exigés) · `REUSED` = composant tiers intégré tel quel.

| composant | statut | dépendances tierces directes | sources consultées ou adaptées (code adapté seulement si statut ADAPTED) | motif |
|---|---|---|---|---|
| packages/domain | BUILT | — | — | modèle canonique, révisions immuables, enveloppe de commandes, registre des règles métier non validées : vérité métier propre à KitchenOS (V8 §2 BUILD : source unique métier) |
| packages/geometry | BUILT | — | — | SAT convexe en mm distinguant contact et pénétration, jugé par les oracles R5 (laboratoire Julien) ; aucune bibliothèque ne fournit la gradation H-12 contact / tolérance / conflit |
| packages/layout | BUILT | — | openPlan3D | aimantation multi-candidats en mm (point fixe, départage par cap, hystérésis), construite en PR2 ; modules de cotation openPlan3D relus en P1.1 avant la cotation P2 : liés aux stores Svelte et au cm, donc non réutilisables tels quels ; chaînes de cotes, cotation extérieure et symboles 2D de P3a1 construits en propre (mm, fonctions pures), aucune dépendance ni code amont |
| packages/rules | BUILT | — | — | règles R-ROOM / R-OPEN / R-LAY versionnées avec preuve et statut UNKNOWN : logique métier validée par Julien (V8 §2 BUILD) |
| packages/catalog | BUILT | — | — | catalogue générique et universel avec provenance par champ, cotes coexistantes et statut SILVER / QUARANTINE : aucun équivalent ouvert ne porte la provenance et l'incertitude |
| packages/catalog-staging | BUILT | — | — | importeur privé du format R9 isolé du web (garde d'architecture) : format propre au projet |
| packages/passport | BUILT | pdf-lib | — | dossier W0, PDF, CSV de ressaisie, manifeste et ZIP stocké ; pdf-lib réutilisé pour le PDF, ZIP écrit en interne |
| packages/assist | BUILT | — | — | assistant déterministe à schéma fermé, sans modèle de langage : protocole propre (V7) |
| packages/materials | BUILT | — | — | bibliothèque limitée d'aspects génériques (intentions esthétiques, jamais matériau, produit ni épaisseur), résolution module → groupe → global, commandes de présentation : textures Poly Haven CC0 consommées comme données (`docs/ASSETS_REGISTER.csv`), aucun code tiers |
| packages/fixtures | BUILT | — | — | corpus SYNTHETIC de test, aucune donnée réelle |
| packages/server | BUILT | @electric-sql/pglite | — | API bac à sable : révisions, idempotence, partages, outbox ; PGlite réutilisé comme base embarquée |
| apps/web | ADAPTED | @fontsource/instrument-serif, @fontsource/source-sans-3, lucide-react, next, react, react-dom, three, @types/react, @types/react-dom, @types/three, autoprefixer, postcss, tailwindcss | openPlan3D, Floorplay | interface KitchenOS (identité « Maison vivante » propre, jetons dans apps/web/lib/tokens.json) sur Next.js, React et three.js réutilisés ; polices OFL auto-hébergées et icônes ISC ; P3a2 : découpe des murs autour des ouvertures et cadrage de caméra adaptés d’openPlan3D (MIT, notice), Floorplay seulement consulté ; P3b1 : pièces paramétriques (`scene3d/parts.ts`) construites en propre, aucun code tiers, aucun dépôt employé |

## 2. Dépôts tiers utilisés ou consultés

Statuts : `UTILISÉ` (décision REUSE au registre OSS) · `CONSULTÉ` (BENCHMARK) · `REJETÉ` (REJECT) · `HOLD` (licence absente ou bloquante).

| dépôt | version ou commit | licence | statut | usage dans KitchenOS |
|---|---|---|---|---|
| next | 16.5.1 | MIT | UTILISÉ | framework web, export statique (ADR-001) |
| Poly Haven | docs/ASSETS_REGISTER.csv (10 jeux, 29 cartes 1K) | CC0-1.0 | UTILISÉ | textures des aspects P3b2b (bois, marbre, béton, sols, enduit) : fichiers choisis à la main, dérivés 1024/512, registre par fichier (auteur, URL, date, sha256) ; aucun code tiers |
| react | 19.3.1 | MIT | UTILISÉ | interface |
| react-dom | 19.3.1 | MIT | UTILISÉ | interface |
| three | 0.187.0 | MIT | UTILISÉ | vue 3D, scène unique (ADR-003) |
| pdf-lib | 1.17.1 | MIT | UTILISÉ | PDF du Passport |
| @fontsource/instrument-serif | 5.3.1 | OFL-1.1 | UTILISÉ | titres (charte Maison vivante), auto-hébergée |
| @fontsource/source-sans-3 | 5.3.2 | OFL-1.1 | UTILISÉ | texte d’interface et cotes, auto-hébergée |
| lucide-react | 1.89.0 | ISC | UTILISÉ | icônes nommées (statuts icône + texte, groupe flottant) |
| @electric-sql/pglite | 0.6.2 | Apache-2.0 | UTILISÉ | base embarquée du serveur bac à sable |
| @playwright/test | 1.63.0 | Apache-2.0 | UTILISÉ | tests de bout en bout |
| typescript | 5.9.3 | Apache-2.0 | UTILISÉ | typage strict |
| vitest | 5.1.2 | MIT | UTILISÉ | tests unitaires |
| fast-check | 4.11.0 | MIT | UTILISÉ | tests de propriété (aimantation, invariance) |
| esbuild | 0.28.2 | MIT | UTILISÉ | build du serveur |
| @types/node | 22.20.7 | MIT | UTILISÉ | typage Node |
| @types/react | 19.3.3 | MIT | UTILISÉ | typage React |
| @types/react-dom | 19.3.0 | MIT | UTILISÉ | typage React DOM |
| @types/three | 0.187.0 | MIT | UTILISÉ | typage three |
| tailwindcss | 3.4.19 | MIT | UTILISÉ | styles |
| postcss | 8.5.34 | MIT | UTILISÉ | styles |
| autoprefixer | 10.4.27 | MIT | UTILISÉ | styles |
| replica-skill | 77c9436fb3d18c3d58169efb8caf4fe906b0dc51 | MIT | UTILISÉ | méthode réécrite en procédure originale (docs/REPLICA_METHOD.md), aucun script exécuté |
| openPlan3D | c8097c1d0fa0db2f7d3d3bc51f1e18c990391e74 | MIT | UTILISÉ | tests amont exécutés en R6 ; modules de cotation relus en P1.1 (aucun code copié) ; P3a2 : `segmentsAroundOpenings` → `wallPieces` et `frameScene` → `frameCorners` adaptés dans apps/web/lib/scene3d avec notice MIT, cas de test transposés ; éditeur Svelte non migré, aucune dépendance ajoutée |
| polygon-clipping | 82b0ac2c35304bfea9cac24eabcbda32a808ee55 | MIT | CONSULTÉ | spike de découpe exécuté en R6 ; réservé aux opérations booléennes si le SAT ne suffit pas, non requis à ce jour |
| Ketchup | ce46249d8d6b1d681bf448822cd36527c6a0c1d8 | Apache-2.0 | CONSULTÉ | licence et structure vérifiées en P1.1 ; l’enveloppe de commandes KitchenOS a été construite en PR2 sans lecture de ce code ; comparaison détaillée NOT_RUN |
| cabinet-drafter | e7b71f3dd7e8cf60c6807cb53e846b720b8a4b35 | MIT | CONSULTÉ | licence vérifiée en P1.1 ; comparaison de nomenclature NOT_RUN |
| WoodworkingShop | 97ea2e13154324ca92e748d514b37a3a357763d5 | MIT | CONSULTÉ | licence vérifiée en P1.1 ; comparaison du registre de commandes NOT_RUN |
| Floorplay | aff3959c58e74e142069b4b7132ac6fc1888ea8d | MIT | CONSULTÉ | licence, commit et dépendances vérifiés en P2b (R3F, drei, zustand, SDK IA, serveur MCP) : aucune intégration ; textures procédurales relues comme candidat P3a, aucun code copié |
| react-planner | efa710e2840f55f4670ceff2c16384a7d43b42bb | MIT | REJETÉ | licence et dépendances vérifiées en P1.1 : non maintenu depuis 2019, React 16 et three 0.94 |
| room-configurator | b7aac661531e3e8182358ee6675ac88feb573ce1 | ABSENTE | HOLD | lecture documentaire seulement |
| Cabe (roomplanner) | a9073b69a0e9bc3cb8262d1cf24cf25363a31ca1 | ABSENTE | HOLD | lecture documentaire seulement |
| cabinet-studio (petervanderwalt) | 761a244cf72cf0554270199f5a815f2e049319f6 | ABSENTE | HOLD | lecture documentaire seulement |
| cabinet-studio (gervdalius-droid) | a46ad4c166b928dc57447f0ddad5688ce0e1f62b | ABSENTE | HOLD | lecture documentaire seulement |
| HomeStudio | 322c3d8ad5f0a4b8a61bd18db94e4abfa0505018 | ABSENTE | HOLD | lecture documentaire seulement |

Les autres lignes du registre OSS (kitchen-planner-3d AGPL, candidats non clonés, earcut) restent HOLD sans lecture de code ; voir `docs/OSS_REGISTER.csv`.

## 3. Limites
- SBOM transitif et CVE des candidats : NOT_RUN (V8-S3 PARTIAL).
- Aucun spike ≤ 2 h exécuté sur un candidat : aucun manque mesuré ne le justifie à ce jour.
- Benchmark commun V8 §4 : NOT_RUN (P7).
