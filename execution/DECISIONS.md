# Registre des décisions — KitchenOS (R11)

Format : ID, date, exigence, options, preuve, coût/risque, recommandation, décision et décideur, rollback.
Statuts : PROPOSED / ACCEPTED / REJECTED. Aucun arbitrage implicite : une décision absente ici n'est pas prise.

| ID | Date | Exigence | Décision | Décideur | Statut | Preuve | Rollback |
|---|---|---|---|---|---|---|---|
| D-R11-01 | 2026-12-10 | gouvernance dépôt | Dépôt `kitchen-os` à passer en privé ; jusque-là aucune donnée fabricant, photo, PRD original ni maquette dans Git | Julien (widget) | ACCEPTED — exécution Julien en attente (`private:false` au 10/12) | ADR-004 §6 | sans objet |
| D-R11-02 | 2026-12-10 | livraison | Une branche `claude/r11-<passe>` et une PR par passe ; fusion par Claude après `npm run verify` vert | Julien (widget) | ACCEPTED | ADR-004 §3 | `git revert -m 1 <merge>` |
| D-R11-03 | 2026-12-10 | V5-U02, V11-UX05 | Visuels Accueil/Explore = rendus 3D de notre moteur sur cuisines d'exemple fictives, étiquetés ; aucune photo tierce | Julien (widget) | ACCEPTED | plan P4 | retirer les rendus |
| D-R11-04 | 2026-12-10 | traçabilité | Préfixes d'ID V5-/V6-/V9-/V10-/V11-/R9-CAT pour éviter les collisions avec T/A du PRD V3 | CTO | ACCEPTED | ADR-004 §2 · `tests/requirements.test.ts` | revert P0 |
| D-R11-05 | 2026-12-10 | V11-UX10 | Partenaires fictifs seulement en bac à sable, `is_test`, étiquette visible, exclus hors TEST (restriction la plus sûre) | CTO | ACCEPTED (test en P6) | ADR-004 §4 | sans objet |
| D-R11-06 | 2026-12-10 | V5/V7 provenance | Correspondance des types de source existants vers UNKNOWN/USER_REPORTED/DOCUMENT_EXTRACTED/PROFESSIONAL_MEASURED/GENERIC_ASSUMPTION sans renommer le modèle | CTO | ACCEPTED | ADR-004 §5 | sans objet |
| D-R11-07 | 2026-12-10 | V8-S2 | room-configurator et Cabe sans licence → HOLD (lecture documentaire seulement) ; earcut HOLD (three.js triangule déjà) ; OpenPlan3D et polygon-clipping BENCHMARK | CTO | ACCEPTED | `docs/OSS_REGISTER.csv` · `tests/oss-register.test.ts` | sans objet |
| D-R11-08 | 2026-12-10 | V9 Replica | Méthode Replica réécrite (procédure originale) au SHA 77c9436 ; aucune installation ; deploy/launch et reproduction d'app exclus | CTO | ACCEPTED | `docs/REPLICA_METHOD.md` | sans objet |
| Q-R11-01 | 2026-12-10 | R9-CAT06 | Beckermann Smart sans poignées : 761 (dessins) vs 798 (nominal) | Julien | PROPOSED — ambiguïté conservée, aucun choix silencieux | catalogue R9 `QUESTIONS_METIER.md` | — |
| Q-R11-02 | 2026-12-10 | V9-S18, V9-S20, V9-S21 | Règles de fileur, de plan de travail L/U et tarifs autorisés | Julien | PROPOSED — BLOCKED tant que non validé | matrice | — |
| Q-R11-03 | 2026-12-10 | V10-C11 | Accès spécification + extension + instance Winner autorisées pour W1 | Julien | PROPOSED — W1 BLOCKED, repli W0 | ADR-004 §7 | — |
