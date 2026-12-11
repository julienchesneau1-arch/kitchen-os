# État de reprise

Date : 2026-12-11 — P3 autorisée par Julien (gate P2 du 11/12, sous réserve de sa revue visuelle des captures)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p3a1-projection` · base a4e8b13 (fusion P2b, PR #6) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7), P2a (6d93265) et P2b (a4e8b13) fusionnées
Passe active : P3a1 projection canonique commune 2D / 3D → à fusionner ; suivante : P3a2 3D fidèle, caméras, performance, repli (`claude/r11-p3a2-3d`)
Sous-passes P3 (consigne Julien 11/12) : P3a1 projection commune · P3a2 3D fidèle · P3b matières · P3c Living Engine · P3d visite écran par clics ; aucune P4 avant qualification de P3
Tâche active : commit, push, PR et fusion de P3a1
Dernière preuve : EV-R11-P3A1-01..10 (verify : EV-R11-P3A1-07)
Changements utilisateur non committés : aucun connu
Livré par P3a1 :
- 5 exigences du gate P2 dans la matrice (PRD-G2-01..05) ; G2-04 appareils physiques BLOCKED, G2-05 revue humaine NOT_RUN sans test rattaché ;
- bandeau « Non enregistré » lisible en 390 px (PRD-G2-01) ;
- scène `kitchenos.scene/2` (étiquettes, type et étendue de façade, plan de travail, sens d'ouverture) et `geometryHash` distinct de `sceneDigest` (D-R11-32) ;
- chaînes de cotes par mur et cotation extérieure calculées depuis la scène, somme exacte, « ≈ » sans ajustement silencieux (D-R11-33, conventions PROPOSED à valider par des concepteurs) ;
- symboles 2D génériques dérivés des seules étiquettes (D-R11-34) ;
- une source, trois rendus : Studio (calque « Cotes extérieures », désactivé par défaut), W0 SVG, PDF à l'échelle normalisée choisie cotes comprises (D-R11-35) ;
- implantations de référence fictives linéaire, L, U, îlot, biais, charge 100 modules (D-R11-36).
Limites connues : sens d'ouverture des portes non dessiné (charnière absente du modèle) ; en 390 px les chaînes basses passent sous les commandes flottantes ; lignes de cote croisées aux angles rentrants.
Prochaine action : P3a2 — baseline de performance du `Studio3D` actuel, puis 3D en mm exacts (murs sans intrusion, vrais trous d'ouverture), caméras, synchronisation de sélection, paliers de qualité, perte de contexte WebGL et repli axonométrique SVG.
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
- conventions de cotation extérieure (D-R11-33) : à faire relire par des concepteurs ; revue visuelle des captures P2 / P3a1 par Julien (PRD-G2-05) : NOT_RUN ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
