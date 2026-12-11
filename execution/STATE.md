# État de reprise

Date : 2026-12-11 — P3b1 fusionnée (PR #9, 9cd7ed2) ; P3b2a (façades) en cours de clôture ; dossier Surface Engine R4 reçu (lecture seule, audit après P3b2)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p3b2a-facades` · base 9cd7ed2 (fusion P3b1) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7), P2a (6d93265), P2b (a4e8b13), P3a1 (528a255), P3a2 (e69a5bb) et P3b1 (9cd7ed2) fusionnées
Passe active : P3b2a façades → à fusionner ; suivante : P3b2b matières, finitions, veinage, ambiances, qualité, écran « Matières » (`claude/r11-p3b2b-matieres`), puis audit de compatibilité R4 (`docs/audits/SURFACE_ENGINE_R4.md`, aucune implémentation sans accord)
Sous-passes P3 (consigne Julien 11/12) : P3a1 (fait) · P3a2 (fait) · P3b1 (fait) · P3b2a façades (en cours) · P3b2b matières · P3c Living Engine · P3d visite écran par clics ; aucune P4 avant qualification de P3
Tâche active : commit, push, PR et fusion de P3b2a
Dernière preuve : EV-R11-P3B2A-01..10 (verify 10/10 : vitest 354/354, Playwright 69/69 ; matrice 709 : PASS 488 · PARTIAL 53 · FAIL 0 · NOT_RUN 136 · BLOCKED 29 · N/A 3)
Changements utilisateur non committés : aucun connu
Livré par P3b2a :
- exigences PRD-G5-01..13 (consigne Julien, clôture P3b1) dans la matrice ; G5-01..05 couvertes par cette passe, G5-06..13 (matières) en P3b2b ;
- D-R11-52 ACCEPTED (Julien) : composition GÉNÉRIQUE de façade par meuble (8 compositions), jamais une référence certifiée, proportions dites génériques partout, validation finale par le concepteur ;
- ligne de partage constructif / esthétique (D-R11-54) : composition et système de prise dans le modèle canonique, par commandes annulables, vérifiés par les règles ; l'esthétique (P3b2b) restera hors scène et hors empreinte ;
- extension additive du schéma 3 (D-R11-55) : `front.composition`, `layout.frontSystem` ; projets existants octet pour octet identiques ; nomenclature W0 `/2` et PDF ;
- règles (D-R11-56) : R-LAY-007 1.2.0 (union vantaux + tiroirs, débattement re-dérivé), R-LAY-013 (jamais PASS ; gorge → hauteurs à valider), BR-FRONT-COMPOSITION non validée, proposition H-46 ;
- interface : inspecteur « Façade » (pictogrammes issus de la même table que la 3D, compatibles seulement, « Non renseignée »), réglage « Poignées » avec avertissement gorge ; 44 px (radio native couvrant le libellé, défaut 18 × 18 trouvé par L6-UX-02 et corrigé, EV-R11-P3B2A-06), clavier, sélection non portée par la couleur seule ;
- 3D : rangées de la composition (provenance `user_generic`), style dérivé du système de prise, URL de recette prioritaire ; symbole 2D des tiroirs selon les rangées ;
- amendement ADR-003 : couches géométrie / construction / apparence / textures (compatibilité Surface Engine R4).
Limites connues : aucune mesure de performance propre à P3b2a (NOT_RUN, campagne complète en P3b2b) ; mesures GPU sous Chromium headless + SwiftShader (émulation, non représentatif) ; appareils physiques BLOCKED (PRD-G2-04) ; proportions des rangées génériques (H-44) ; compatibilités H-46 non validées ; joues absentes du modèle canonique ; débord du plan non transporté par la scène ; matières, éclairage, décor et visite non construits (P3b2b à P3d).
Prochaine action : P3b2b — `content.presentation`, bibliothèque d'aspects génériques sans marque, textures CC0 (accès réseau à demander) ou procédurales, spike JPEG / KTX2 mesuré, ambiances, paliers, écran « Matières » ; `PERF_PASS=p3b2` contre P3a2 et P3b1.
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos, maquettes et dossier R4 restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 (Q-R11-01 · BR-DIM-USAGE), y compris l'incidence d'une gorge choisie — attendu avec l'addendum R12 ;
- compatibilités des compositions (BR-FRONT-COMPOSITION, H-46) et proportions des rangées (H-44) : à faire valider par des concepteurs ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- Surface Engine R4 : registre et règles candidates citent des marques et documents fabricants ; rien n'entre dans le dépôt public sans décision ; aucune règle candidate n'est une validation industrielle ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
- conventions de cotation extérieure (D-R11-33) : à faire relire par des concepteurs ; revue visuelle des captures P2 à P3b2a par Julien (PRD-G2-05) : NOT_RUN ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
