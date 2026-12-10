# Méthode Replica adaptée à KitchenOS (PRD V9)

> Procédure ORIGINALE rédigée pour KitchenOS à partir d'une lecture de la méthode publique Replica. Aucun texte, script ni
> fichier de Replica n'est copié ni installé dans ce dépôt. Replica sert de check-list de méthode, jamais de moteur ni de
> preuve de parité.

## 1. Source inspectée (lecture seule)

| Élément | Valeur relevée le 10/12/2026 |
|---|---|
| Dépôt | https://github.com/Jakeschincariol/replica-skill |
| SHA figé | `77c9436fb3d18c3d58169efb8caf4fe906b0dc51` (commit du 03/10/2026, « v1.0 ») |
| Licence | MIT (fichier `LICENSE` lu au SHA, champ `license` du manifeste de plugin identique) |
| Contenu | 11 fiches `SKILL.md` (recon, architect, design, build, backend, test, diff, entrepreneur, brand, launch, deploy), 7 scripts Python, 6 fichiers de tests Python, 1 exemple Playwright |
| Dépendances des scripts | bibliothèque standard Python uniquement (argparse, csv, json, re, struct, zlib, tempfile…) ; aucun paquet tiers |
| Revue de risque | aucun appel réseau, aucun sous-processus, aucun `eval`/`exec` ; écriture limitée aux chemins passés en argument ; aucune consigne d'injection (contournement de règles, exfiltration, envoi) dans les fiches |
| Installation | **aucune** ; clone superficiel en lecture seule hors dépôt ; aucun script exécuté |

Registre : ligne `replica-skill` de `docs/OSS_REGISTER.csv` (décision REUSE = méthode seulement), contrôlée par
`tests/oss-register.test.ts` (même SHA ici et au registre).

## 2. Ce qui est exclu

- **L'objectif « reproduire une application existante »**. KitchenOS ne reproduit ni Winner, ni IKEA, ni HomeByMe, ni aucun
  produit : interface, textes, visuels et modèles de données sont originaux (V11 « ne pas copier »). Les références servent à
  observer des comportements publics documentés, pas des pixels.
- **replica-deploy et replica-launch** : aucun déploiement, publication ni fiche de store sans accord de Julien (gates V6).
- **replica-backend « Stripe / auth »** : aucun paiement dans le produit (L2-ARCH-02), aucune clé, aucun compte tiers.
- **replica-entrepreneur sur avis réels** : aucune collecte d'avis ni de données réelles sans autorisation ; seulement des
  frustrations déjà documentées dans les PRD, marquées hypothèses.
- **Régression visuelle contre un tiers** : comparaison visuelle uniquement KitchenOS contre KitchenOS (V9).

## 3. Correspondance des étapes (procédure KitchenOS)

| Étape | Ce que fait KitchenOS | Sortie dans ce dépôt | Contrôle |
|---|---|---|---|
| Recon | Lister les tâches publiques observables d'une référence (sources publiques, conditions d'usage respectées, aucun code ni API privée), puis les écrire comme **scénarios** sur fixture SYNTHETIC | lignes `V9-S01..S22` de `docs/requirements.csv` | matrice : NOT_RUN tant qu'aucun test ne porte l'ID |
| Architect | Partir de l'existant ; une ADR seulement en cas d'écart ; aucune nouvelle stack sans mesure | `docs/adr/` | `tests/architecture.test.ts` |
| Design / brand | Jetons V11 propres à KitchenOS, contraste AA calculé, pas de style emprunté | P4 (jetons, écrans) | E2E a11y (L2-A11Y, V11-UX06) |
| Build | Tranche verticale d'abord (pièce → meuble → déplacement → validation → 2D/3D → sauvegarde → W0), puis une PR atomique par passe ; libellés écrits pour KitchenOS | branches `claude/r11-*` | `npm run verify` vert avant fusion |
| Backend | Contrats existants (`docs/API_L2.md`) ; aucune API supposée capable d'écrire des meubles dans un logiciel tiers | `packages/server` | `tests/api-contract.test.ts` |
| Test | Chemin nominal + cas limites + cas négatifs par scénario ; ID dans le titre du test ; NOT_RUN ≠ PASS | `packages/*/test`, `apps/web/e2e` | `scripts/build-matrix.mjs` (preuve = rapport brut) |
| Diff | Écart de **comportement et de données** sur la même fixture : mêmes IDs, cotes, révision, inconnues ; jamais un score de ressemblance visuelle | tests de cohérence (L3-COH-01, V7-08) | matrice |

## 4. Extensions V9

| Extension | Application |
|---|---|
| multi-source | une exigence = un ID ; chaque scénario cite sa référence publique et sa fixture ; verdict PASS/FAIL/BLOCKED/NOT_RUN |
| oss-discovery | toute brique passe par `docs/OSS_REGISTER.csv` (SHA, licence, SBOM, CVE) avant import ; licence absente ⇒ HOLD |
| geometry | oracles indépendants (portage TS original des oracles R5 en P1), tolérances déclarées, UNKNOWN plutôt qu'epsilon arbitraire |
| kitchen-rules | règle = source, version, portée, statut d'approbation ; seuils métier validés par Julien, 900 mm = confort indicatif |
| benchmark | mêmes fixtures et environnement documenté ; aucun chiffre annoncé avant exécution ; `BASELINE_BENCHMARK.csv` en P7 |

## 5. Garde-fous

Aucun scraping, aucune connexion à un compte tiers, aucune donnée client envoyée à une référence ou à un concurrent,
aucun format propriétaire inventé, aucune revendication de parité ou de supériorité sans mesure.
