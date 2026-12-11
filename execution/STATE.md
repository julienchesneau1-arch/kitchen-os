# État de reprise

Date : 2026-12-11 — P3a1 validée par Julien (gate P3a1 du 11/12) ; P3a2 en cours de clôture
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p3a2-3d` · base 528a255 (fusion P3a1) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7), P2a (6d93265), P2b (a4e8b13) et P3a1 (528a255) fusionnées
Passe active : P3a2 3D fidèle, caméras, performance, repli → à fusionner ; suivante : P3b matières, personnalisation, cohérence esthétique (`claude/r11-p3b-matieres`)
Sous-passes P3 (consigne Julien 11/12) : P3a1 projection commune (fait) · P3a2 3D fidèle · P3b matières · P3c Living Engine · P3d visite écran par clics ; aucune P4 avant qualification de P3
Tâche active : commit, push, PR et fusion de P3a2
Dernière preuve : EV-R11-P3A2-01..15 (verify : EV-R11-P3A2-12)
Changements utilisateur non committés : aucun connu
Livré par P3a2 :
- 5 points du gate P3a1 dans la matrice (PRD-G3-01..05) ; scène unique 2D / W0 / PDF / 3D érigée en principe non négociable (PRD-G3-01) ;
- PDF : « ≈ » remplacé par « env. » (police standard sans ce glyphe), légende explicite (D-R11-37) ;
- cotes : traits interrompus aux croisements et sous les étiquettes, barre d'outils mobile qui libère les chaînes basses (D-R11-38) ;
- charnière : une seule mécanique (le `SwingSpec` du relevé P1) ; battants des portes de la pièce dessinés dans le Studio, la W0 et le PDF ; R-LAY-005 refactorisée à iso sur la même fonction ; portes de meubles sans charnière dans le modèle, rien d'inventé (D-R11-39) ;
- trois couches pures séparées : géométrie métier, apparence, décor (vide, réservé à P3c) (D-R11-40) ;
- 3D en mm exacts : murs extrudés vers l'extérieur (0 mm d'intrusion), vrais trous d'ouverture, sol au polygone exact, sous-parties dans l'enveloppe ; IoU 3D / 2D ≥ 0,9997 sur 5 implantations (D-R11-41) ;
- deux fonctions d'openPlan3D (MIT) adaptées avec notice ; aucune dépendance ajoutée (D-R11-42) ;
- caméras maison de poupée, perspective, dessus, élévation par mur, cadrage de la sélection ; murs masqués par orientation et par ombre portée (pièces en L) ; joints de modules (D-R11-44) ;
- performance : rendu à la demande, fusion des maillages (appels de dessin plafonnés), paliers de qualité ; mesures avant / après dans `docs/PERF_P3.md` (D-R11-45) ;
- replis : perte du contexte WebGL → vue axonométrique de la même géométrie, reprise automatique ; sans WebGL → axonométrie SVG 4 angles (D-R11-46) ;
- mobile < 1024 px : la 3D remplace le plan, bouton « Plan 2D », sélection conservée (D-R11-47) ;
- référence de performance figée : 48 mesures avant / après + endurance 20 min, empreintes sha256, refus d'écriture, seuils de régression significative (PRD-G3-06, D-R11-49).
Limites connues : mesures GPU sous Chromium headless + SwiftShader (rendu logiciel, émulation, non représentatif) ; appareils physiques BLOCKED (PRD-G2-04) ; conventions de cotation PARTIAL jusqu'à validation métier ; portes de meubles sans charnière dans le modèle ; matières, éclairage réaliste, décor et visite non construits (P3b à P3d).
Prochaine action : P3b1 — architecture paramétrique universelle des pièces (caisson, socle, portes, tiroirs, coulissants, poignées, gorges, plan de travail, joues, crédence, équipements) dans l'enveloppe canonique, sans référence fabricant ; puis P3b2 matières, lumière et paliers de qualité (consigne Julien, clôture P3a2).
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
- conventions de cotation extérieure (D-R11-33) : à faire relire par des concepteurs ; revue visuelle des captures P2 / P3a1 / P3a2 par Julien (PRD-G2-05) : NOT_RUN ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
