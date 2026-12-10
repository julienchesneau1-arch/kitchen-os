# ADR-004 — Alignement sur le Masterbrief R11 (PRD V5 → V11, catalogue R9)

- Statut : **ACCEPTÉ** (choix techniques réversibles, CTO). Les points marqués « Julien » restent des décisions de Julien.
- Date : 2026-12-10.
- Décideurs : CTO pour la traçabilité, les identifiants, l'ordre d'exécution et les correspondances techniques ;
  Julien pour les règles métier, les droits, les accès, le budget, la publication et la visibilité du dépôt.
- Exigences : V8-S1..S3, V8-S6 ; cadre de toutes les lignes V5–V11/R9 de `docs/requirements.csv`.
- Rollback : `git revert` du merge de la passe P0 ; aucun schéma de données ni comportement produit modifié par cette ADR.

## Contexte

Julien a livré le dossier consolidé R11 : Masterbrief, prompt d'exécution, PRD V5 à V11, catalogue multimarque R9,
reference-lab (22 scénarios), maquettes et archives R1–R10. Le dépôt contenait déjà L0–L3, tracés contre le PRD V3 et
les ateliers 01–05 (410 exigences, matrice générée). Le mandat R11 impose : audit P0, tranche verticale, puis passes
P1–P7 en PR atomiques, sans réécrire ce qui fonctionne ni changer de stack sans mesure.

## Décisions

### 1. Ordre normatif appliqué (Masterbrief R11 §« Ordre normatif »)

1. Autorisations, consentement, confidentialité, sécurité, vérité, budget, décisions explicites de Julien.
2. Masterbrief R11 et V11 (UX, arbitrages, exécution) ; V10 (Connect, pro, esthétique, W0–W3) ; R9 (catalogue) ;
   V9 (interaction, Replica) ; V8 (OSS) ; V7 (Truth Engine) ; V6 (opérations) ; V5 (expérience). V11/V10 ne priment que sur
   une contradiction identifiée, consignée ici.
3. V1–V4, ateliers, R1–R7 : restent applicables s'ils sont compatibles ; aucun périmètre abandonné n'est restauré.
4. Contradiction : restriction la plus sûre, trace conservée dans cette ADR.

### 2. Espace de noms des identifiants

Les gabarits R11 réutilisent `T01..T24` (V6) et `U/P/A` (V5), déjà pris par le PRD V3 (`T01..T31`) et l'atelier 01
(`A01..A14`). Pour ne jamais fusionner deux exigences différentes sous un même ID, chaque PRD R11 reçoit un préfixe :

| Source | ID du gabarit R11 | ID dans ce dépôt |
|---|---|---|
| V5 parcours / pro / admin | U01–U15, P01–P03, A01 | `V5-U01..U15`, `V5-P01..P03`, `V5-A01` |
| V6 recette | T01–T24 | `V6-T01..T24` |
| V7 recette additionnelle | V7-01..24 | `V7-01..24` (inchangé) |
| V8 sections | V8-S1..S6 | `V8-S1..S6` (inchangé) |
| V9 reference-lab | S01–S22 | `V9-S01..S22` |
| V10 recette | C01–C17 | `V10-C01..C17` |
| V11 recette | UX11-01..12 | `V11-UX01..UX12` |
| R9 catalogue | tests 1–11 | `R9-CAT01..CAT11` |

