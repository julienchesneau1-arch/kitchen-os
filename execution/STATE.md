# État de reprise

Date : 2026-12-11 (UTC ≈ 03:30) — reprise du 11/12 (dossier de Julien, SHA256 vérifiés, extrait hors Git dans `.private-data/reprise-1112/`)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p2-maison-vivante` · base 6d93265 (fusion P2a, PR #5) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7) et P2a (6d93265) fusionnées ; P2b vérifiée (EV-R11-P2-10)
Passe active : P2b Maison vivante → à fusionner ; gate « P2 qualifié » à présenter à Julien ; suivante : P3a scène fidèle et matières (`claude/r11-p3-matieres`)
Tâche active : commit, push, PR et fusion de P2b
Dernière preuve : EV-R11-P2-06 (captures avant/après) · EV-R11-P2-08 (UX 8/8) · EV-R11-P2-09 (mutations rouges) · EV-R11-P2-10 (verify)
Changements utilisateur non committés : aucun connu
Livré par P2b :
- identité « Maison vivante » : jetons en source unique, polices OFL auto-hébergées, icônes ISC, contraste AA calculé, reduced-motion (D-R11-27) ;
- Studio plein écran : bandeau 64 px, étapes, « Continuer » unique, plan ≥ 70 % de la largeur, zoom/déplacement/ajuster, panneau 340 px repliable mémorisé, onglets Ajouter/Proposer/Projet/Contrôles, panneau inférieur mobile (D-R11-28) ;
- cibles 44 px (D-R11-29) ; conflit icône + texte, compteur visible aussi pendant l'édition d'un meuble ;
- défaut corrigé : rechargement immédiat du relevé sans perte (D-R11-30, L6-SAVE-02) ;
- captures réelles avant/après (3 viewports × 8 états) et comparaison écart par écart aux maquettes (docs/DESIGN_P2B.md, D-R11-31).
Prochaine action : gate P2 (rapport + captures à Julien), puis P3a — `geometryHash` distinct de `sceneDigest`, liaisons de matières, matières procédurales génériques, éclairage, perte de contexte WebGL → repli 2D (V9-S10), écran « Matières » ; cotation globale (D-R11-31) planifiée ensuite
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
