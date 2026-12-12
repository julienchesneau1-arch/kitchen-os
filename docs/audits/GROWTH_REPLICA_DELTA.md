# Audit delta — dossier d'intégration R4 (Growth R2, Replica R3, kit de marque candidate R1) contre le dépôt

Date : 2026-12-11, mis à jour le 2026-12-12 après la fusion et la validation de P3b2 (PR #11, main 8484952). Audit en
lecture seule : aucun code produit modifié par cet audit. Le dossier complète le masterbrief R11 et
les PRD ; il ne les remplace pas (hiérarchie du dossier : autorisations / confidentialité / vérité / budget / décisions Julien
→ reprise du 11/12 et ADR → addenda métier → Growth / Replica / marque). En cas de conflit : règle la plus sûre.

Le dossier n'est pas copié dans le dépôt (public) : ni le ZIP, ni les produits de référence nommés par son benchmark, ni le nom,
les MP4 ou les PNG de la marque candidate (disponibilité juridique non vérifiée, D-R11-60). Seuls des identifiants de gates et des
constats sont repris ici ; la marque est désignée « marque candidate ».

## 1. Point de reprise (contrôlé, pas de redémarrage)

| Élément | Constat |
|---|---|
| Passe active | P3b2 fusionnée (PR #10 façades, PR #11 matières et ambiances) et validée par Julien le 12/12 ; passe courante : PR d'audits (documentation seule) |
| Ordre suivant (Julien, message R4) | audit Surface Engine R4 (`docs/audits/SURFACE_ENGINE_R4.md`) → P3c Living Engine → P3d visite par clics → gate P3 ; aucune P4 avant le gate |
| Matrice | `execution/TRACEABILITY.csv` : 709 exigences, PASS 497 · PARTIAL 57 · FAIL 0 · NOT_RUN 123 · BLOCKED 29 · N/A 3 (EV-R11-P3B2B-11) |
| Dépôt | PUBLIC (D-R11-01) : aucune donnée privée, aucun catalogue R12, aucune maquette |

## 2. Tests autonomes du kit (hors dépôt, copie isolée, relancés le 12/12)

| Suite | Résultat | Portée |
|---|---|---|
| Growth R2 `seo.test.mjs` + `cohorts.test.mjs` | 18/18 | module de référence ; ne prouve rien sur le produit |
| Replica R3 `assets.test.mjs` | 8/8 | idem |
| Kit de marque R1 `src/test.cjs` | 232 assertions | géométrie du logo et images clés ; aucun rendu MP4 relancé (`sharp` non installé) |

Node v22.23.5, archive d'origine décompressée dans un dossier neuf hors dépôt, aucune dépendance installée (EV-R11-AUD-04). Ces
26 tests (+ 232 assertions) ne sont pas une preuve d'intégration : aucun statut de la matrice n'en dépend.

## 3. Tableau EXISTE / ADAPTER / DIFFÉRER / BLOCKED

Légende : EXISTE = couvert par le dépôt avec test ; ADAPTER = brique existante à étendre dans une passe prévue ;
DIFFÉRER = passe ultérieure du masterbrief ; BLOCKED = décision ou ressource externe.

| Brique du dossier | Passe (mapping du dossier) | Statut | Existant réel (chemin, test) | Justification |
|---|---|---|---|---|
| Studio = mode Create, commandes annulables, mm | P2/P4 | EXISTE | `apps/web/lib/studio-session.ts`, `history.ts` ; `studio-session.test.ts`, E2E `p2-studio` | aucune refonte ; H-12 inchangé |
| Contact exact OK, 0–1 mm REVIEW, > 1 mm conflit ; inconnu ≠ 0 | P2 | EXISTE | `packages/rules`, `packages/geometry` (H-12) | règle déjà en place, rien à dupliquer |
| Sauvegarde locale, reprise, révisions immuables | P4/P6 | EXISTE (partiel) | `apps/web/lib/workspace.ts`, `sync.ts`, `/reprendre/` ; V9-S17 PASS, V7-14 PARTIAL, V5-U11 PARTIAL | reprise multi-appareils non prouvée (R25/R26 NOT_RUN) |
| Lien de partage révocable, expiration | P4/P6 | EXISTE (bac à sable) | `packages/server/src/service.ts` (`share_grants`, 410) ; T30, PRD-TR-03, PRD-SEC-13 PASS | serveur local seulement ; aucune publication |
| Partage ≠ publication indexable (opt-in distinct) | P4 | DIFFÉRER | rien | aucune page publique indexable n'existe ; nouvelle exigence à rattacher à V5-U10 / PRD-SEC-13 |
| W0 : PDF, visuels, CSV, JSON, manifeste d'un même instantané | P6 | EXISTE | `packages/passport/src/{w0,pdf}.ts` ; goldens W0, `presentation-outputs.test.ts` | W0 neutre ≠ compatible Winner (inchangé) |
| Manifeste d'assets : droits, provenance, empreinte, invalidation par version | P3/P4 | EXISTE (textures) / ADAPTER | `docs/ASSETS_REGISTER.csv`, `tests/assets-register.test.ts` (sha256 recalculés, URL, licence) | A08 couvert pour les textures CC0 ; usages permis (`seo`, `social`, `export`) et retrait à ajouter quand une publication existera |
| Asset Engine sans nouveau moteur, déco hors BOM / Winner / hash | P3 | EXISTE (contrat) / À FAIRE P3c | `geometryHash` exclut la présentation (`presentation.test.ts`, V7-09 et V9-S09 PASS) ; Living Engine planifié | P3c, après accord sur l'ordre |
| Vignette fidèle depuis caméra déterministe (A07) | P4 | ADAPTER | captures E2E `evidence/screenshots/p3b2/` (même scène) | vignette produit absente ; même moteur, pas de second rendu |
| Visite par clics, sans WebXR ni serveur GPU | P3d | DIFFÉRER (planifiée) | — | inchangé |
| Surface Engine | P3 selon priorité réelle | AUDITÉ / DIFFÉRER | `docs/audits/SURFACE_ENGINE_R4.md` (tests R4 55/55 hors dépôt, proposition S0..S6) | ne pas remplacer three, un seul validateur (Ajv rejeté) |
| 3 modèles canoniques modifiables + lien profond | P4 | ADAPTER | `packages/fixtures/src/layout.ts` (LIN, L, U, ILOT, OBL synthétiques), `evaluateProject` | modèles déjà générés par le moteur ; manque l'entrée `/studio/?modele=` et la vérification « aucune collision bloquante » à la publication (A03, A04) |
| 12 pages publiques FR/EN, canonical, hreflang, sitemap, robots, noindex des brouillons | P4 | DIFFÉRER | export statique Next (`output: 'export'`, `trailingSlash: true`) ; `robots: noindex` global (bac à sable) | faisable sans migration (HTML statique au build) ; domaine non choisi |
| i18n FR/EN (dictionnaire, ICU, Intl) | P4 | DIFFÉRER | interface entièrement en français, textes en dur ; `<html lang="fr">` | refonte des textes = lot dédié ; pages publiques d'abord, Studio ensuite |
| mm ↔ pouce aller-retour (G13) | P4 | DIFFÉRER | domaine en mm entiers ; aucun affichage en pouces | affichage seulement, jamais dans le modèle |
| Mesure par cohortes consenties (R23, R24, R32, R33) | P4/P7 | DIFFÉRER / BLOCKED | aucun traceur ; aucune base légale définie | aucune collecte sans base autorisée ; module de cohortes = référence |
| Définition « projet utile » (activation) | P4 | ADAPTER | `evaluateProject` (collisions bloquantes), révisions | fonction pure possible sans collecte |
| Budget JS public ≤ 150 KiB gzip (G10) | P4 | ÉCART MESURÉ | build de main 8484952 : accueil `/` 185,6 KiB gzip JS initial (9 fichiers), 6,1 KiB CSS ; `/studio/` 258,2 KiB ; aucun bundle 3D au chargement initial (chunk 3D à la demande) | exception à chiffrer ou réduire avant toute page publique |
| Assistant facultatif, borné, sans IA payante | P5 | EXISTE (protocole) | `packages/assist` | inchangé |
| Connect : partenaires actifs, aucun envoi sans accord, RDV sans plan | P6 | EXISTE (bac à sable) / DIFFÉRER | outbox `/sandbox/outbox/`, consentements L2 ; M04-03, T19 PASS | RDV sans plan à vérifier en P6 |
| Winner W1 réel | P6 | BLOCKED | — | instance licenciée et accord requis ; W2 / W3 HOLD |
| Tests humains FR/EN, 5 pros | P7 | BLOCKED | — | NOT_RUN ; aucun résultat acquis |
| Marque candidate (logo, animation, palette) | après approbation | BLOCKED | Maison vivante (`apps/web/lib/tokens.json`, polices OFL) | disponibilité juridique non vérifiée ; palette différente de Maison vivante ; aucun renommage de routes, paquets ni base |
| Distribution sociale, IndexNow, Search Console | P4+ | BLOCKED | — | aucun compte, aucune publication, aucun déploiement sans accord ; 0 € |

## 4. Contradictions et résolutions (règle la plus sûre)

1. **Identité** : la reprise conserve Maison vivante (couleurs, polices R11) ; le kit propose une palette différente pour la marque
   candidate. → Maison vivante reste la seule identité du produit ; la marque candidate n'entre qu'après approbation (et
   vérification juridique), en mot-symbole et animation facultative, sans toucher aux routes, paquets ni données ; son nom n'est
   pas écrit dans le dépôt public d'ici là (D-R11-60).
2. **Racine du site** : Growth propose `/fr/…` et `/en/…` ; le produit sert `/studio/`, `/room/`, `/matieres/`… sans préfixe.
   → Les routes métier ne sont pas indexables et restent inchangées ; les futures pages publiques s'ajoutent sous `/fr/` et
   `/en/` (additif, aucune migration).
3. **Indexation** : le gabarit racine impose `noindex` (bac à sable). → Correct tant que rien n'est approuvé ni déployé ; une
   page publique ne pourra lever le `noindex` qu'avec preuve d'approbation (manifeste validé, G01–G03).
4. **Rendu** : Growth prévoit SSR ou prérendu. → Le dépôt est un export statique : HTML lisible sans JS au build (G04) sans
   serveur Next ni migration.
5. **Budget JS public** : 150 KiB gzip visés, 185,6 KiB mesurés sur l'accueil actuel. → Écart chiffré, à traiter avant la
   première page publique (pages éditoriales sans composants interactifs, ou exception approuvée) ; jamais masqué.
6. **Domaine** : `example.invalid` est un gabarit interdit en production ; aucun domaine choisi. → URL canoniques et sitemap
   seulement en test sur une origine de fixture ; BLOCKED en production.
7. **Robots et robots d'entraînement** : choix éditorial (autoriser la recherche, bloquer l'entraînement par défaut) à faire
   confirmer par Julien ; aucune promesse d'inclusion.
8. **Dépôt public** : un contenu éditorial, des captures de projets réels ou des données de partenaires ne doivent pas y entrer ;
   les exemples restent synthétiques (fixtures existantes).

## 5. Rapprochement des gates avec la matrice (aucun doublon, aucun PASS sans preuve)

| Gates du dossier | IDs existants rapprochés | Statut actuel | Nouveaux IDs proposés |
|---|---|---|---|
| G09, A11, R34 (partage révocable) | T30, PRD-TR-03, PRD-SEC-13, V6-T12 | PASS / PARTIAL (bac à sable) | — |
| A05, R25 (reprise atomique, rechargement) | V9-S17, V7-14, V5-U11 | PASS / PARTIAL | — |
| A06, R27 (variantes non destructives) | PRD-PAR-E (variantes de matières P3b2b) | PASS (P3b2b) | variantes d'implantation : à rattacher à PRD-PAR-E |
| A01, A02, A16, G21 (moteur et suite inchangés) | L1-ARCH-*, H-12, `npm run verify` | PASS par passe | — |
| A08, A09 (droits, invalidation) | PRD-G5-06 (registre des textures) | PARTIAL (P3b2b) | usages permis par asset : à l'ajout d'une publication |
| A12, A10 (export utile, sans PII) | PRD-DOS-01, PRD-S08, PRD-SEC-* | PARTIAL / PASS | — |
| G01–G08, G12–G16, R29–R31 (public, i18n, modèles) | V5-U01, V5-U02, V5-U04 (NOT_RUN) | NOT_RUN | PRD-UF-G01…G16 (lot P4), rattachés à V5-U01/U02/U04 |
| G17, R23, R24, R32, R33 (mesure) | — | NOT_RUN | PRD-UF-R23…R33 (P4/P7), BLOCKED tant qu'aucune base légale |
| G10, A14 (performance publique) | PRD-G5-12 (PARTIAL), L7-PERF-02 / 03 (PASS), harnais `npm run perf:3d` | PARTIAL | budget public : PRD-UF-G10 |
| G20, A15, R38 (coût 0, VPS) | — | NOT_RUN | PRD-UF-G20 (mesure VPS avant tout cron) |
| A17, A18, R35, R36 (tests humains, 5 pros) | PRD-G2-05, V6 recette | NOT_RUN / BLOCKED | — (existants) |

Les nouveaux IDs ne seront inscrits qu'avec le lot qui les teste, pour ne pas créer de NOT_RUN orphelins.

## 6. Dépendances candidates (aucune ajoutée)

| Candidat | Décision | Motif |
|---|---|---|
| i18next ou FormatJS | DIFFÉRER (P4) | `Intl` natif suffit pour nombres et dates ; dictionnaire JSON maison testable d'abord |
| axe-core, Lighthouse CI | DIFFÉRER (P4) | Playwright existant couvre déjà clavier et 44 px ; ajout seulement si gain mesuré |
| linkinator ou lychee | DIFFÉRER (P4) | un seul vérificateur, au moment des pages publiques |
| Ajv | REJETER pour l'instant | validateurs maison stricts (`packages/domain/src/validate.ts`) : pas de second mécanisme |
| Dexie / localforage | REJETER pour l'instant | stockage local existant suffisant (V9-S17 PASS) |
| glTF-Transform, sharp | DIFFÉRER | pas d'export GLB ; dérivés d'images déjà produits par `scripts/assets/derive_textures.py` |
| Yjs | DIFFÉRER | collaboration temps réel hors périmètre ; ne garantit pas les invariants géométriques |
| Umami, Plausible, GrowthBook | DIFFÉRER / BLOCKED | serveur ou consentement supplémentaires ; aucune collecte sans base |

## 7. Plan de PR bornées (aligné sur l'ordre du masterbrief)

| # | PR | Contenu | Gate d'entrée |
|---|---|---|---|
| 1 | P3b2b — **fait** (PR #11) | matières, ambiances, perf p3b2, mutations, verify ; P3b2 validée par Julien le 12/12 | — |
| 2 | Audits (documentation seule) — **PR courante** | `docs/audits/SURFACE_ENGINE_R4.md` + ce document ; aucune ligne de produit | P3b2 validée (fait) |
| 3 | P3c Living Engine | décor déterministe, hors BOM / W0 / hash ; manifeste d'assets réutilisé | accord de Julien sur l'ordre R4 / P3c |
| 3 bis | S0–S1 Surface Engine | schéma additif `content.surfaces?`, contours 2D / 3D (détail : audit R4 §7) | gate P3 et accord de Julien (variante : S0 seule avant P3c) |
| 4 | P3d visite par clics + gate P3 | inchangé | P3c fusionnée |
| 5 | P4-a fondations publiques | manifeste de pages, métadonnées, sitemap, robots, noindex, 404 au build statique ; budget JS public ; tests G01–G06 | gate P3 + domaine choisi (sinon origine de fixture et noindex) |
| 6 | P4-b modèles et lien profond | 3 modèles synthétiques depuis les fixtures, `/studio/?modele=`, contrôle sans collision bloquante, définition « projet utile » pure | P4-a |
| 7 | P4-c FR/EN | dictionnaire, `Intl`, pseudo-localisation, mm ↔ pouce affichage seul | P4-a ; traductions relues par un humain |
| 8 | P4-d partage et publication | opt-in de publication distinct du partage, vignette fidèle | P4-b |
| 9 | P4-e mesure | cohortes hors ligne sur événements consentis, sans traceur | base légale validée (BLOCKED) |

## 8. Décisions attendues de Julien (bloquantes pour les lots 5 à 9 seulement)

- marque publique (marque candidate, disponibilité juridique non vérifiée) et domaine ; son nom figure dans l'historique Git public
  (commit d4bc676, `execution/STATE.md`, retiré de l'arbre courant) : purge de l'historique ou passage en privé à décider ;
- passage du dépôt en privé avant tout contenu éditorial ;
- politique robots (recherche autorisée, entraînement bloqué par défaut) ;
- base légale et outil de mesure (aucun par défaut) ;
- rédaction et relecture humaines FR / EN des pages.