`scripts/build-matrix.mjs` reconnaît ces formes. Tout ID de test absent du registre fait échouer la génération (pas
d'exigence fantôme). Une disposition PARTIAL sans test exécuté est affichée NOT_RUN. `execution/TRACEABILITY.csv` est
généré au format du gabarit R11 (id, source, exigence, statut, chemin_code, test, preuve, blocage).

### 3. Lots historiques → passes R11

| Lot V3 (PLAN historique) | Passe R11 | Remarque |
|---|---|---|
| L0–L3 (faits) | socle de P1–P3 | conservés tels quels ; re-tracés sur V5–V11 par rattachement de tests existants |
| L4 Matières et variantes | P3 | `geometryHash`, `MaterialBinding`, schéma v4 |
| L5 Parcours partenaire et RDV | P6 | Connect V10 : annuaire, consentement, outbox, page pro |
| L6 Abonnement test et métriques | P6/P7 | aucun paiement (L2-ARCH-02) ; abonnement pro BLOCKED (Julien) |
| L7 Pilote local | P7 | BLOCKED : partenaires, consentements et données réels |
| L8 Acquisition | hors périmètre P0–P7 | BLOCKED |
| L9 Catalogue commercial et intégrations | P1 (modèle R9) + P6 (W1) | W1 BLOCKED sans spécification, extension et instance autorisées |
| L10 Marge / SAV | hors MVP | NOT_APPLICABLE |

Ordre d'exécution : P0, tranche verticale minimale (pièce → meuble → déplacement → validation → 2D/3D → sauvegarde → W0),
puis P1 → P7, une branche `claude/r11-<passe>` et une PR par passe, fusion après `npm run verify` vert.

### 4. Contradiction « aucun professionnel fictif » (V11-UX10) / « faux uniquement en test, étiquette visible » (PRD V3)

Restriction la plus sûre retenue :
- Un partenaire fictif n'existe que dans le bac à sable, porte `is_test = true` et une étiquette visible « fictif — test ».
- Toute configuration non-TEST exclut les partenaires `is_test` de la recherche, des e-mails et des statistiques.
- Un test automatisé (P6) vérifie cette exclusion. Tant qu'il n'existe pas, V11-UX10 reste NOT_RUN.

### 5. Types de source V5/V7 → types existants

Le modèle (`packages/domain/src/model.ts`, `SourceType`) n'est pas renommé (aucune migration sans besoin) ; la
correspondance est fixée ici et sera exposée dans les exports W0 :

Liste V5/V7 : UNKNOWN / USER_REPORTED / DOCUMENT_EXTRACTED / PROFESSIONAL_MEASURED / GENERIC_ASSUMPTION.

| Existant | Type V5/V7 | Règle |
|---|---|---|
| `kind: 'unknown'` + `unknownReason` | UNKNOWN | jamais 0, motif obligatoire |
| `user_input` | USER_REPORTED | cote déclarée, jamais « mesurée » |
| `preset_assumption`, `catalog_generic` | GENERIC_ASSUMPTION | hypothèse à vérifier, jamais une référence fabricant |
| `assistant_proposal` | GENERIC_ASSUMPTION (+ origine « assistant, confirmé ») | dimensions issues du catalogue générique ; présent seulement après confirmation explicite |
| `file_reference` | — (référence de document) | un fichier n'est pas une mesure ; DOCUMENT_EXTRACTED inutilisé tant qu'aucune lecture automatique n'existe |
| `fixture_synthetic` | — (provenance TEST, V6) | données de test uniquement, exclues de toute statistique réelle |
| — | PROFESSIONAL_MEASURED | absent du bac à sable ; aucune donnée ne peut le revendiquer |

### 6. Dépôt public : gate sur les données sensibles

Au 10/12/2026, `julienchesneau1-arch/kitchen-os` est **public** (vérifié par l'API GitHub). Julien a choisi de le passer
en privé lui-même. Jusqu'à ce que `gh api repos/julienchesneau1-arch/kitchen-os --jq .private` renvoie `true` :
- ne sont **pas** versionnés : PRD et masterbrief originaux, données R9 (candidats fabricants), photos de catalogue,
  maquettes, archives R1–R10 ;
- ces fichiers restent hors Git ; seules leurs empreintes SHA-256 (fichier `SHA256SUMS` du dossier R11) sont citées ;
- les tests catalogue R9 (P1) tournent sur une fixture SYNTHETIC ; aucune référence fabricant n'entre dans le bundle web.

### 7. Winner

Objectif : intégrer Winner, pas le concurrencer. W0 (dossier PDF/CSV/JSON KitchenOS + manifeste, « non compatible Winner
par défaut ») est construit. W1 (JSON de pièce) : spécification, extension et instance autorisées absentes → BLOCKED,
repli explicite (V10-C10). W2/W3 : HOLD, aucune affirmation (V10-C12). Aucun format propriétaire inventé ni rétroconçu.

Addendum PR2 (D-R11-09) : la garde « aucun export nommé Winner » du PRD V3 et la mention obligatoire « non compatible
Winner » du R11 se concilient par la restriction la plus sûre. Le nom n'apparaît que dans `packages/passport/src/w0-compat.ts`,
toujours en négation (NON_COMPATIBLE, NOT_VERIFIED, HOLD) ; aucun nom de fichier exporté ne le contient ; tout autre
fichier de code qui le cite fait échouer `tests/architecture.test.ts`.

### 8. Briques open source et méthode

Registre `docs/OSS_REGISTER.csv`, contrôlé par `tests/oss-register.test.ts` : dépendances directes = verrou ; toute
réutilisation ou benchmark externe exige un SHA figé et une licence lue au clone ; licence absente ou copyleft forte ⇒
HOLD/REJECT. Méthode Replica : `docs/REPLICA_METHOD.md` (procédure originale, SHA figé, aucune installation).

## Conséquences

- Matrice : 135 exigences R11 ajoutées ; la majorité est NOT_RUN ou BLOCKED avec motif — c'est l'état réel.
- Aucun comportement produit modifié par P0. Les passes suivantes ne revendiquent un PASS que par un test exécuté.
