# Audit de compatibilité — Surface Engine R4 contre le dépôt KitchenOS

Date : 2026-12-12. Base auditée : `main` 8484952 (P3b2 fusionnée, PR #11). Commanditaire : Julien (message R4 du 11/12, validation
de P3b2 le 12/12). **Audit en lecture seule : aucune ligne de produit, aucune dépendance et aucune exigence ajoutées.** Rien de ce
qui suit n'est une validation industrielle : les règles du dossier sont candidates (REVIEW) et le restent.

## 1. Provenance et confidentialité

- Dossier reçu : archive de 14 fichiers (README R1–R2, INTEGRATION R3, R4_HANDOFF, `policy.json`, registre de 39 familles de
  matériaux, 27 règles candidates, prototype `engine.mjs` (contrôle de débord) et `geometry.mjs` (surfaces), 2 fichiers de tests,
  `package.json` et `package-lock.json`, résultats et audit npm d'origine).
- Lecture par `unzip -p` ; exécution dans une copie isolée hors dépôt (§2). **L'archive n'est pas copiée dans Git.**
- Le registre, les règles candidates et les noms de tests citent des fabricants, des produits et des documents commerciaux.
  Dépôt PUBLIC (D-R11-01) : aucun de ces noms n'est reproduit ici ; les résultats sont rapportés par catégorie. Une liste de termes
  tirée du registre et des règles (58 termes, hors Git) sert au scan de fuite de cette PR (EV-R11-AUD-05).

## 2. Tests du dossier, exécutés hors dépôt

Environnement : conteneur cloud (voir EVIDENCE), Node v22.23.5, npm 10.9.9 ; `npm ci --ignore-scripts` (versions verrouillées,
aucun script d'installation dans le verrou) puis `node --test *.test.mjs`.

| Fichier | Tests | Réussis | Échoués | Durée | Contenu (catégories, sans noms de marque) |
|---|---|---|---|---|---|
| `engine.test.mjs` | 44 | 44 | 0 | 82 ms | seuils ±1 mm sur 7 couples produit × épaisseur candidats (21) ; débords invalides −1, NaN, ∞, 300 non entier, null, absent (6) ; découpes candidates (5) ; support manquant sans déverrouillage, surface secondaire ≠ porte-à-faux, ratio, ancrage connu / inconnu, « pas de source, pas d'allégation » ; zéro admis, null refusé, débord fractionnaire refusé, rayon négatif et entraxe invalide refusés ; aucun état « approuvé fabrication » |
| `geometry.test.mjs` | 11 | 11 | 0 | 1 164 ms | aires L et U exactes ; 2 découpes ; découpes chevauchantes, au bord, jointives et dimensions malformées refusées ; dimensions du maillage three ; 10 000 cas générés (graine fixe) ; 1 000 permutations d'union ; franchissement de bord à 0,01 mm détecté |
| **Total** | **55** | **55** | **0** | 1,19 s | identique au résultat livré dans le dossier (55/55) |

`npm audit` : 0 vulnérabilité (10 paquets). Limites déclarées par le dossier et confirmées à la lecture : géométrie limitée aux
rectangles et unions de rectangles, aucun arc, aucun banc navigateur, aucune géométrie réelle d'appuis ; le contrôle de débord
reçoit des valeurs saisies, il ne les dérive pas de la géométrie. **Ces 55 tests ne prouvent rien sur KitchenOS** : aucun statut
de la matrice n'en dépend.

### Mesures des dépendances du prototype (Node, hors navigateur, indicatives)

| Paquet | Version | Licence | Taille installée | Fichier livrable (brut / gzip -9) | Présent dans KitchenOS |
|---|---|---|---|---|---|
| three | 0.187.0 | MIT | 21,0 Mo | — | **oui, même version** (`apps/web`) |
| fast-check | 4.11.0 | MIT | 1,5 Mo | développement seulement | **oui, même version** (racine) |
| clipper2-ts | 3.0.0 | BSL-1.0 | 1,6 Mo | `clipper2.min.mjs` 108 944 / 30 469 o | non |
| manifold-3d | 4.0.0 | Apache-2.0 | 0,8 Mo | `manifold.wasm` 601 953 / 225 360 o + `manifold.js` 87 465 / 20 345 o | non |
| ajv | 8.20.0 | MIT | 1,0 Mo (+ 4 dépendances) | — | non |

Manifold (3 essais, Node) : import 2,4–2,6 ms, initialisation WASM 10,1–11,3 ms, extrusion d'un L de 2,88 m² en 30 mm 4,5–5,1 ms,
aire et volume exacts, RSS du processus 47 Mo. Ces chiffres ne remplacent pas une mesure navigateur ni mobile (R4_HANDOFF étape 5).

## 3. Compatibilité des choix P3b2 (déjà contrôlée, rappel)

Contrôle fait pendant P3b2b (EV-R11-P3B2B-13), confirmé sur main :

| Exigence R4 | État dans le dépôt |
|---|---|
| Ne jamais confondre décor, matériau, produit, construction et usage | 4 couches séparées (ADR-003 amendé) : géométrie canonique · construction (modèle + règles) · apparence `content.presentation` · textures (assets, paliers). Un « aspect » ne porte ni épaisseur, ni produit, ni usage (`packages/materials`) |
| Texture à l'échelle physique, sans fausse continuité de veinage | `tileMm` par aspect ; UV en mm locales à chaque pièce, décalage tiré de l'identifiant stable (`apps/web/lib/scene3d/mesh.ts`) |
| Pas de géométrie approximative masquée par une texture | aucune carte de normales ne simule une géométrie absente (D-R11-58) |
| Droits d'usage vérifiés ; « les sources web ne donnent pas droit aux textures » | 10 jeux CC0 choisis à la main, `docs/ASSETS_REGISTER.csv` (sha256 source et dérivé, licence, URL) |
| Ciblage d'une surface sans refonte | `scope` = `all` · `group:…` · `module:…`, format ouvert : `surface:<id>` s'ajoute sans migration |
| Pas de duplication de three.js | three 0.187.0 et fast-check 4.11.0 identiques ; P3b2 n'a ajouté ni Ajv, ni Clipper2, ni Manifold |
| Jamais de PASS global | R-LAY-013 n'émet que UNKNOWN ; aucune règle de projet ne renvoie un verdict global |

## 4. Cartographie dossier R4 ↔ dépôt

### 4.1 Unités et axes

- R4 : mm, Z vertical, grille de quantification 0,01 mm (aires exactes en BigInt).
- KitchenOS : mm entiers dans le domaine (`packages/domain`), couche géométrique 3D pure en repère pièce **x, y au sol, z vers le
  haut** (`apps/web/lib/scene3d/geometry.ts`) ; la conversion vers three (Y vers le haut, mètres) est faite une seule fois à la racine
  de la scène (`Studio3D.tsx` : rotation −90° autour de x, échelle 0,001).
- → **Aucune adaptation d'axes dans la couche pure** : une surface R4 se branche sur la couche géométrique, pas sur three.
- La grille de 0,01 mm est plus fine que le domaine (mm entiers) : la quantification reste interne au noyau, les cotes saisies
  restent entières (« Null ≠ 0 », aucun arrondi pour contourner une règle).

### 4.2 Modèle : plan de travail dérivé vs objets Surface

| Aujourd'hui (dépôt) | R4 | Écart |
|---|---|---|
| `PlacedModule.hasWorktop` (booléen par meuble, `packages/domain/src/model.ts`) | objet Surface indépendant des meubles : contour avec arcs, trous, altitude, épaisseur réelle / apparente, couches, chants par segment, joints, usinages, appuis | le plan n'existe pas comme objet ; il n'a ni contour, ni épaisseur, ni chants |
| `Layout.worktopOverhangMm` : une seule valeur `Measured<number>`, entier 0–500 mm (`validate.ts`), utilisée par le passage de confort R-LAY-008 | débord calculé segment par segment sur l'union des appuis réels ; plafond générique 300 mm, non certifiant (`policy.json`) | débord global saisi, non dérivé ; plage de saisie plus large que le plafond générique R4 (voir §5) |
| Épaisseur affichée 30 mm **au-dessus** de l'enveloppe, convention d'affichage H-42 (`scene3d/parts.ts`, `DISPLAY.worktopMm`) | épaisseur réelle et apparente distinctes, âme / parement / chants / retombées | convention d'affichage à remplacer par la surface quand elle existe ; jamais l'inverse |
| `geometryOf(scene)` (base de `geometryHash`) : murs, ouvertures, obstacles, modules ; **pas le plan** | une surface est constructive | une surface devra entrer dans `geometryHash` ; `presentation` reste dehors |
| `sceneDigest` : toute la scène | export JSON stable, source et version | inchangé ; la surface y entre par la scène |
| `parts.ts` : pièce `worktop` par meuble, provenance `display_convention` | pièces de surface (plan, retombée, crédence, jambage) | `parts.ts` lit la surface si présente, sinon garde H-42 |

**Recommandation (aucun code ici) :** champ additif optionnel `content.surfaces?` dans `SCHEMA_VERSION` 3, sur le modèle de
`FrontSpec.composition` et `Layout.frontSystem` (D-R11-55) : absent = comportement actuel octet pour octet, validateur strict
quand il est présent, aucune migration des projets existants. Le passage à une version 4 n'est justifié que si la surface devient
obligatoire (par exemple pour supprimer `hasWorktop`) ; il demanderait alors une migration testée v3 → v4 avec les fixtures
existantes. Une surface initiale peut être **proposée** depuis les meubles `hasWorktop` (union des emprises), jamais créée en
silence : commande explicite, annulable, avec provenance par bord (mur, frontal, latéral) comme le demande R4_HANDOFF étape 2.

### 4.3 Statuts

| R4 | `RuleStatus` + sévérité KitchenOS (`packages/rules/src/rules.ts`) | Commentaire |
|---|---|---|
| UNKNOWN | UNKNOWN | identique ; « inconnu ≠ 0 » déjà appliqué |
| REVIEW (règle candidate) | UNKNOWN, sévérité `warning`, mention « règle candidate, à vérifier » | même traitement que R-LAY-013 ; jamais PASS |
| FAIL | FAIL | sévérité selon la règle (blocage d'export seulement si la règle est qualifiée) |
| PASS_RULE | PASS, portée de la règle seulement | jamais un verdict de projet ; aucun badge « fabricable » |
| PROFESSIONAL_REQUIRED | UNKNOWN, sévérité `info`, « à valider par votre professionnel » | métrage, transport, structure, pose, devis |
| `INVALID_INPUT` / `BLOCKED_PREVIEW` / `UNVERIFIED_PREVIEW` (prototype) | refus de commande explicite / FAIL d'aperçu / UNKNOWN | `manufacturingApproved` toujours faux |

Aucun nouveau statut n'est nécessaire ; en ajouter un demanderait un ADR. Le contact 0–1 mm en REVIEW (§4 de la reprise) reste
une règle de collision distincte.

## 5. Règles et politique de débord

- **Plafond générique 300 mm** (`policy.json`, `kind: user_product_policy_not_manufacturer_rule`) : politique produit déclarée, non
  certifiante, UNKNOWN au-delà ; une règle applicable plus restrictive prévaut ; une règle plus généreuse ne s'active qu'après
  revue complète. Dans KitchenOS elle prendrait la forme d'une règle configurable `BR-OVERHANG-GENERIC` NON VALIDÉE (comme les
  autres BR-*), source « Julien / dossier R4 », jamais une règle fabricant.
- **Écart constaté** : `worktopOverhangMm` accepte aujourd'hui 0–500 mm à la saisie. Ce n'est pas un défaut (la saisie est une
  donnée, pas une autorisation), mais au-delà de 300 mm aucun contrôle ne signale aujourd'hui l'absence d'appui. Proposition S3 :
  UNKNOWN « au-delà du plafond générique, structure à représenter et à valider », sans bloquer la saisie ni modifier la valeur.
- **27 règles candidates** (toutes REVIEW) : jamais activées. Elles citent des produits et documents commerciaux ; leur entrée
  dans le dépôt public, même en REVIEW, relève de la décision de Julien (confidentialité, interdiction de classement public des
  fabricants). Proposition : registre conditionnel hors dépôt public tant que le dépôt n'est pas privé (S4).
- **Registre des 39 familles** : inventaire de familles et de sources, pas un catalogue. Seuls des noms de familles génériques
  (stratifié, céramique, bois massif…) pourraient entrer, sans source commerciale.

## 6. Dépendances : décision proposée (aucune ajoutée)

| Candidat | Proposition | Motif |
|---|---|---|
| Clipper2-ts 3.0.0 (BSL-1.0) | **candidat S1**, derrière une façade de `packages/geometry` | `packages/geometry` n'a aucune opération booléenne de polygones (seulement `clipHalfPlane` et la pénétration convexe) : pas de second noyau, un manque réel. 30 Ko gzip ; licence permissive à inscrire à `OSS_REGISTER` et `THIRD_PARTY_NOTICES` ; ajout seulement si les tests S1 le justifient |
| Manifold 4.0.0 (Apache-2.0, WASM) | **différé ; Wildcard d'abord** | extrusion d'un contour à trous déjà possible avec `ExtrudeGeometry` de three (présent), contrôle d'aire exact en BigInt (méthode du dossier, sans dépendance). Manifold (≈ 245 Ko gzip) seulement si un gain mesuré l'exige (booléens 3D, usinages) : en worker, à la demande, objets WASM libérés, annulation par révision |
| Ajv 8.20.0 | **rejeté** | validateurs maison stricts (`packages/domain/src/validate.ts`) : un seul mécanisme de validation |
| three 0.187.0, fast-check 4.11.0 | réutilisés | versions identiques, aucun doublon |
| Replicad, DXF Writer | hors périmètre | non installés par le dossier ; DXF seulement en S5 si besoin confirmé |

Toute dépendance retenue passe par les étapes existantes `licenses` et `npm-audit` de `npm run verify`, le registre OSS et un
rollback documenté.

## 7. Proposition d'intégration progressive S0 à S6

Une PR par étape, une gate par étape, `npm run verify` vert, aucune régression des fixtures et des mesures P3a2 / P3b1 / P3b2.

| Étape | Contenu | Gate d'entrée | Preuves attendues |
|---|---|---|---|
| **S0** Schéma | `content.surfaces?` additif (contour mm entiers, trous, altitude, épaisseur réelle / apparente, provenance par bord), validateur strict, fixtures synthétiques I / L / U / îlot / mur à 87° ; aucun rendu | accord de Julien | fixtures et goldens existants identiques octet pour octet ; rejet des contours auto-intersectants ; sauvegarde, rechargement, annuler / rétablir |
| **S1** Contours 2D / 3D | surface proposée depuis les meubles (commande explicite), éditée ; même contour en 2D, 3D, W0 ; `geometryHash` inclut la surface ; `parts.ts` remplace H-42 quand la surface existe | S0 fusionnée | aire exacte, coordonnées 2D = 3D, IoU ≥ 0,99, invariance par apparence, perf ≤ seuils D-R11-49 |
| **S2** Couches, chants, découpes | épaisseurs réelle / apparente, âme / parement, chants par segment, découpes avec gabarit et rayon déclarés (jamais rectangles « industriels ») | S1 | découpe au bord / chevauchante refusée ; changement d'épaisseur sans écraser les personnalisations |
| **S3** Surplans et supports | surface secondaire avec ses propres appuis ; débord par segment sur l'union des appuis ; `BR-OVERHANG-GENERIC` 300 mm NON VALIDÉE ; collisions jambes / assises / portes | S2 | support déplacé → recalcul ; console sans référence → UNKNOWN ; seuils ±1 mm |
| **S4** Registre conditionnel | familles génériques ; règles candidates seulement en environnement privé et après revue humaine des documents intégraux | décision de Julien (dépôt privé) + revue humaine | aucune règle candidate active sans revue ; règle hors domaine → UNKNOWN ; version obsolète → REVIEW |
| **S5** Export indicatif | section du dossier W0 (contours cotés, pièces, découpes, avertissements, source / version), JSON neutre ; DXF seulement si besoin confirmé | S3 | export stable octet pour octet ; jamais « compatible Winner » sans import réel |
| **S6** Revue professionnelle | cuisinistes et marbriers sur dossiers réels (R4 : 30 projets avant généralisation) | P7, partenaires réels | NOT_RUN / BLOCKED tant que non exécutée |

**Placement recommandé.** L'ordre convenu reste P3c Living Engine → P3d visite par clics → gate P3. S0 et S1 s'insèrent après la
gate P3 et avant P4 : elles touchent au modèle canonique et à `geometryHash`, qu'il vaut mieux stabiliser avant les pages
publiques et les modèles d'exemple de P4. S2 et S3 suivent à la demande ; S4 dépend du passage du dépôt en privé ; S5 rejoint P6
(dossier W0) ; S6 rejoint P7. Variante possible, à arbitrer par Julien : S0 seule (schéma, sans rendu) avant P3c, sans effet visible.

## 8. Ce que cet audit ne fait pas

Aucune intégration, aucune dépendance ajoutée, aucune règle activée, aucune donnée de marque copiée, aucune mesure navigateur ou
mobile du noyau (à faire en S1 si Clipper2 ou Manifold sont retenus), aucune validation industrielle ou structurelle.
