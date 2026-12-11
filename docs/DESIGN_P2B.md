# P2b — Identité « Maison vivante » appliquée au Studio

Reprise du 11/12/2026, §4 et §5. Les maquettes du handoff sont des **intentions générées** : elles restent hors Git (dépôt public, D-R11-01), aucune n'est copiée au pixel près (CHARTE.md).
Captures réelles de l'application : `evidence/screenshots/p2/avant/` (main 6d93265, avant toute modification visuelle) et `evidence/screenshots/p2/apres/`, prises par `[L6-CAP-01]` (`apps/web/e2e/p2-captures.spec.ts`). Il y a 3 viewports (1440×900, 1024×768, 390×844) et 8 états : accueil, studio vide, catalogue, sélection, conflit, sauvegarde, erreur, clavier.

## 1. Inventaire de réutilisation (avant code)

| Besoin (charte) | Installé avant | Candidat (version, licence) | Décision | Motif |
|---|---|---|---|---|
| Titres | police système | `@fontsource/instrument-serif` 5.3.1, OFL-1.1 | REUSE | Police auto-hébergée (latin 400 seul), aucun CDN ni requête tierce. |
| Interface et cotes | police système | `@fontsource/source-sans-3` 5.3.2, OFL-1.1 | REUSE | Latin 400/600, chiffres tabulaires. |
| Icônes | flèches Unicode | `lucide-react` 1.89.0, ISC | REUSE | Une seule bibliothèque, imports nommés. |
| Dialogue, popover | onglets et tiroir ARIA maison, testés | `@radix-ui/react-dialog`, MIT | HOLD | Retenu au premier dialogue nécessaire (consentement P4), comme base unique. |
| Plan 2D/3D | SVG maison + three 0.187 | Floorplay `aff3959`, MIT | BENCHMARK | R3F, zustand, SDK IA et serveur MCP introduiraient un second modèle géométrique. Les textures procédurales sont candidates en P3a, après spike mesuré. |
| Transitions | CSS | Motion | REJECT | CSS suffit (charte). |
| Galerie de composants | — | Storybook | REJECT | Exclu par la charte. |

Les registres `docs/OSS_REGISTER.csv` et `docs/REUSE_LEDGER.md` sont contrôlés par `tests/oss-register.test.ts` et `tests/reuse-ledger.test.ts`.

## 2. Jetons

- **Source unique** : `apps/web/lib/tokens.json`.
- **Lecture** :
  - par `tailwind.config.mjs` (couleurs `ko-*`, polices, rayons, durées, variables CSS `--ko-*`) ;
  - par `apps/web/lib/plan-colors.ts` (rôles sémantiques du plan SVG).
- **Contraste AA calculé** (`[L6-UX-06]`, `apps/web/lib/tokens.test.ts`) : 17 couples texte ≥ 4,5:1 et 5 couples non textuels ≥ 3:1.
  - L'argile brute `#B67555` (3,2:1 sur lin) n'est jamais un texte courant : on utilise `clay-text` `#884625`.
- **Durées** : 120 / 180 / 240 ms, ramenées à 0 sous `prefers-reduced-motion` (`[L6-UX-03]`).
- **Thème et géométrie** : aucun jeton n'entre dans le modèle ni la scène. `git diff main -- packages/` est vide pour P2b (moteur, règles, scène et Passport inchangés). L'empreinte `sceneDigest` reste vérifiée identique en 2D, en 3D et dans le dossier (`[L3-E2E-02]`, `[L4-E2E-01]`, `[L6-E2E-06]`).

## 3. Comparaison aux maquettes (écart par écart)

| Maquette | Élément | Application (captures « après ») | Statut |
|---|---|---|---|
| 02 Studio 2D | Bandeau : wordmark, « Studio », nom du projet, « Enregistré », annuler/rétablir, « Continuer » forêt | Mêmes éléments. Le nom du projet n'a pas de menu déroulant (un seul projet local). | conforme · menu : volontaire, aucune liste de projets en P2 |
| 02 | Étapes Pièce / Implantation / Matières / Projet | Pièce / Implantation / Présentation | volontaire : « Matières » sera ajoutée en P3a, quand l'écran existera (pas d'étape morte) |
| 02 | Plan sur fond lin, en pleine largeur | Plan ≥ 70 % de la largeur à 1440 (`[L6-UX-01]`), ≥ 90 % panneau replié | conforme |
| 02 | Murs épais hachurés | Murs au trait | volontaire : l'épaisseur des murs n'est pas saisie ; aucune valeur inventée (Null ≠ 0) |
| 02 | Chaîne de cotes extérieures (4 200, 600/600/800…) | Cotes exactes du meuble sélectionné (4 côtés) | à corriger, passe ultérieure : cotation globale murs et modules, sans toucher au moteur |
| 02 | Symboles évier, plaque, réfrigérateur, îlot décoré | Modules génériques étiquetés | volontaire en P2b ; **mis à jour P3a1** : symboles fonctionnels génériques dérivés des étiquettes (D-R11-34, PRD-G2-03) ; le décor relève du Living Engine (P3c), jamais du plan coté |
| 02 | Carte flottante de propriétés (largeur, profondeur, hauteur, « Remplacer ») | Panneau latéral de 340 px repliable : cotes, variante, position, rotation, dimensions « à valider » | volontaire : un seul panneau contextuel (V11-UX02) ; le remplacement passe par la variante |
| 02 | Bascule 2D / 3D en bas à gauche, zoom en bas à droite | « Vue 3D » (vue partagée) en bas à gauche ; zoom −/%/+/ajuster en bas à droite | conforme |
| 03 Studio 3D | Rendu 3D matières et lumière | Vue 3D existante (three) | P3a |
| 04 Mobile | Navigation basse Explore / Studio / Projet / Connect | Étapes en haut et panneau inférieur unique | volontaire en P2 : Explore et Connect arrivent en P4 ; un seul menu (`[L6-UX-08]`) |
| 04 | Panneau inférieur arrondi, titre serif, une action forêt | Panneau inférieur arrondi, titre serif, une action primaire par contexte | conforme |
| 04 | Fiche d'un professionnel | — | volontaire : le professionnel des maquettes est fictif et n'est jamais repris dans le produit (charte) |
| 01 Accueil | « Tout commence chez vous », un CTA dominant, photos d'ambiance | Accueil L2 restylé (serif, forêt) | P4 (accueil, Explore) ; visuels = rendus de notre moteur, sans photo tierce (D-R11-03) |

## 4. Mesures

- **Bundle** (`apps/web/out/_next/static`) :

  | Ressource | Avant | Après | Écart |
  |---|---|---|---|
  | JS | 2 258 036 o | 2 261 764 o | +3 728 o, soit +0,17 % |
  | CSS | 16 966 o | 22 661 o | +5 695 o |
  | Polices woff2 servies | — | 52 396 o | — |

  Il y a 6 fichiers de police (110 716 o avec les woff de repli). Les navigateurs récents ne chargent que les 3 woff2.
- **Cibles tactiles** : ≥ 44 × 44 px à 390 px pour le bandeau, les étapes, le plan, le panneau, l'ajout et les propriétés (`[L6-UX-02]`).
  - Cette mesure a révélé des champs et boutons de 38 px.
  - Elle a aussi montré qu'un libellé de case à cocher perdait sa hauteur, à cause d'une règle CSS trop spécifique.
  - Les deux sont corrigés (D-R11-29).
