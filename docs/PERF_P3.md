# Performance de la vue 3D — P3 (mesures avant / après)

> **Environnement : Chromium headless + SwiftShader (rendu WebGL logiciel sur CPU), émulation, non représentatif d'un appareil physique.**
> Les profils « modeste » et « mobile » sont des émulations (ralentissement CPU par CDP, viewport et densité d'écran) :
> ils ne remplacent pas une mesure sur matériel réel. **Appareils physiques : BLOCKED (PRD-G2-04).**
> Les images par seconde sont **relevées, jamais promises** (cibles indicatives de la reprise §7 : 30 sur matériel modeste, 60 sur desktop).

## Méthode (identique avant et après)

- Harnais : `apps/web/perf/perf-3d.spec.ts` + `playwright.perf.config.ts`, commande `npm run perf:3d` (hors `verify`), une exécution par cellule
  (variance entre exécutions **non mesurée**).
- « Avant » = `evidence/perf/p3a/baseline/` : `Studio3D` hérité de L3 (`three-scene.ts`), sur la branche P3a2 avant réécriture.
  « Après » = `evidence/perf/p3a/apres/` : couches `apps/web/lib/scene3d/` et `Studio3D` réécrit (D-R11-40..48).
- Instrumentation WebGL installée avant le chargement de la page, agnostique du moteur : appels de dessin, triangles, rendus vers l'écran.
- 1re image : clic sur « 3D » → premier appel de dessin. Orbite scriptée à la souris (~4 s). Tas JS par CDP après ramasse-miettes.
- Perte de contexte : `WEBGL_lose_context.loseContext()` puis `restoreContext()`, projet (`localStorage`) et empreinte de scène comparés.
- Profils : `desktop` 1280×720 DPR 1 · `modeste-x4` / `modeste-x6` idem avec CPU ralenti ×4 / ×6 · `mobile-x4` 390×844 DPR 2, CPU ×4.
- Implantations fictives (`packages/fixtures/src/layout.ts`, D-R11-36) : linéaire, L, U, îlot, mur oblique, charge à 100 modules.

## Résultats par profil et implantation (av = avant, ap = après)

| Profil | Implantation | Modules | 1re image (ms) av → ap | Appels de dessin / rendu av → ap | Triangles / rendu av → ap | Images rendues /s av → ap | Image p95 (ms) av → ap | Tâches longues av → ap | Tas après orbite (Mo) av → ap |
|---|---|---|---|---|---|---|---|---|---|
| desktop | LIN | 8 | 553,8 → 546,3 | 14 → 8 | 168 → 176 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,5 → 8,8 |
| desktop | L | 10 | 449,6 → 492 | 16 → 8 | 192 → 179 | 59,8 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,5 → 9 |
| desktop | U | 14 | 470,2 → 479,7 | 20 → 8 | 240 → 269 | 60 → 59,3 | 16,7 → 16,8 | 0 → 0 | 8,8 → 9,1 |
| desktop | ILOT | 9 | 464,9 → 469,5 | 15 → 8 | 180 → 191 | 60 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,5 → 8,9 |
| desktop | OBL | 6 | 472,1 → 485,7 | 10 → 8 | 120 → 117 | 60 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,2 → 8,7 |
| desktop | STRESS100 | 100 | 484,5 → 503,5 | 104 → 7 | 1 248 → 1 590 | 59,8 → 59,8 | 16,7 → 16,7 | 0 → 0 | 12,9 → 12 |
| modeste-x4 | LIN | 8 | 833,5 → 846,9 | 14 → 8 | 168 → 175 | 58,3 → 59,5 | 16,7 → 16,8 | 0 → 0 | 8,4 → 8,8 |
| modeste-x4 | L | 10 | 832,6 → 912 | 16 → 8 | 192 → 179 | 56,3 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,5 → 8,9 |
| modeste-x4 | U | 14 | 847,7 → 864,9 | 20 → 8 | 240 → 267 | 56,3 → 59,3 | 16,7 → 16,8 | 0 → 0 | 8,8 → 9 |
| modeste-x4 | ILOT | 9 | 750,1 → 907,5 | 15 → 8 | 180 → 189 | 58 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,5 → 8,8 |
| modeste-x4 | OBL | 6 | 785,5 → 878,5 | 10 → 8 | 120 → 117 | 58 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,2 → 8,7 |
| modeste-x4 | STRESS100 | 100 | 958,7 → 1 131,3 | 104 → 7 | 1 248 → 1 590 | 37,3 → 59,3 | 16,8 → 16,7 | 0 → 0 | 12,9 → 11,9 |
| modeste-x6 | LIN | 8 | 1 290,2 → 1 173,8 | 14 → 8 | 168 → 169 | 41,2 → 59 | 16,7 → 16,7 | 0 → 0 | 8,4 → 8,6 |
| modeste-x6 | L | 10 | 1 146,6 → 1 251,2 | 16 → 8 | 192 → 179 | 42,4 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,5 → 8,9 |
| modeste-x6 | U | 14 | 1 077,9 → 1 261,2 | 20 → 8 | 240 → 264 | 37,7 → 58,5 | 16,7 → 16,7 | 0 → 0 | 8,8 → 8,9 |
| modeste-x6 | ILOT | 9 | 1 071,4 → 1 213 | 15 → 8 | 180 → 187 | 37 → 59,3 | 16,7 → 16,8 | 0 → 0 | 8,5 → 8,7 |
| modeste-x6 | OBL | 6 | 1 151,7 → 1 110,1 | 10 → 8 | 120 → 118 | 35,1 → 59,3 | 16,7 → 16,8 | 0 → 0 | 8,2 → 8,5 |
| modeste-x6 | STRESS100 | 100 | 1 610 → 1 478,9 | 104 → 7 | 1 248 → 1 590 | 31 → 56,8 | 16,7 → 16,8 | 0 → 0 | 12,9 → 11,9 |
| mobile-x4 | LIN | 8 | 842,7 → 932,1 | 14 → 8 | 168 → 168 | 44,4 → 58,5 | 16,8 → 16,8 | 0 → 0 | 8,4 → 8,7 |
| mobile-x4 | L | 10 | 814,5 → 1 046,6 | 16 → 8 | 192 → 179 | 43,9 → 58,3 | 16,8 → 16,8 | 0 → 0 | 8,5 → 8,7 |
| mobile-x4 | U | 14 | 908,4 → 971 | 20 → 8 | 240 → 263 | 40,4 → 58,8 | 16,7 → 16,7 | 0 → 0 | 8,8 → 9 |
| mobile-x4 | ILOT | 9 | 866,1 → 960,7 | 15 → 8 | 180 → 185 | 34 → 59 | 16,7 → 16,7 | 0 → 0 | 8,5 → 8,8 |
| mobile-x4 | OBL | 6 | 896,1 → 868,5 | 10 → 8 | 120 → 118 | 36,4 → 59,3 | 16,7 → 16,8 | 0 → 0 | 8,2 → 8,6 |
| mobile-x4 | STRESS100 | 100 | 1 027,2 → 913,2 | 104 → 7 | 1 248 → 1 590 | 33 → 57,8 | 16,7 → 16,8 | 0 → 0 | 12,8 → 12 |

### Perte puis restauration du contexte WebGL

| Profil | Implantation | Perte de contexte : message av → ap | Rendu repris av → ap | Projet / empreinte intacts av → ap |
|---|---|---|---|---|
| desktop | LIN | non → oui | oui → oui | oui → oui |
| desktop | L | non → oui | oui → oui | oui → oui |
| desktop | U | non → oui | oui → oui | oui → oui |
| desktop | ILOT | non → oui | oui → oui | oui → oui |
| desktop | OBL | non → oui | oui → oui | oui → oui |
| desktop | STRESS100 | non → oui | oui → oui | oui → oui |
| modeste-x4 | LIN | non → oui | oui → oui | oui → oui |
| modeste-x4 | L | non → oui | oui → oui | oui → oui |
| modeste-x4 | U | non → oui | oui → oui | oui → oui |
| modeste-x4 | ILOT | non → oui | oui → oui | oui → oui |
| modeste-x4 | OBL | non → oui | oui → oui | oui → oui |
| modeste-x4 | STRESS100 | non → oui | oui → oui | oui → oui |
| modeste-x6 | LIN | non → oui | oui → oui | oui → oui |
| modeste-x6 | L | non → oui | oui → oui | oui → oui |
| modeste-x6 | U | non → oui | oui → oui | oui → oui |
| modeste-x6 | ILOT | non → oui | oui → oui | oui → oui |
| modeste-x6 | OBL | non → oui | oui → oui | oui → oui |
| modeste-x6 | STRESS100 | non → oui | oui → oui | oui → oui |
| mobile-x4 | LIN | non → oui | oui → oui | oui → oui |
| mobile-x4 | L | non → oui | oui → oui | oui → oui |
| mobile-x4 | U | non → oui | oui → oui | oui → oui |
| mobile-x4 | ILOT | non → oui | oui → oui | oui → oui |
| mobile-x4 | OBL | non → oui | oui → oui | oui → oui |
| mobile-x4 | STRESS100 | non → oui | oui → oui | oui → oui |

## Lecture

- **Appels de dessin** : 10 à 104 avant (un maillage par boîte) → 7 à 8 après, **constants quel que soit le nombre de modules**
  (fusion par matériau, D-R11-45). Plafond vérifié sans navigateur par `[L7-PERF-02]` sur la charge à 100 modules.
- **Images rendues par seconde pendant l'orbite** (médianes par profil) : desktop 59,9 → 59,5 ; ×4 57,2 → 59,5 ; ×6 37,4 → 59,2 ;
  mobile ×4 38,4 → 58,7. Minimum observé, toutes implantations : ×6 31 → 56,8 ; mobile ×4 33 → 57,8. Le gain vient de la fusion
  des maillages (moins de travail CPU par image), pas d'une baisse de qualité : la géométrie est plus riche (vrais trous, sous-parties).
- **Triangles** : légère hausse (100 modules : 1 248 → 1 590) due aux murs percés et aux sous-parties ; sans effet mesuré sur la cadence.
- **1re image** (médianes) : desktop 471 → 489 ms ; ×4 833 → 893 ms ; ×6 1 149 → 1 232 ms ; mobile ×4 881 → 946 ms.
  **Pas d'amélioration** : +4 à +8 %, à l'intérieur d'une variance non mesurée (une seule exécution par cellule). Le calcul de la géométrie
  fusionnée se fait avant la première image. Piste P3b si la hausse se confirme : précalcul hors du fil principal, non engagé.
- **Tas JS après orbite** : +0,3 à +0,5 Mo sur les petites implantations, −0,9 Mo sur la charge à 100 modules.
- **Image p95** : 16,7–16,8 ms partout, avant comme après ; aucune tâche longue pendant l'orbite.
- **Perte de contexte** : avant, aucun message et un canevas vide jusqu'à la restauration ; après, message « Vue 3D interrompue — votre
  projet est intact » et vue axonométrique de la même géométrie, puis reprise automatique. Projet et empreinte de scène intacts dans les
  deux cas (48 / 48).

## Poids du code 3D (build statique, déterministe)

- JS statique total (`apps/web/out/_next/static`) : 2 289 034 o (fin P3a1, EV-R11-P3A1-09) → 2 295 959 o (+6 925 o, +0,3 %).
- Code 3D chargé **à la demande** au clic sur « 3D » (trois fichiers : three.js 0.187 en deux parties, OrbitControls et vue) :
  367 858 + 383 421 + 38 874 = 790 153 o (gzip −9 : 203 375 o). Aucune dépendance ajoutée.
- La mesure réseau du harnais (`js3dBytes`) varie de 0,41 à 0,89 Mo selon que d'autres morceaux de page arrivent pendant la mesure :
  elle n'est **pas** retenue comme critère ; le poids de référence est celui du build ci-dessus.

## Endurance

- Une exécution, après seulement (la baseline n'en comportait pas) : implantation U, desktop 1280×720, orbite continue, tas JS relevé
  toutes les 30 s après ramasse-miettes (`evidence/perf/p3a/apres/endurance.json`).
- 40 relevés sur 20,1 min : tas entre 8,9 et 9,6 Mo, 9,2 Mo au premier relevé, 8,9 Mo au dernier :
  **aucune dérive observée** ; 595 775 appels de dessin cumulés, rendu actif jusqu’au bout.

## Référence figée pour les passes 3D suivantes (Julien, clôture P3a2)

- Les 48 mesures ci-dessus (24 avant, 24 après) et l'endurance sont **la référence** de toutes les passes 3D (PRD-G3-06, D-R11-49).
  Empreintes sha256 dans `evidence/perf/REFERENCE.json`, vérifiées par `[PRD-G3-06]` ; le harnais refuse d'écrire dans ces dossiers
  (`PERF_PASS=<passe> PERF_LABEL=<étiquette> npm run perf:3d` pour une nouvelle mesure).
- Régression significative, à expliquer, mesurer et faire arbitrer : seuils de D-R11-49 (cadence médiane −10 %, cellule ×6 ou mobile
  sous 30 images/s, 1re image +20 %, tas +25 % ou +5 Mo, appels de dessin au-delà du double, projet modifié après perte de contexte).
- **Limite** : scènes génériques sans texture ni décor, rendu logiciel émulé. Les passes P3b (matières), P3c (décor) et P3d (visite)
  ajoutent textures, lumières et objets : ces chiffres ne sont **pas acquis** pour elles, ni sur appareil réel.

## P3b1 — pièces paramétriques, comparaison à la référence P3a2

- **Méthode inchangée** : même harnais, même grille de 6 implantations × 4 profils, même conteneur. Build du commit de la passe
  (`apps/web/lib/scene3d/parts.ts` sha256 4ecd9c1a…), `PERF_PASS=p3b1 PERF_LABEL=apres PERF_ENDURANCE_MIN=10 npm run perf:3d`,
  `evidence/perf/p3b1/apres/`. « réf » = `evidence/perf/p3a/apres` (référence figée, D-R11-49), « p3b1 » = rendu par pièces.
- Chromium headless + SwiftShader : émulation, **non représentatif** d'un appareil réel.

| Profil | Cadence médiane réf → p3b1 (im/s) | Écart | 1re image médiane réf → p3b1 (ms) | Écart |
|---|---|---|---|---|
| desktop | 59,5 → 59,8 | +0,5 % | 489 → 476 | −2,6 % |
| modeste-x4 | 59,5 → 59,5 | 0 % | 893 → 839 | −6,0 % |
| modeste-x6 | 59,1 → 59,5 | +0,6 % | 1 232 → 1 160 | −5,8 % |
| mobile-x4 | 58,6 → 59,5 | +1,4 % | 946 → 888 | −6,2 % |

| Profil | Implantation | Modules | 1re image (ms) réf → p3b1 | Appels de dessin / rendu réf → p3b1 | Triangles / rendu réf → p3b1 | Images rendues /s réf → p3b1 | Image p95 (ms) réf → p3b1 | Tâches longues réf → p3b1 | Tas après orbite (Mo) réf → p3b1 |
|---|---|---|---|---|---|---|---|---|---|
| desktop | LIN | 8 | 546,3 → 545,5 | 8 → 13 | 176 → 562 | 59,5 → 59,8 | 16,7 → 16,7 | 0 → 0 | 8,8 → 9,1 |
| desktop | L | 10 | 492 → 557 | 8 → 13 | 179 → 785 | 59,5 → 59,8 | 16,7 → 16,8 | 0 → 0 | 9 → 9,2 |
| desktop | U | 14 | 479,7 → 467,1 | 8 → 13 | 269 → 1 066 | 59,3 → 59,8 | 16,8 → 16,8 | 0 → 0 | 9,1 → 9,4 |
| desktop | ILOT | 9 | 469,5 → 470,2 | 8 → 13 | 191 → 694 | 59,5 → 59,8 | 16,7 → 16,7 | 0 → 0 | 8,9 → 9,1 |
| desktop | OBL | 6 | 485,7 → 458,3 | 8 → 13 | 117 → 517 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,7 → 9 |
| desktop | STRESS100 | 100 | 503,5 → 481,9 | 7 → 10 | 1 590 → 8 210 | 59,8 → 59,8 | 16,7 → 16,8 | 0 → 0 | 12 → 12,5 |
| modeste-x4 | LIN | 8 | 846,9 → 838,2 | 8 → 13 | 175 → 561 | 59,5 → 59,5 | 16,8 → 16,8 | 0 → 0 | 8,8 → 9 |
| modeste-x4 | L | 10 | 912 → 840,3 | 8 → 13 | 179 → 785 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,9 → 9,1 |
| modeste-x4 | U | 14 | 864,9 → 849,8 | 8 → 13 | 267 → 1 065 | 59,3 → 59,5 | 16,8 → 16,8 | 0 → 0 | 9 → 9,3 |
| modeste-x4 | ILOT | 9 | 907,5 → 812,2 | 8 → 13 | 189 → 694 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,8 → 9,1 |
| modeste-x4 | OBL | 6 | 878,5 → 820,3 | 8 → 13 | 117 → 518 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,7 → 8,8 |
| modeste-x4 | STRESS100 | 100 | 1 131,3 → 1 130,9 | 7 → 10 | 1 590 → 8 210 | 59,3 → 59,3 | 16,7 → 16,7 | 0 → 0 | 11,9 → 12,5 |
| modeste-x6 | LIN | 8 | 1 173,8 → 1 083,4 | 8 → 13 | 169 → 560 | 59 → 59,5 | 16,7 → 16,8 | 0 → 0 | 8,6 → 8,9 |
| modeste-x6 | L | 10 | 1 251,2 → 1 035,5 | 8 → 13 | 179 → 784 | 59,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,9 → 9 |
| modeste-x6 | U | 14 | 1 261,2 → 1 156,2 | 8 → 13 | 264 → 1 064 | 58,5 → 59,5 | 16,7 → 16,7 | 0 → 0 | 8,9 → 9,3 |
| modeste-x6 | ILOT | 9 | 1 213 → 1 164,3 | 8 → 13 | 187 → 691 | 59,3 → 59,5 | 16,8 → 16,8 | 0 → 0 | 8,7 → 9 |
| modeste-x6 | OBL | 6 | 1 110,1 → 1 205,8 | 8 → 13 | 118 → 517 | 59,3 → 59,5 | 16,8 → 16,8 | 0 → 0 | 8,5 → 8,8 |
| modeste-x6 | STRESS100 | 100 | 1 478,9 → 1 968,4 | 7 → 10 | 1 590 → 8 210 | 56,8 → 58,8 | 16,8 → 16,8 | 0 → 0 | 11,9 → 12,4 |
| mobile-x4 | LIN | 8 | 932,1 → 893,9 | 8 → 13 | 168 → 560 | 58,5 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,7 → 9 |
| mobile-x4 | L | 10 | 1 046,6 → 888,2 | 8 → 13 | 179 → 785 | 58,3 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,7 → 9,1 |
| mobile-x4 | U | 14 | 971 → 834 | 8 → 13 | 263 → 1 060 | 58,8 → 59,8 | 16,7 → 16,7 | 0 → 0 | 9 → 9,2 |
| mobile-x4 | ILOT | 9 | 960,7 → 901,2 | 8 → 13 | 185 → 691 | 59 → 59,5 | 16,7 → 16,8 | 0 → 0 | 8,8 → 9,1 |
| mobile-x4 | OBL | 6 | 868,5 → 887,3 | 8 → 13 | 118 → 518 | 59,3 → 59,5 | 16,8 → 16,7 | 0 → 0 | 8,6 → 8,8 |
| mobile-x4 | STRESS100 | 100 | 913,2 → 885,7 | 7 → 10 | 1 590 → 8 210 | 57,8 → 57,8 | 16,8 → 16,8 | 0 → 0 | 12 → 12,5 |

| Profil | Implantation | JS 3D (o) réf → p3b1 | Perte de contexte : message réf → p3b1 | Rendu repris réf → p3b1 | Projet / empreinte intacts réf → p3b1 |
|---|---|---|---|---|---|
| desktop | LIN | 842 641 → 859 872 | oui → oui | oui → oui | oui → oui |
| desktop | L | 467 678 → 861 751 | oui → oui | oui → oui | oui → oui |
| desktop | U | 483 241 → 493 893 | oui → oui | oui → oui | oui → oui |
| desktop | ILOT | 883 264 → 859 491 | oui → oui | oui → oui | oui → oui |
| desktop | OBL | 483 241 → 523 798 | oui → oui | oui → oui | oui → oui |
| desktop | STRESS100 | 851 099 → 893 916 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | LIN | 485 501 → 476 070 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | L | 442 518 → 493 893 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | U | 851 099 → 478 330 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | ILOT | 469 938 → 493 893 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | OBL | 885 524 → 493 893 | oui → oui | oui → oui | oui → oui |
| modeste-x4 | STRESS100 | 483 241 → 491 633 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | LIN | 467 678 → 491 633 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | L | 483 241 → 491 633 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | U | 467 678 → 476 070 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | ILOT | 476 662 → 491 633 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | OBL | 483 241 → 485 054 | oui → oui | oui → oui | oui → oui |
| modeste-x6 | STRESS100 | 467 678 → 447 008 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | LIN | 483 241 → 476 070 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | L | 467 678 → 482 794 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | U | 485 501 → 491 633 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | ILOT | 469 938 → 437 607 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | OBL | 483 241 → 476 070 | oui → oui | oui → oui | oui → oui |
| mobile-x4 | STRESS100 | 483 241 → 450 629 | oui → oui | oui → oui | oui → oui |

### Lecture P3b1

- **Régressions significatives (seuils D-R11-49) : 0.** Perte de contexte : message, reprise, projet et empreinte intacts sur 24/24.
- **Appels de dessin** 8 → 13 (7 → 10 à 100 modules) : cinq surfaces nouvelles (socle, poignées, crédence, inox, verre), un maillage
  fusionné par surface. Le nombre dépend des surfaces, pas des modules ; il reste sous le double de la référence et sous le plafond
  de 16 vérifié par `[PRD-G4-09][PRD-G4-11][L7-3D-10]`.
- **Triangles** ×3 à ×5 (1 590 → 8 210 à 100 modules, 682 pièces) : boîtes simples, sans courbe.
- **Cadence** : environ 60 images/s avant comme après. Le rendu logiciel plafonne à la fréquence d'affichage : la cadence ne
  départage pas ces deux scènes et ne prédit rien pour les scènes texturées de P3b2.
- **1re image** : médianes −3 à −6 % (bruit de mesure). Une cellule s'écartait : modeste ×6 à 100 modules, 1 479 → 1 968 ms
  (+33 %). Répétée trois fois (`evidence/perf/p3b1/repet-1..3/`) : 1 648, 1 524 et 1 597 ms. Le 1 968 était un pic isolé ; le
  surcoût est de +3 à +11 % à 100 modules sous ralentissement ×6 (médiane des quatre exécutions 1 622 ms, +9,7 %), dû à la
  décomposition en pièces ; il reste sous le seuil de +20 %.
  La variance des autres cellules n'est pas mesurée (une exécution chacune).
- **Tas après orbite** +0,1 à +0,6 Mo.
- **Endurance** : 10 min (la référence en compte 20), implantation U, desktop, `evidence/perf/p3b1/apres/endurance.json` :
  20 relevés, tas entre 9,2 et 9,9 Mo, 9,5 au premier relevé, 9,2 au dernier ; **aucune dérive observée** ; 479 466 appels de
  dessin cumulés.
- **Poids** : JS statique 2 295 959 o (main e69a5bb, recompilé pour la comparaison) → 2 306 104 o (+10 145 o, +0,4 %). Morceau de
  la vue 3D chargé à la demande : 38 874 → 47 266 o. three.js inchangé, aucune dépendance ajoutée.
- **Non acquis** : appareils physiques (PRD-G2-04 BLOCKED), matières et textures (P3b2), décor (P3c), visite (P3d).

## P3b2 — matières, ambiances, qualité adaptative (comparaison à P3a2 et P3b1)

- **Méthode** : même harnais, même grille de 6 implantations × 4 profils, même conteneur, `PERF_PASS=p3b2`, sorties dans
  `evidence/perf/p3b2/<libellé>/`. « réf » = `evidence/perf/p3a/apres` (référence figée, D-R11-49). P3b1 = `evidence/perf/p3b1/apres`.
  Variables ajoutées au harnais, sans effet quand elles sont absentes (le run `neutre` est la méthode P3b1 inchangée) :
  `PERF_PRESET` (point de départ appliqué par la même commande que l'écran Matières), `PERF_LIGHT` (ambiance), `PERF_TIER`
  (palier imposé, `?tier3d=`), `PERF_WARMUP_MS` (orbite d'échauffement avant la mesure), `PERF_TOGGLE_MIN` (endurance avec
  bascules de points de départ et d'ambiances).
- **Runs** :
  - `neutre` : sans intention de matières (rendu P3b1) ;
  - `textures` : `PERF_PRESET=naturelle`, Jour, palier automatique, **méthode de la référence** (mesure dès les textures prêtes) ;
  - `textures-regime` : idem après 8 s d'orbite d'échauffement (`PERF_WARMUP_MS=8000`), pour mesurer le régime établi ;
  - `soir` : `PERF_PRESET=ilot-contraste PERF_LIGHT=evening`, desktop et modeste ×6 ;
  - diagnostic par palier imposé 0, 1, 2 et automatique, avant et après correctif (`diag-avant-*`, `diag-apres-*`), U et 100 modules ;
  - `endurance-bascules` : 10 min, implantation U, palier imposé 0, bascules de points de départ et d'ambiances avec orbite.
- Chromium headless + SwiftShader : émulation, **non représentatif** d'un appareil réel. Les textures sont envoyées à un GPU
  logiciel : le coût de l'échantillonnage y est porté par le CPU, ce qui amplifie l'effet du ralentissement ×4 / ×6.

### Régression trouvée, diagnostiquée, corrigée (D-R11-59)

La première campagne (`evidence/perf/p3b2/avant-correctif/`) montrait en Jour avec textures une régression significative au sens
de D-R11-49 : cadence médiane −22 % (desktop) à −45 % (mobile ×4), appels de dessin jusqu'à 24 par image, 100 modules à 16-23 im/s,
et une endurance en échec (le palier descendait jusqu'à 2 pendant le relevé). Le diagnostic par palier imposé a isolé trois causes :

1. **Carte d'ombre recalculée à chaque image** (2048², +11 appels par image) alors qu'elle ne dépend que des lumières, des maillages
   et des murs masqués. Correctif : `renderer.shadowMap.autoUpdate = false`, recalcul une fois par état (`renderFrame`, clé
   lumière × maillages × murs masqués). Test `[PRD-G5-12][L7-PERF-02]` : zoom → 0 recalcul, ambiance / point de départ → 1 recalcul ;
   mutation « ombre à chaque image » rouge.
2. **Descente de palier en cascade** : la fenêtre de mesure comptait les images de reconstruction des matières et d'envoi des
   textures. Correctif : `FrameMonitor.settle()` écarte 30 intervalles après un changement de palier et pendant le chargement des
   textures. Test `[L7-PERF-03][PRD-G5-12]` (une seule descente, pas de cascade, la pause ne se raccourcit pas).
3. **Géométrie GPU orpheline** (trouvée par l'endurance) : la pièce source de l'environnement (`RoomEnvironment`) n'était pas
   libérée après le pré-filtrage. Correctif : `room.dispose()`. Test : en vue de dessus (aucun mur masqué), géométries GPU =
   géométries de scène, après 40 bascules ; mutation « libération retirée » rouge.

`PCFSoftShadowMap` (retiré de three 0.187, remplacé par PCF avec un avertissement) est remplacé par `PCFShadowMap` directement.
La grille finale a été mesurée sur le build après les correctifs 1 et 2 ; le correctif 3 (une libération unique au premier
affichage avec matières) ne touche pas le coût par image ; l'endurance finale a été mesurée sur le build complet.

### Médianes par profil

| Profil — Cadence médiane (images rendues /s) | réf P3a2 | P3b1 | neutre | textures avant correctif | textures | textures, régime établi |
|---|---|---|---|---|---|---|
| desktop | 59,5 | 59,8 | 59,5 | 46,5 | 59,8 | 59,8 |
| modeste-x4 | 59,5 | 59,5 | 59,5 | 43,3 | 53,5 | 59,5 |
| modeste-x6 | 59,1 | 59,5 | 59,5 | 38 | 45 | 59,5 |
| mobile-x4 | 58,6 | 59,5 | 59,6 | 32,3 | 37,4 | 59,5 |

| Profil — 1re image médiane (ms) | réf P3a2 | P3b1 | neutre | textures avant correctif | textures | textures, régime établi |
|---|---|---|---|---|---|---|
| desktop | 489 | 476 | 444 | 434 | 439 | 436 |
| modeste-x4 | 893 | 839 | 716 | 692 | 705 | 707 |
| modeste-x6 | 1 232 | 1 160 | 912 | 897 | 911 | 866 |
| mobile-x4 | 946 | 888 | 706 | 694 | 740 | 716 |


### Textures (naturelle, jour, palier automatique) — méthode de la référence

| Profil | Implantation | Palier 1re image → après orbite | Appels / rendu réf → p3b2 | Triangles / rendu | Images rendues /s réf → p3b2 | Image p95 (ms) réf → p3b2 | Tas après orbite (Mo) réf → p3b2 | Textures prêtes | Textures GPU | Temps jusqu’aux textures (ms) | Octets d’images | Perte de contexte : projet intact |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop | LIN | 0 → 0 | 8 → 13 | 571 | 59,5 → 59,8 | 16,7 → 16,7 | 8,8 → 10,1 | 10/10 | 10 | 2 984 | 674 731 | oui |
| desktop | L | 0 → 0 | 8 → 13 | 805 | 59,5 → 59,8 | 16,7 → 16,7 | 9 → 10,1 | 10/10 | 10 | 2 717 | 823 076 | oui |
| desktop | U | 0 → 1 | 8 → 13 | 1 061 | 59,3 → 50 | 16,8 → 16,8 | 9,1 → 10,3 | 10/10 | 10 | 2 756 | 820 291 | oui |
| desktop | ILOT | 0 → 0 | 8 → 13 | 695 | 59,5 → 59,8 | 16,7 → 16,7 | 8,9 → 10,1 | 10/10 | 10 | 2 879 | 594 883 | oui |
| desktop | OBL | 0 → 0 | 8 → 13 | 526 | 59,5 → 59,8 | 16,7 → 16,7 | 8,7 → 9,9 | 10/10 | 10 | 2 821 | 761 328 | oui |
| desktop | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 59,8 → 35,8 | 16,7 → 33,4 | 12 → 13,3 | 10/10 | 10 | 2 973 | 761 328 | oui |
| modeste-x4 | LIN | 0 → 0 | 8 → 13 | 561 | 59,5 → 59 | 16,8 → 16,8 | 8,8 → 9,9 | 10/10 | 10 | 3 748 | 761 328 | oui |
| modeste-x4 | L | 0 → 1 | 8 → 13 | 784 | 59,5 → 47,1 | 16,7 → 33,3 | 8,9 → 9,9 | 10/10 | 10 | 3 853 | 761 328 | oui |
| modeste-x4 | U | 0 → 1 | 8 → 13 | 1 060 | 59,3 → 48,6 | 16,8 → 33,3 | 9 → 10,2 | 10/10 | 10 | 3 378 | 761 328 | oui |
| modeste-x4 | ILOT | 0 → 0 | 8 → 13 | 690 | 59,5 → 58,5 | 16,7 → 16,8 | 8,8 → 10 | 10/10 | 10 | 3 544 | 761 328 | oui |
| modeste-x4 | OBL | 0 → 0 | 8 → 13 | 524 | 59,5 → 59,8 | 16,7 → 16,7 | 8,7 → 9,7 | 10/10 | 10 | 3 486 | 761 328 | oui |
| modeste-x4 | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 59,3 → 29,5 | 16,7 → 50 | 11,9 → 13,2 | 10/10 | 10 | 3 839 | 761 328 | oui |
| modeste-x6 | LIN | 0 → 1 | 8 → 13 | 554 | 59 → 46,6 | 16,7 → 33,3 | 8,6 → 9,9 | 10/10 | 10 | 4 106 | 761 328 | oui |
| modeste-x6 | L | 0 → 1 | 8 → 13 | 784 | 59,5 → 47,6 | 16,7 → 33,3 | 8,9 → 9,9 | 10/10 | 10 | 4 363 | 820 291 | oui |
| modeste-x6 | U | 0 → 1 | 8 → 13 | 1 058 | 58,5 → 41,4 | 16,7 → 33,4 | 8,9 → 10,2 | 10/10 | 10 | 4 262 | 761 328 | oui |
| modeste-x6 | ILOT | 0 → 1 | 8 → 13 | 686 | 59,3 → 43,3 | 16,8 → 33,4 | 8,7 → 9,9 | 10/10 | 10 | 4 083 | 761 328 | oui |
| modeste-x6 | OBL | 0 → 1 | 8 → 13 | 518 | 59,3 → 47,9 | 16,8 → 33,3 | 8,5 → 9,7 | 10/10 | 10 | 4 184 | 914 565 | oui |
| modeste-x6 | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 56,8 → 26,8 | 16,8 → 50,1 | 11,9 → 13,1 | 10/10 | 10 | 4 535 | 761 328 | oui |
| mobile-x4 | LIN | 0 → 1 | 8 → 13 | 555 | 58,5 → 37,6 | 16,8 → 33,4 | 8,7 → 9,8 | 10/10 | 10 | 3 876 | 725 004 | oui |
| mobile-x4 | L | 0 → 1 | 8 → 13 | 784 | 58,3 → 37,5 | 16,8 → 33,4 | 8,7 → 10,2 | 10/10 | 10 | 3 854 | 761 328 | oui |
| mobile-x4 | U | 0 → 1 | 8 → 13 | 1 058 | 58,8 → 30,9 | 16,7 → 50,1 | 9 → 10,1 | 10/10 | 10 | 3 674 | 444 609 | oui |
| mobile-x4 | ILOT | 0 → 1 | 8 → 13 | 687 | 59 → 37,3 | 16,7 → 33,4 | 8,8 → 9,9 | 10/10 | 10 | 3 585 | 725 004 | oui |
| mobile-x4 | OBL | 0 → 1 | 8 → 13 | 518 | 59,3 → 38 | 16,8 → 33,4 | 8,6 → 9,6 | 10/10 | 10 | 3 940 | 761 328 | oui |
| mobile-x4 | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 57,8 → 18,3 | 16,8 → 66,8 | 12 → 13,1 | 10/10 | 10 | 3 740 | 761 328 | oui |

### Textures, régime établi (orbite d’échauffement de 8 s avant la mesure)

| Profil | Implantation | Palier 1re image → après orbite | Appels / rendu réf → p3b2 | Triangles / rendu | Images rendues /s réf → p3b2 | Image p95 (ms) réf → p3b2 | Tas après orbite (Mo) réf → p3b2 | Textures prêtes | Textures GPU | Temps jusqu’aux textures (ms) | Octets d’images | Perte de contexte : projet intact |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop | LIN | 0 → 0 | 8 → 13 | 568 | 59,5 → 59,8 | 16,7 → 16,7 | 8,8 → 10,2 | 10/10 | 10 | 2 828 | 594 883 | oui |
| desktop | L | 0 → 0 | 8 → 14 | 805 | 59,5 → 59,8 | 16,7 → 16,8 | 9 → 10,3 | 10/10 | 10 | 2 880 | 559 665 | oui |
| desktop | U | 0 → 1 | 8 → 13 | 1 063 | 59,3 → 59,8 | 16,8 → 16,7 | 9,1 → 10,5 | 10/10 | 10 | 2 875 | 598 360 | oui |
| desktop | ILOT | 0 → 0 | 8 → 13 | 701 | 59,5 → 59,8 | 16,7 → 16,8 | 8,9 → 10,3 | 10/10 | 10 | 2 858 | 724 826 | oui |
| desktop | OBL | 0 → 0 | 8 → 13 | 524 | 59,5 → 59,8 | 16,7 → 16,8 | 8,7 → 10 | 10/10 | 10 | 2 567 | 1 000 992 | oui |
| desktop | STRESS100 | 0 → 2 | 7 → 11 | 8 219 | 59,8 → 59,5 | 16,7 → 16,8 | 12 → 13,5 | 10/10 | 10 | 2 742 | 689 579 | oui |
| modeste-x4 | LIN | 0 → 0 | 8 → 13 | 562 | 59,5 → 59,5 | 16,8 → 16,8 | 8,8 → 10,1 | 10/10 | 10 | 3 511 | 761 328 | oui |
| modeste-x4 | L | 0 → 0 | 8 → 14 | 806 | 59,5 → 59,5 | 16,7 → 16,7 | 8,9 → 10,2 | 10/10 | 10 | 3 594 | 761 328 | oui |
| modeste-x4 | U | 0 → 1 | 8 → 13 | 1 061 | 59,3 → 59,5 | 16,8 → 16,8 | 9 → 10,4 | 10/10 | 10 | 3 744 | 769 504 | oui |
| modeste-x4 | ILOT | 0 → 1 | 8 → 13 | 689 | 59,5 → 59,5 | 16,7 → 16,7 | 8,8 → 10,2 | 10/10 | 10 | 3 642 | 761 328 | oui |
| modeste-x4 | OBL | 0 → 0 | 8 → 13 | 523 | 59,5 → 59,8 | 16,7 → 16,7 | 8,7 → 9,9 | 10/10 | 10 | 3 418 | 725 004 | oui |
| modeste-x4 | STRESS100 | 0 → 2 | 7 → 11 | 8 224 | 59,3 → 59,5 | 16,7 → 16,7 | 11,9 → 13,4 | 10/10 | 10 | 3 790 | 796 498 | oui |
| modeste-x6 | LIN | 0 → 0 | 8 → 14 | 598 | 59 → 59,5 | 16,7 → 16,7 | 8,6 → 10,1 | 10/10 | 10 | 4 135 | 761 328 | oui |
| modeste-x6 | L | 0 → 1 | 8 → 15 | 804 | 59,5 → 59,5 | 16,7 → 16,8 | 8,9 → 10,1 | 10/10 | 10 | 4 389 | 761 328 | oui |
| modeste-x6 | U | 0 → 1 | 8 → 14 | 1 100 | 58,5 → 59,5 | 16,7 → 16,7 | 8,9 → 10,4 | 10/10 | 10 | 4 114 | 761 328 | oui |
| modeste-x6 | ILOT | 0 → 1 | 8 → 13 | 689 | 59,3 → 59,5 | 16,8 → 16,7 | 8,7 → 10,1 | 10/10 | 10 | 4 380 | 761 328 | oui |
| modeste-x6 | OBL | 0 → 1 | 8 → 14 | 526 | 59,3 → 59,5 | 16,8 → 16,7 | 8,5 → 9,8 | 10/10 | 10 | 4 218 | 528 166 | oui |
| modeste-x6 | STRESS100 | 0 → 2 | 7 → 11 | 8 225 | 56,8 → 59,5 | 16,8 → 16,8 | 11,9 → 13,3 | 10/10 | 10 | 4 920 | 761 328 | oui |
| mobile-x4 | LIN | 0 → 1 | 8 → 13 | 557 | 58,5 → 59,5 | 16,8 → 16,8 | 8,7 → 10 | 10/10 | 10 | 3 842 | 761 328 | oui |
| mobile-x4 | L | 0 → 1 | 8 → 14 | 794 | 58,3 → 59,8 | 16,8 → 16,7 | 8,7 → 10,1 | 10/10 | 10 | 3 894 | 761 328 | oui |
| mobile-x4 | U | 0 → 1 | 8 → 13 | 1 061 | 58,8 → 59,8 | 16,7 → 16,8 | 9 → 10,3 | 10/10 | 10 | 3 842 | 725 004 | oui |
| mobile-x4 | ILOT | 0 → 1 | 8 → 13 | 689 | 59 → 59,5 | 16,7 → 16,7 | 8,8 → 10,1 | 10/10 | 10 | 3 576 | 725 004 | oui |
| mobile-x4 | OBL | 0 → 1 | 8 → 13 | 519 | 59,3 → 59,5 | 16,8 → 16,7 | 8,6 → 9,9 | 10/10 | 10 | 3 604 | 725 004 | oui |
| mobile-x4 | STRESS100 | 0 → 1 | 7 → 11 | 8 226 | 57,8 → 59,5 | 16,8 → 16,7 | 12 → 13,5 | 10/10 | 10 | 3 788 | 761 328 | oui |

### Soir (îlot contrasté, soir, palier automatique)

| Profil | Implantation | Palier 1re image → après orbite | Appels / rendu réf → p3b2 | Triangles / rendu | Images rendues /s réf → p3b2 | Image p95 (ms) réf → p3b2 | Tas après orbite (Mo) réf → p3b2 | Textures prêtes | Textures GPU | Temps jusqu’aux textures (ms) | Octets d’images | Perte de contexte : projet intact |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop | LIN | 0 → 0 | 8 → 13 | 562 | 59,5 → 59,8 | 16,7 → 16,7 | 8,8 → 9,9 | 5/5 | 5 | 2 228 | 200 717 | oui |
| desktop | L | 0 → 0 | 8 → 13 | 785 | 59,5 → 59,8 | 16,7 → 16,8 | 9 → 9,9 | 5/5 | 5 | 2 186 | 138 244 | oui |
| desktop | U | 0 → 0 | 8 → 13 | 1 066 | 59,3 → 59,8 | 16,8 → 16,8 | 9,1 → 10,1 | 5/5 | 5 | 2 163 | 124 176 | oui |
| desktop | ILOT | 0 → 0 | 8 → 16 | 694 | 59,5 → 59,8 | 16,7 → 16,7 | 8,9 → 10,1 | 8/8 | 8 | 2 413 | 413 313 | oui |
| desktop | OBL | 0 → 0 | 8 → 13 | 517 | 59,5 → 59,8 | 16,7 → 16,7 | 8,7 → 9,7 | 5/5 | 5 | 2 264 | 101 920 | oui |
| desktop | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 59,8 → 52,6 | 16,7 → 16,8 | 12 → 13,3 | 5/5 | 5 | 2 055 | 138 244 | oui |
| modeste-x6 | LIN | 0 → 0 | 8 → 13 | 561 | 59 → 59,5 | 16,7 → 16,7 | 8,6 → 9,7 | 5/5 | 5 | 3 071 | 138 244 | oui |
| modeste-x6 | L | 0 → 0 | 8 → 13 | 784 | 59,5 → 59,5 | 16,7 → 16,7 | 8,9 → 9,8 | 5/5 | 5 | 3 154 | 138 244 | oui |
| modeste-x6 | U | 0 → 0 | 8 → 13 | 1 064 | 58,5 → 59,5 | 16,7 → 16,7 | 8,9 → 10,1 | 5/5 | 5 | 3 062 | 138 244 | oui |
| modeste-x6 | ILOT | 0 → 0 | 8 → 16 | 693 | 59,3 → 59,5 | 16,8 → 16,7 | 8,7 → 9,9 | 8/8 | 8 | 3 687 | 413 313 | oui |
| modeste-x6 | OBL | 0 → 0 | 8 → 13 | 518 | 59,3 → 59,8 | 16,8 → 16,8 | 8,5 → 9,5 | 5/5 | 5 | 2 986 | 138 244 | oui |
| modeste-x6 | STRESS100 | 0 → 1 | 7 → 10 | 8 210 | 56,8 → 37,9 | 16,8 → 33,4 | 11,9 → 13,1 | 5/5 | 5 | 3 501 | 138 244 | oui |

### Diagnostic par palier, implantation U et 100 modules (naturelle, jour)

| Palier | Profil | Implantation | Appels / rendu avant → après | Images rendues /s avant → après | Image p95 (ms) avant → après | Palier après orbite avant → après |
|---|---|---|---|---|---|---|
| automatique | desktop | U | 17 → 13 | 44,5 → 59,8 | 33,4 → 16,7 | 2 → 0 |
| automatique | modeste-x6 | U | 18 → 13 | 35,1 → 45,7 | 33,4 → 33,3 | 2 → 1 |
| automatique | modeste-x6 | STRESS100 | 16 → 10 | 21,7 → 29,6 | 100 → 50,1 | 1 → 1 |
| automatique | mobile-x4 | U | 19 → 13 | 26,4 → 31,1 | 50,1 → 50,1 | 1 → 1 |
| 0 | desktop | U | 24 → 13 | 45,6 → 58,5 | 33,4 → 16,7 | 0 → 0 |
| 0 | modeste-x6 | U | 24 → 13 | 37,7 → 46,8 | 33,4 → 33,4 | 0 → 0 |
| 0 | modeste-x6 | STRESS100 | 19 → 10 | 22,5 → 30,2 | 50,1 → 33,4 | 0 → 0 |
| 0 | mobile-x4 | U | 24 → 13 | 22,7 → 27,4 | 50,1 → 50 | 0 → 0 |
| 1 | desktop | U | 13 → 13 | 59,8 → 59,5 | 16,7 → 16,7 | 1 → 1 |
| 1 | modeste-x6 | U | 13 → 13 | 59,5 → 59,5 | 16,7 → 16,8 | 1 → 1 |
| 1 | modeste-x6 | STRESS100 | 10 → 10 | 39,1 → 38,5 | 33,4 → 33,4 | 1 → 1 |
| 1 | mobile-x4 | U | 13 → 13 | 59,5 → 59,8 | 16,7 → 16,8 | 1 → 1 |
| 2 | desktop | U | non mesuré → 13 | non mesuré → 59,5 | non mesuré → 16,8 | non mesuré → 2 |
| 2 | modeste-x6 | U | non mesuré → 13 | non mesuré → 59,5 | non mesuré → 16,7 | non mesuré → 2 |
| 2 | modeste-x6 | STRESS100 | non mesuré → 10 | non mesuré → 59,5 | non mesuré → 16,8 | non mesuré → 2 |
| 2 | mobile-x4 | U | non mesuré → 13 | non mesuré → 59,5 | non mesuré → 16,8 | non mesuré → 2 |

### Endurance avec bascules : 10 min, 232 bascules, 20 relevés

| Minute | Bascules | Palier | Tas (Mo) | Textures GPU | Géométries GPU / de scène | Murs masqués | Cache : textures | Cache : matériaux | Erreurs |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 0 | 0 | 9,4 | 14 | 13 / 15 | w1+w2 | 10 | 10 | 0 |
| 0,6 | 13 | 0 | 10,9 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 1,1 | 26 | 0 | 11,5 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 1,6 | 38 | 0 | 11,8 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 2,2 | 50 | 0 | 12,1 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 2,7 | 62 | 0 | 12,2 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 3,2 | 74 | 0 | 12,3 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 3,8 | 86 | 0 | 12,3 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 4,3 | 98 | 0 | 11,8 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 4,9 | 111 | 0 | 11,9 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 5,4 | 123 | 0 | 12,1 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 6 | 135 | 0 | 12,2 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 6,5 | 147 | 0 | 12,2 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 7,1 | 160 | 0 | 12,2 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 7,6 | 172 | 0 | 12,3 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 8,1 | 184 | 0 | 12,3 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 8,7 | 196 | 0 | 12,4 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 9,2 | 208 | 0 | 12,4 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 9,8 | 220 | 0 | 12,4 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |
| 10,3 | 232 | 0 | 12,5 | 14 | 15 / 15 | aucun | 10 | 10 | 0 |

Vue de dessus en fin d’endurance : géométries GPU 15 / de scène 15, murs masqués : aucun.

### Lecture P3b2

- **Mode neutre** (sans intention de matières) : **0 régression** contre P3a2 et contre P3b1 ; appels de dessin 13 (10 à 100 modules)
  comme P3b1 ; rendu identique à main (captures comparées, 3D au pixel près).
- **Textures, régime établi** (8 s d'orbite d'échauffement) : **0 régression** contre P3a2 et P3b1. Palier après échauffement : 0 sur
  LIN, L, ILOT, OBL en desktop et modeste ×4 ; 1 sur U (tous profils), sur la plupart des cellules ×6 et sur mobile ×4 ; 2 à 100
  modules en desktop, ×4 et ×6 (1 en mobile ×4). La qualité baisse donc là où le rendu logiciel ne suit pas, la cadence est tenue.
- **Soir** (îlot contrasté) : **0 régression** ; sans ombre.
- **Textures, méthode de la référence** (mesure dès les textures prêtes, palier 0 au départ) : **5 écarts au sens de D-R11-49** —
  cadence médiane modeste ×4 −10,0 %, ×6 −24,0 %, mobile ×4 −36,2 % ; 100 modules : ×6 26,8 im/s et mobile ×4 18,3 im/s (< 30).
  L'orbite mesurée contient la descente de palier 0 → 1 (fenêtre de 60 images + pause de 30). Desktop : aucun écart.
  **Écart résiduel accepté par Julien le 12/12 (D-R11-59)**, sans changement de code : mode texturé facultatif, palier adaptatif
  en quelques secondes, GPU réels non mesurés. Le palier de départ abaissé pour les moteurs de rendu logiciels n'est pas retenu
  (il changerait aussi la densité de pixels du mode neutre et demanderait une nouvelle mesure).
- **Appels de dessin** : 13 / 10 avec textures (24 avant correctif) ; sous le double de la référence.
- **Textures** : 10 fichiers sur 10 prêts, une texture GPU par fichier (cache partagé), 2,7 à 4,5 s jusqu'aux textures, 1re image en
  couleurs unies d'abord (chargement progressif).
- **1re image** : médianes plus basses que la référence dans tous les runs P3b2 (−9 à −30 %, y compris en mode neutre). Non
  attribué, non revendiqué comme un gain (variance du conteneur non mesurée).
- **Tas après orbite** : +1,2 Mo avec textures (10,3 contre 9,1 Mo sur U), sous les seuils.
- **Endurance avec bascules** (10 min, 232 bascules, palier 0 imposé) : textures GPU 14, cache 10 textures / 10 matériaux et palier
  **constants** ; géométries GPU 13 → 15 à la première orbite qui découvre les murs masqués, puis **constantes**, toujours ≤ géométries
  de scène, égales en vue de dessus (15 / 15) ; 0 erreur. Tas après ramasse-miettes 9,4 → 12,2 Mo pendant les 2 premières minutes
  (cohérent avec le remplissage de l'historique d'annulation, borné à 100 instantanés ; non prouvé), puis 12,2 à 12,5 Mo ; une dérive
  lente n'est ni démontrée ni exclue sur 10 min.
- **Poids** : JS statique 2 322 119 o (P3b2a, EV-R11-P3B2A-04) → 2 428 100 o (+105 981 o, +4,6 %) ; morceau de la vue 3D chargé à la
  demande 58 847 o ; `RoomEnvironment` chargé à la demande ; images `public/materials` 4 009 617 o, téléchargées seulement avec une
  intention de matières (palier 0 : 1024, palier 1 : 512, palier 2 : aucune). three.js inchangé, aucune dépendance ajoutée.
- **Non acquis** : appareils physiques (PRD-G2-04 BLOCKED) ; gain KTX2 non mesurable sans GPU matériel ; revue humaine des captures
  (PRD-G2-05 NOT_RUN) ; décor (P3c) ; visite (P3d).

## Critères et statuts

- PASS déterministes (dans `verify`) : appels de dessin plafonnés à 100 modules (`[L7-PERF-02]`), paliers de qualité (`[L7-PERF-03]`),
  perte de contexte sans perte de données (`[V9-S10][V11-UX07]`), ombre calculée une fois par état (`[PRD-G5-12][L7-PERF-02]`),
  cache GPU sans fuite ni géométrie orpheline (`[PRD-G5-12]`), pas de descente en cascade (`[L7-PERF-03][PRD-G5-12]`).
- Relevés hors `verify` (ce document) : cadence, 1re image, tas, endurance — **MESURE**, jamais PASS.
- Appareils physiques (PRD-G2-04) : **BLOCKED**. Revue humaine des captures (PRD-G2-05) : **NOT_RUN**.
