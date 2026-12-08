# Rapport de lot — L2 (découverte et partage, bac à sable)

- Date : 2026-12-08.
- Dépôt : `julienchesneau1-arch/kitchen-os`, branche `main`.
- Statut : **livré pour revue de Julien**. Condition de sortie PRD §8 : « Test utilisateurs synthétique, permissions ».

## 1. Périmètre

**Inclus**

- **Modèle v2** : découverte (motivation, foyer, usages, neuf/rénovation, horizon, liste de souhaits, appareils conservés/remplacés/ajoutés, rangement, arrière-cuisine, arbitrages) et sources (fichiers, inspirations).
  - Chaque réponse est soit connue, soit inconnue avec un motif. « Je ne sais pas » est une réponse distincte de « pas encore répondu ».
  - Migration v1 → v2 en mémoire, sans réécriture silencieuse.
- **Serveur bac à sable** `127.0.0.1` :
  - PGlite (PostgreSQL embarqué) avec migrations versionnées ;
  - révisions immuables avec `expectedRevision` ; idempotence ;
  - fichiers privés : MIME vérifié sur les octets, métadonnées EXIF/GPS retirées, quotas ;
  - jobs de génération de Passport ; sauvegarde et restauration ;
  - journaux masqués ; CSP stricte ; statiques compressés.
- **Partage** :
  - Passport figé à une révision ; aperçu de ce que verra le destinataire ;
  - consentement versionné ; expiration (14 jours par défaut, 30 au plus) ; révocation ; journal d’accès ;
  - boîte d’envoi locale étiquetée « SANDBOX » : aucun e-mail réel.
- **Interface** : accueil, lien partenaire (`?source=partenaire&ref=`), découverte, sources, dossier et partage, vue destinataire, reprise sur un autre navigateur (lien à fragment), mes données (export, oubli, suppression définitive).
- **Synchronisation** : opération en attente rejouée à l’identique au retour du réseau ; conflit entre onglets explicite (télécharger, reprendre, écraser après confirmation).
- **Qualité** :
  - contrôles d’accessibilité ciblés ; reflow à 320 px ; parcours au clavier ;
  - mobile (cibles ≥ 24 px) ;
  - premier écran p75 ;
  - contrat d’API généré ; contrôle de format ; CI manuelle ; matrice des menaces.

**Exclu** (motif par exigence dans `docs/TEST_MATRIX.md`)

- Entretiens réels G2 (Julien).
- Revue visuelle « premium » UX-04 (Julien).
- Choix d’un partenaire et RDV : L5.
- Vues 3D : L3.
- Choix de matières : L4.
- IA : L3, factice de test uniquement.
- Paiement : aucun.
- Winner : BLOCKED G0.

## 2. Commits

| Empreinte | Contenu |
|---|---|
| `fc633c2` | L2 : découverte, sources, serveur bac à sable, partage révocable |
| (ce lot) | L2 : qualité (accessibilité, mobile, PERF-02), compression, contrat d’API, format, CI manuelle, matrice des menaces, ADR-002 |

## 3. Commandes exactes

```bash
npm ci
npm run verify                     # format → typecheck → unitaires → PDF fixtures → build web → build serveur → E2E → matrice → audit → licences
# Étapes isolées :
node scripts/format-check.mjs
npx vitest run packages/server     # API, base, HTTP, clé
npx playwright test apps/web/e2e/l2.spec.ts apps/web/e2e/l2-quality.spec.ts --trace off
UPDATE_API_DOC=1 npx vitest run tests/api-contract.test.ts   # régénère docs/API_L2.md
# Bac à sable manuel :
npm run build:server && npm run build:web && npm run sandbox   # http://127.0.0.1:3100
```

## 4. Résultats

Chiffres lus dans `evidence/runs/` (exécution de `npm run verify` du 2026-12-08). Environnement : `evidence/runs/environment.json`, conteneur cloud, pas un desktop de référence.

| Mesure | Résultat | Preuve |
|---|---|---|
| Tests unitaires et d’intégration (vitest) | **150 / 150 passés** | `evidence/runs/vitest.json`, `evidence/runs/unit.log` |
| E2E (Playwright, Chromium) | **28 / 28 passés** (15 L1, 7 L2 parcours, 5 L2 qualité, 1 mobile) | `evidence/runs/playwright.json`, `evidence/runs/e2e.log` |
| Premier écran LCP p75 (Slow 4G, CPU ×4, 10 chargements à froid) | `/` 476 ms · `/decouverte/` 484 ms · `/room/` 1 648 ms (cible < 2 500 ms, H-33) | `evidence/runs/perf-l2.json` |
| Contrôles d’accessibilité ciblés (10 écrans) | aucun écart détecté (ce n’est pas un audit RGAA complet) | `evidence/runs/a11y-l2.json` |
| Exigences (toutes) | 365 : PASS 226 · PARTIAL 7 · FAIL 0 · NOT_RUN 120 · BLOCKED 11 · NOT_APPLICABLE 1 | `docs/TEST_MATRIX.md` |
| Exigences lot L2 (dont dérivées L2-*) | 131 PASS sur 138 ; restent : UX-04 et G2 (NOT_RUN, Julien), 5 PARTIAL (§6). T18 (lot L2+, IA) : NOT_RUN | `evidence/runs/matrix.csv` |

