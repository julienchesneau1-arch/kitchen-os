# Reprise

Reprends KitchenOS sans recommencer. Lis `00_MASTERBRIEF.md` (dossier R11, hors Git), puis dans ce dépôt :
`execution/STATE.md`, `execution/TRACEABILITY.csv`, `execution/DECISIONS.md`, `execution/EVIDENCE.md`,
`execution/RELEASE.md`, `PLAN.md` et `docs/adr/ADR-004-alignement-R11.md`.

1. Vérifie branche, commit et `git status` avant toute modification. Si l'état diverge de `STATE.md`, documente l'écart
   dans `STATE.md` ; ne réécris pas le travail existant.
2. Vérifie la visibilité du dépôt (`gh api repos/julienchesneau1-arch/kitchen-os --jq .private`) avant de versionner
   toute donnée fabricant, photo, PRD original ou maquette.
3. Reprends uniquement la dernière tâche ouverte de `STATE.md`. Une passe = une branche `claude/r11-<passe>` = une PR,
   fusionnée après `npm run verify` vert.
4. Un test non exécuté vaut NOT_RUN. Aucun pourcentage sans dénominateur explicite.
