# Journal de preuves — KitchenOS (R11)

Chaque entrée : ID, date UTC, commit, environnement, fixture, commande exacte, statut, résultat/artefact, anomalie, auteur.
Aucun secret ni donnée privée. Les rapports bruts (`evidence/runs/*.json|log`) font foi ; ce journal les résume sans les réinterpréter.

Environnement commun : conteneur cloud éphémère (PAS le desktop de référence du PRD), Linux 6.18.44 x64, Intel Xeon 2,30 GHz × 4,
15,7 Gio, Node v22.23.5, Chromium 158.0.8127.88 headless (SwiftShader). Fixtures : corpus synthétique F01–F11 (`packages/fixtures`).

| ID | Date UTC | Commit | Commande | Statut | Résultat / artefact | Anomalie | Auteur |
|---|---|---|---|---|---|---|---|
| EV-R11-P0-01 | 2026-12-10T14:01Z | 43c28b1 (main, non modifié) | `npm ci && npm run verify` | PASS (10/10 étapes, exit 0) | vitest 192/192 ; Playwright 31/31 ; matrice 410 exigences : PASS 305 · PARTIAL 10 · FAIL 0 · NOT_RUN 82 · BLOCKED 12 · N/A 1 ; `evidence/baseline/r11-p0-verify-43c28b1.log`, `r11-p0-environment.json`, `r11-p0-matrix-43c28b1.log` (commit 07b406d) | aucune | Claude (CTO) |
| EV-R11-P0-02 | 2026-12-10T14:28Z | branche `claude/r11-p0-audit` (base 07b406d + modifications P0) | `npm run verify` | PASS (10/10 étapes, exit 0) | vitest 195/195 (+3 `tests/oss-register.test.ts`) ; Playwright 31/31 ; matrice 545 exigences : PASS 327 · PARTIAL 39 · FAIL 0 · NOT_RUN 148 · BLOCKED 28 · N/A 3 ; dont R11 (135) : PASS 22 · PARTIAL 29 · NOT_RUN 66 · BLOCKED 16 · N/A 2 ; `evidence/runs/` | aucune | Claude (CTO) |
| EV-R11-P0-03 | 2026-12-10T14:29Z | idem | comparaison `matrix.csv` 07b406d vs EV-R11-P0-02 sur les 410 exigences antérieures | PASS | 0 résultat modifié (rattachements R11 sans effet sur l'existant) | aucune | Claude (CTO) |
| EV-R11-P0-04 | 2026-12-10 | — | `git clone --depth 1` lecture seule hors dépôt + revue statique (grep imports/appels) | FAIT | replica-skill @77c9436 MIT, stdlib seule, aucun réseau/sous-processus ; room-configurator @b7aac66 et Cabe @a9073b6 : aucune licence → HOLD ; `docs/REPLICA_METHOD.md`, `docs/OSS_REGISTER.csv` | aucun script exécuté (choix) | Claude (CTO) |
| EV-R11-P0-05 | 2026-12-10 | — | `sha256sum -c SHA256SUMS` dans le dossier R11 extrait | PASS | 54 fichiers conformes ; empreintes consignées dans `docs/sources/R11_SHA256SUMS.txt` (sources hors Git, dépôt public) | aucune | Claude (CTO) |
