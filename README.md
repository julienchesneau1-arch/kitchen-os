# KitchenOS — laboratoire (L0 → L3 faits)

Prototype local **Room + Studio + Passport** : le client relève sa pièce en millimètres, place des modules génériques en 2D et en 3D, puis télécharge un dossier PDF daté et versionné. Le dossier contient une **fiche de ressaisie** (aussi en CSV) : le relevé rangé dans l'ordre de saisie d'un logiciel de conception. Le professionnel garde le métré, la conception et le devis.

**Ce que l'application ne fait pas**
- Aucun prix.
- Aucun modèle de langage (l'assistant d'implantation applique des règles déterministes).
- Aucun envoi réel (boîte d'envoi locale du bac à sable).
- Aucun compte (lien de reprise sécurisé).
- Aucune donnée réelle.

## Démarrer

```bash
npm ci                       # Node >= 22.12
npm run build:server && npm run build:web
npm run sandbox              # serveur bac à sable + interface sur http://127.0.0.1:3100
```

Studio d'implantation : `http://127.0.0.1:3100/studio/` (après un relevé).

## Vérifier (reproductible)

```bash
npm run verify
```

La commande enchaîne ces étapes, et journalise chacune dans `evidence/runs/*.log` :

1. typecheck ;
2. tests unitaires et de propriétés ;
3. génération des Passports des fixtures (dont F11 avec implantation) et mesure CAT-02 sur le corpus synthétique (`evidence/corpus/cat-02-coverage.json`) ;
4. build ;
5. E2E Chromium ;
6. matrice de tests ;
7. `npm audit` ;
8. scan des licences.

## Documents

| Document | Contenu |
|---|---|
| `PLAN.md` | Plan L0 → L10, gates, statut des lots |
| `docs/adr/ADR-001-architecture-build-buy.md` | Architecture, build/buy, dépendances, écart Next 16 |
| `docs/adr/ADR-002-persistance-partage-bac-a-sable.md` | Serveur bac à sable, persistance, partage |
| `docs/adr/ADR-003-studio-3d-scene-unique.md` | Scène unique, 3D WebGL comparée à une solution sous licence, migration à la lecture |
| `docs/API_L2.md`, `docs/SECURITY.md` | Contrat d'API généré, matrice des menaces |
| `docs/G0_WINNER_REPORT.md` | G0 Winner **BLOCKED** : sources officielles, voies d'import, protocole, brouillon de demande à l'éditeur (non envoyé) |
| `docs/HYPOTHESES.md` | Registre des hypothèses |
| `docs/requirements.csv` → `docs/TEST_MATRIX.md` | Exigences ; matrice **générée** depuis les rapports d'exécution |
| `docs/L1_REPORT.md`, `docs/L2_REPORT.md`, `docs/L3_REPORT.md` | Rapports de lot |
| `evidence/` | Passports PDF / JSON et fiches de ressaisie CSV des fixtures, captures, journaux bruts, mesure de latence |

## Structure

```
packages/geometry   noyau géométrique pur (0 dépendance)
packages/domain     modèle canonique, validation, empreintes, contrat de stockage
packages/rules      règles versionnées (PASS/FAIL/UNKNOWN/NOT_APPLICABLE) : pièce et implantation
packages/catalog    catalogue générique versionné, quarantaine des entrées ambiguës
packages/layout     repère module, scène unique (2D, 3D, dossier), empreinte de scène
packages/assist     propositions d'implantation déterministes, protocole validé, aucune IA réelle
packages/passport   instantané figé, PDF déterministe, export JSON
packages/server     serveur bac à sable 127.0.0.1 (PGlite), API, partage
packages/fixtures   corpus synthétique gelé F01–F09, corpus d'implantation C01–C20
apps/web            interface Next.js (export statique)
tests/              garde-fous d'architecture et de secrets
```
