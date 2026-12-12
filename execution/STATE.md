# État de reprise

Date : 2026-12-11 — P3b2a fusionnée (PR #10, 456b75b) ; P3b2b (matières, ambiances) en clôture ; dossiers Surface Engine R4 et UNFORM Integration R4 reçus (lecture seule, hors dépôt)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p3b2b-matieres` · base 456b75b (fusion P3b2a) — commit de la passe : voir `git log -1`
Baseline : P0 (77b371c), tranche verticale (158366a), P1 (705fa91), P1.1 (57986a7), P2a (6d93265), P2b (a4e8b13), P3a1 (528a255), P3a2 (e69a5bb), P3b1 (9cd7ed2) et P3b2a (456b75b) fusionnées
Passe active : P3b2b matières → à fusionner ; puis, après validation de P3b2 par Julien : audit de compatibilité R4 (`docs/audits/SURFACE_ENGINE_R4.md`, aucune implémentation sans accord) et audit delta UNFORM (`docs/audits/UNFORM_R4_DELTA.md`, documentation seule)
Sous-passes P3 (consigne Julien 11/12) : P3a1 · P3a2 · P3b1 · P3b2a (faits) · P3b2b matières (en clôture) · P3c Living Engine · P3d visite écran par clics ; aucune P4 avant qualification de P3
Tâche active : commit, push, PR et fusion de P3b2b ; arbitrage de l'écart résiduel de performance (D-R11-59) demandé à Julien
Dernière preuve : EV-R11-P3B2B-01..13 (verify 10/10 : vitest 381/381, Playwright 78/78 ; matrice 709 : PASS 497 · PARTIAL 57 · FAIL 0 · NOT_RUN 123 · BLOCKED 29 · N/A 3)
Changements utilisateur non committés : aucun connu
Livré par P3b2b :
- intention de matières `content.presentation` (extension additive, absente = rendu P3b1 inchangé) : 1 à 3 variantes, affectations globales, par groupe (Bas / Hauts / Colonnes / Îlot) et par meuble, ambiance ; hors scène, `geometryHash`, nomenclature, règles et `planSvg` (D-R11-54, D-R11-58) ;
- `packages/materials` (TS pur, sans dépendance) : 20 aspects génériques sans marque, finitions mate / satinée / brillante (rugosité H-47), veinage vertical / horizontal, 5 points de départ (naturelle, contemporaine, bicolore, îlot contrasté, méditerranéenne), résolution meuble → groupe → global → neutre, commandes annulables, purge à la suppression d'un meuble ;
- textures CC0 Poly Haven (10 jeux, sélection manuelle, registre `docs/ASSETS_REGISTER.csv` avec sha256), JPEG 1024 / 512 retenu après spike (D-R11-57, aucun KTX2, aucune dépendance) ; laques sans texture ;
- rendu : `MaterialCache` à compteur de références (une texture GPU par fichier), UV en mm locales à chaque pièce, chargement progressif (couleurs unies d'abord), 3 ambiances Jour / Fin de journée / Soir (`scene3d/lighting.ts`, soleil orienté H-48), paliers 0 / 1 / 2 et `initialTier` (H-49), carte d'ombre calculée une fois par état, pause de mesure après changement de palier et pendant le chargement (D-R11-59), environnement source libéré ;
- écran « Matières » (`/matieres/`, étape du parcours) : points de départ, lumière, surfaces (façades, plan, crédence, sol, murs, poignées), échantillons nommés avec coche (jamais la couleur seule), finition et veinage seulement s'ils sont permis, « Ce meuble » / « Revenir au groupe », variantes ; 390 : 3D en haut, panneau dessous ; ni curseur, ni valeur numérique, ni jargon ;
- cohérence des vues : Implantation, Matières, inspecteur, W0 `project_json` et PDF (« Intentions de matières (indicatives) ») lisent la même résolution ; le plan 2D reste neutre ;
- mesures `evidence/perf/p3b2/` (avant correctif, diagnostic par palier, campagne finale, endurance) et `docs/PERF_P3.md` ; captures `evidence/screenshots/p3b2/` (5 implantations × 3 ambiances, écran Matières 1440 et 390).
Limites connues : écart résiduel en Jour avec textures sous ralentissement CPU ×6 et mobile ×4 en rendu logiciel, pendant la descente de palier (méthode de la référence) — régime établi sans régression ; arbitrage Julien (D-R11-59) ; mesures sous Chromium headless + SwiftShader (non représentatif) ; appareils physiques BLOCKED (PRD-G2-04) ; revue humaine des captures NOT_RUN (PRD-G2-05) ; gain KTX2 non mesurable sans GPU matériel ; épaisseur et présence de crédence non réglables (constructif, Surface Engine R4) ; luminaires décoratifs en P3c.
Prochaine action : fusion de P3b2b ; rapport à Julien (captures, mesures, arbitrage) ; après sa validation : audit R4 (S0..S6) et audit delta UNFORM ; puis P3c Living Engine, P3d visite par clics, gate P3.
Blocages et décisions attendues (Julien) :
- écart résiduel de performance avec textures (D-R11-59) : accepter (recommandé), ou palier de départ abaissé pour les moteurs de rendu logiciels (re-mesure), ou autre ;
- validation de P3b2 (condition de l'audit de compatibilité R4, message R4) ;
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos, maquettes, dossiers R4 et UNFORM restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- UNFORM : marque candidate, non vérifiée juridiquement ; aucune route, aucun paquet, aucune base renommés ; aucune publication, aucun déploiement, aucun service payant sans accord ;
- usage des cotes coexistantes 761/798 (Q-R11-01 · BR-DIM-USAGE), y compris l'incidence d'une gorge choisie — attendu avec l'addendum R12 ;
- compatibilités des compositions (BR-FRONT-COMPOSITION, H-46) et proportions des rangées (H-44) : à faire valider par des concepteurs ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- Surface Engine R4 : registre et règles candidates citent des marques et documents fabricants ; rien n'entre dans le dépôt public sans décision ; aucune règle candidate n'est une validation industrielle ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
- immersion : visite écran par clics uniquement, casque / WebXR en HOLD (reprise du 11/12 §7) ; R12 industriel non chargé sans accord ;
- conventions de cotation extérieure (D-R11-33) : à faire relire par des concepteurs ; revue visuelle des captures P2 à P3b2 par Julien (PRD-G2-05) : NOT_RUN ;
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
