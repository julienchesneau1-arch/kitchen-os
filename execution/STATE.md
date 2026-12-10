# État de reprise

Date : 2026-12-10 (UTC ≈ 20:01)
Dépôt / branche / commit : `julienchesneau1-arch/kitchen-os` · `claude/r11-p1-1-stabilisation` · base 705fa91 (fusion P1, PR #3) — commit de la passe : voir `git log -1`
Baseline : PASS sur 43c28b1 (EV-R11-P0-01) ; P0 (77b371c), tranche verticale (158366a) et P1 (705fa91) fusionnées ; P1.1 vérifiée (EV-R11-P11-02, puis EV-R11-P11-06 après neutralisation)
Passe active : P1.1 Stabilisation → à fusionner ; suivante : P2 Studio 2D (`claude/r11-p2-studio`)
Tâche active : commit, push, PR et fusion de P1.1
Dernière preuve : EV-R11-P11-01 (dérive d'aimantation rouge → vert) · EV-R11-P11-04 (registres OSS et de réutilisation, mutation) · EV-R11-P11-05 (contrôle de fuite)
Changements utilisateur non committés : aucun connu
Livré par P1.1 (consignes Julien du 10/12) :
- dérive au ré-aimantage corrigée : point fixe, départage par cap, distances au µm ; contre-exemple conservé en L4-SNAP-05 ; L4-SNAP-04 de nouveau sur tous les candidats (D-R11-18) ;
- règles métier inconnues configurables et explicitement NON VALIDÉES : registre BR-* (`packages/domain/src/business-rules.ts`), seule une validation Julien tracée les qualifie (D-R11-19) ;
- cotes coexistantes (cas 761/798) : statut `coexisting`, désignations et sources conservées, choix d'usage par BR-DIM-USAGE non validée, aucune retenue silencieuse (D-R11-20) ;
- non-reconstruction vérifiée : 6 dépôts V8 clonés à SHA figé, licences lues ; `docs/REUSE_LEDGER.md` recoupé avec les package.json et le registre OSS, 0 code tiers copié (D-R11-21).
Prochaine action : P2 — tiroir contextuel unique, cotes module↔mur et module↔voisin éditables au clavier, indicateur de sauvegarde, 20 modules contigus sans dérive (V9-S02)
Blocages et décisions attendues (Julien) :
- dépôt encore PUBLIC (D-R11-01) → sources R11, données R9, photos et maquettes restent hors Git ; des libellés d'exigences PRD citent des noms et quelques cotes fabricants ;
- usage des cotes coexistantes 761/798 : implantation, nomenclature, affichage (Q-R11-01 · BR-DIM-USAGE) — attendu avec l'addendum R12 ;
- règles fileur / plan de travail / tarifs (Q-R11-02 · BR-FILLER, BR-WORKTOP, BR-PRICING) et BR-SIDE-FINISH, BR-CORNER-PLAN, BR-HEIGHTS-PLINTH, BR-DEPTH-660 : configurables, NON VALIDÉES ;
- relevé photos Smart : seconde lecture humaine (EV-R11-P1-06) ;
- catalogue industriel complet (R12) : intégration seulement en environnement privé et autorisé ;
- accès Winner W1 (Q-R11-03) ; tests humains, appareils réels, partenaires réels : BLOCKED.
Verdict global : HOLD lancement (non qualifié, aucune autorisation de staging ni de pilote)
