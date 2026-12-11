# État de reprise

Date : 2026-12-11 — P3a2 clôturée et fusionnée (PR #8, e69a5bb) sur accord de Julien ; P3b1 en cours de clôture
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p3b1-pieces` · base e69a5bb (fusion P3a2) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7), P2a (6d93265), P2b (a4e8b13), P3a1 (528a255) et P3a2 (e69a5bb) fusionnées
Passe active : P3b1 pièces paramétriques → à fusionner ; suivante : P3b2 matières, ambiances, lumière, paliers de qualité (`claude/r11-p3b2-matieres`)
Sous-passes P3 (consigne Julien 11/12) : P3a1 projection commune (fait) · P3a2 3D fidèle (fait) · P3b1 pièces (en cours) · P3b2 matières · P3c Living Engine · P3d visite écran par clics ; aucune P4 avant qualification de P3
Tâche active : commit, push, PR et fusion de P3b1
Dernière preuve : EV-R11-P3B1-01..09 (verify : EV-R11-P3B1-07 ; matrice finale : EV-R11-P3B1-08)
Changements utilisateur non committés : aucun connu
Livré par P3b1 :
- exigences PRD-G4-01..12 (consigne Julien, clôture P3a2) dans la matrice ;
- moteur pur `apps/web/lib/scene3d/parts.ts` : chaque module décomposé en pièces typées dans son enveloppe canonique (socle, caisson, portes, tiroirs, coulissants, façade d'appareil, poignées, gorge, plan de travail, crédence, cuve, verre de plaque, hotte), identifiants stables, surface de matière, sens du fil, provenance ;
- aucune référence fabricant ; composition inconnue jamais inventée : façade d'un seul tenant et texte « composition de façade non renseignée » (D-R11-52, question à Julien) ;
- style (poignée barre / bouton / profil / aucune, gorge, crédence) sans effet sur `geometryHash`, la scène, la nomenclature ni la W0 ; réglable par l'URL de recette seulement en P3b1 (D-R11-51) ;
- deux niveaux en 3D : enveloppe = vérification (IoU, sélection, cadrage, repli), pièces = rendu ; `?pieces3d=0` rend P3a2 sur le même build (D-R11-50) ;
- conventions d'affichage déclarées H-40 à H-45 (socle 100 / retrait 50, façade 19, joint 3, plan 30, poignées, rangées 1:2:3, crédence) ;
- captures avant / après sur 6 implantations, styles en élévation, mobile 390 (`evidence/screenshots/p3b1/`) ; captures vivantes déplacées dans `evidence/screenshots/p3/`, P3a2 figées (D-R11-53).
Limites connues : mesures GPU sous Chromium headless + SwiftShader (émulation, non représentatif) ; appareils physiques BLOCKED (PRD-G2-04) ; joues absentes du modèle canonique (non dessinées) ; débord du plan de travail non transporté par la scène (plan affleurant) ; tiroirs des variantes génériques non renseignés ; matières, éclairage réaliste, décor et visite non construits (P3b2 à P3d).
Prochaine action : P3b2 — `presentation.ambiance` persistée hors empreinte, bibliothèque de matières génériques (procédurales, Poly Haven CC0 seulement après spike mesuré), sens du fil, éclairage, paliers adaptés à l'appareil, écran « Matières » ; mesures `PERF_PASS=p3b2` contre la référence P3a2.
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
- conventions de cotation extérieure (D-R11-33) : à faire relire par des concepteurs ; revue visuelle des captures P2 / P3a1 / P3a2 / P3b1 par Julien (PRD-G2-05) : NOT_RUN ;
- composition générique des tiroirs (D-R11-52 PROPOSED) : proposition CTO à valider, non bloquante ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
