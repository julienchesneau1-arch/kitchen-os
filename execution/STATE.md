# État de reprise

Date : 2026-12-11 (UTC ≈ 02:30) — reprise du 11/12 (dossier de Julien, SHA256 vérifiés, extrait hors Git dans `.private-data/reprise-1112/`)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p2-studio` · base 57986a7 (fusion P1.1, PR #4) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91) et P1.1 (57986a7) fusionnées ; P2a vérifiée (EV-R11-P2-03)
Passe active : P2a Studio 2D — interaction → à fusionner ; suivante : P2b Maison vivante (`claude/r11-p2-maison-vivante`)
Tâche active : commit, push, PR et fusion de P2a
Dernière preuve : EV-R11-P2-01 (dérive mur oblique rouge → vert) · EV-R11-P2-02 (E2E P2 7/7) · EV-R11-P2-03 (verify 10/10)
Changements utilisateur non committés : aucun connu
Livré par P2a :
- cotes exactes sur 4 côtés, éditables au clavier et au tactile, jamais 0 par défaut, côtés « Côté / Dos / Façade » (D-R11-22) ;
- tiroir contextuel unique, une action primaire par contexte, onglets ARIA itinérants (D-R11-23, D-R11-25) ;
- sauvegarde locale réelle, erreur de stockage visible + téléchargement de secours, reprise après crash du rendu (D-R11-24) ;
- 20 modules contigus sans dérive (L6-ROW-01) ; dérive résiduelle de ré-aimantation sur mur oblique trouvée et corrigée (D-R11-26, L6-SNAP-02) ;
- largeur au clavier + annuler/rétablir + rechargement : projection et empreinte identiques (L6-E2E-06) ; mur oblique coté contre oracle analytique (L6-E2E-07).
Prochaine action : P2b — inventaire OSS (tableau installé/manquant/candidat), jetons Maison vivante, polices OFL auto-hébergées, bandeau 64 px, étapes, groupe flottant, panneau repliable, panneau inférieur mobile, captures 1440/1024/390 comparées aux maquettes (hors Git)
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