### Mesure PERF-02 : avant / après

| Écran | LCP p75 avant | Après découpage du code | Après compression |
|---|---|---|---|
| `/` | 808 ms | 792 ms | 476 ms |
| `/decouverte/` | 5 444 ms | 784 ms | 468 ms |
| `/room/` | 5 768 ms | 3 616 ms | 1 700 ms |

Causes corrigées :

1. pdf-lib et pako (~470 Ko) étaient chargés au premier écran. Ils sont maintenant chargés à la demande.
2. Le cadre de page n’était pas pré-rendu.
3. Le serveur statique ne compressait pas.

## 5. Défauts trouvés et corrigés pendant le lot

| Défaut | Correctif | Test |
|---|---|---|
| Un onglet resté ouvert pouvait écraser silencieusement un autre onglet | Base de révision propre à chaque onglet | `[L2-SYNC-06]`, `[L2-E2E-05]` |
| Lien de partage perdu à l’écran après création | État remonté au parent | `[L2-E2E-03]` |
| Cibles tactiles de 13 px (cases, liens de navigation) | Cases 18 px, libellés ≥ 24 px | `[L2-MOB-01]` |
| Premier écran à 5,4 s et 5,8 s | Voir §4 | `[L2-PERF-01]` |
| `--fresh` laissait l’ancienne clé serveur si le chemin finissait par « / » | `keyFilePath` unique | `[L2-KEY-01]` |
| Deux codes d’erreur non littéraux, invisibles du contrat | Codes littéraux, test de dérive | `[L2-API-01]` |
| 16 motifs du registre contenant « ; » étaient tronqués dans la matrice générée | Motifs fusionnés, structure du registre testée | `[L2-TRACE-01]` |
| T08 et M02-03 affichés PASS alors que leur couverture était partielle | Statut PARTIAL | `[L2-TRACE-01]` |

## 6. Couverture partielle déclarée (PARTIAL, jamais PASS)

| Exigence | Couvert | Restant |
|---|---|---|
| PRD-P-01 | Explorer sans compte, relever, modifier, inspirations, exporter, consentir | Choisir un partenaire (L5) |
| PRD-P-02 | Dossier sans implantation | Demande de RDV (L5) |
| PRD-S08 | Résumé, plan, inspirations, budget déclaré, à vérifier, révision figée, aperçu | Vues 3D (L3), choix de matières (L4) |
| PRD-PAR-F | Projet, plan, préférences, questions non résolues, historique, version | Vues (L3) |
| PRD-ARC-04 | Adaptateurs mail (factice étiqueté) et stockage | IA (L3), paiement (L6), Winner (BLOCKED G0) |

## 7. Dette et risques résiduels

Détail dans `docs/SECURITY.md`.

- **TM-03** : jeton propriétaire en localStorage, sans expiration. C’est la conséquence du choix « sans compte » ; Julien arbitre.
- **TM-07** : aucune limitation de débit.
- **TM-13** : boîte d’envoi factice lisible sans jeton. Acceptable en local uniquement ; la route doit disparaître hors bac à sable.
- **TM-14 / TM-15** : clé serveur et sauvegardes non chiffrées au repos.
- La CI (`.github/workflows/verify.yml`) n’est déclenchable qu’à la main. Ses actions sont épinglées par étiquette majeure (`@v4`) et non par empreinte SHA. À épingler avant usage régulier : l’accès à ces dépôts n’était pas autorisé dans cette session.
- Mesures de performance prises en conteneur headless, pas sur un appareil réel.

## 8. UNKNOWN

- Ressenti réel des utilisateurs sur la découverte (G2).
- Besoin de HEIC (photos iPhone) : refusé en L2 (H-32).
- Durées de partage et quotas acceptables : H-31, H-32.

## 9. Décisions attendues de Julien

1. Valider ou modifier H-30 (options de la découverte), H-31 (durées de partage) et H-32 (quotas, HEIC).
2. Revue visuelle UX-04 : captures dans `evidence/screenshots/L2-*.png`.
3. Base et hébergement de production (ADR-002, décisions requises). Bloquant pour L7 seulement.
