# Matrice de tests — KitchenOS

> Fichier GÉNÉRÉ par `node scripts/build-matrix.mjs` à partir de `evidence/runs/vitest.json` et `evidence/runs/playwright.json`. Ne pas éditer à la main.
> Un test non exécuté = NOT_RUN. BLOCKED = dépendance externe non autorisée. NOT_APPLICABLE = hors MVP par décision du PRD. Aucun pourcentage d’avancement.

Exécution vitest : 84/84 passés, 0 échec(s) — 2026-12-08T16:35:57.268Z.
Exécution Playwright : 16 passés, 0 échec(s), 0 ignoré(s) — 2026-12-08T16:36:04.440Z.

Exigences : 286 — PASS 95 · FAIL 0 · NOT_RUN 179 · BLOCKED 11 · NOT_APPLICABLE 1.

Par lot : G0 0/2 PASS · L1 93/95 PASS · L1/L3 2/2 PASS · L10 0/1 PASS · L2 0/61 PASS · L2+ 0/1 PASS · L3 0/41 PASS · L3+ 0/1 PASS · L4 0/9 PASS · L5 0/33 PASS · L5+ 0/1 PASS · L6 0/22 PASS · L7 0/7 PASS · L8 0/3 PASS · L9 0/7 PASS.

| ID | Source | Lot | Exigence | Statut exigence | Propriétaire | Résultat | Tests | Preuve | Note |
|---|---|---|---|---|---|---|---|---|---|
| T01 | PRD §7 | L1 | rectangle 4000×3000 = 12 m² | DECLARED | CTO | **PASS** | 4 | packages/geometry/test/geometry.test.ts (vitest) + packages/passport/test/passport.test.ts (vitest) + packages/rules/test/rules.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| T02 | PRD §7 | L1 | L calcul surface indépendant | DECLARED | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| T03 | PRD §7 | L1 | polygone auto-intersectant rejeté | DECLARED | CTO | **PASS** | 2 | packages/geometry/test/geometry.test.ts (vitest) + packages/rules/test/rules.test.ts (vitest) |  |
| T04 | PRD §7 | L1 | mur 3200 vs somme 3350 écart 150, aucune correction | DECLARED | CTO | **PASS** | 4 | packages/geometry/test/geometry.test.ts (vitest) + packages/passport/test/passport.test.ts (vitest) + packages/rules/test/rules.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| T05 | PRD §7 | L1 | ouverture hors mur rejetée | DECLARED | CTO | **PASS** | 3 | packages/geometry/test/geometry.test.ts (vitest) + packages/rules/test/rules.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| T06 | PRD §7 | L1 | mm/cm inversés signalés | DECLARED | Julien (seuils H-14) | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| T07 | PRD §7 | L1 | sens d'ouverture inconnu reste inconnu | DECLARED | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| T08 | PRD §7 | L1/L3 | collision modules signalée | DECLARED | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) | Partiel : noyau SAT testé en L1  |
| T09 | PRD §7 | L3 | modèle 2D/3D partage coordonnées | DECLARED | CTO | **NOT_RUN** | 0 |  | Pas de vue 3D en L1 (L3) |
| T10 | PRD §7 | L4 | changement façade ne change pas dimensions sauf règle explicite | DECLARED | CTO | **NOT_RUN** | 0 |  | Matières/façades = L4 |
| T11 | PRD §7 | L3 | référence absente jamais inventée | DECLARED | CTO | **NOT_RUN** | 0 |  | Aucun catalogue en L1 (L3) |
| T12 | PRD §7 | L9 | catalogue périmé signalé | DECLARED | CTO | **NOT_RUN** | 0 |  | Catalogue commercial = L9 |
| T13 | PRD §7 | L5+ | OCR ambigu exige confirmation | DECLARED | CTO | **NOT_RUN** | 0 |  | Aucun OCR en L1 (image de référence affichée seulement) |
| T14 | PRD §7 | L1 | PDF même révision que modèle | DECLARED | CTO | **PASS** | 2 | packages/passport/test/passport.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| T15 | PRD §7 | G0 | export Winner round-trip réel seulement si accès | DECLARED | Julien (accès/contrat) | **BLOCKED** | 0 |  | Aucun compte, extension ni environnement de test autorisé (docs/G0_WINNER_REPORT.md) |
| T16 | PRD §7 | G0 | perte ouverture signalée | DECLARED | Julien (accès/contrat) | **BLOCKED** | 0 |  | Dépend de l'import Winner réel (G0) |
| T17 | PRD §7 | L1 | modification invalide ancien export | DECLARED | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| T18 | PRD §7 | L2+ | panne IA utilisation manuelle | DECLARED | CTO | **NOT_RUN** | 0 |  | Aucune IA intégrée en L1 : usage entièrement manuel, rien à mettre en panne |
| T19 | PRD §7 | L2 | partage sans accord refusé | DECLARED | CTO | **NOT_RUN** | 0 |  | Partage = L2 |
| T20 | PRD §7 | L5 | accès croisé partenaires refusé | DECLARED | CTO | **NOT_RUN** | 0 |  | Partenaires = L5  |
| T21 | PRD §7 | L5 | double clic envoi idempotent | DECLARED | CTO | **NOT_RUN** | 0 |  | Envoi = L5  |
| T22 | PRD §7 | L5 | adresse invalide et échec email visibles | DECLARED | CTO | **NOT_RUN** | 0 |  | Email = L5 (aucun envoi réel autorisé) |
| T23 | PRD §7 | L6 | double facturation abonnement évitée | DECLARED | Julien (budget/contrat) | **NOT_RUN** | 0 |  | Abonnement = L6 |
| T24 | PRD §7 | L5 | rendez-vous reporté sans frais spécifiques | DECLARED | Julien | **NOT_RUN** | 0 |  | RDV = L5 |
| T25 | PRD §7 | L5 | conflit présence reste non confirmé | DECLARED | CTO | **NOT_RUN** | 0 |  | RDV = L5 |
| T26 | PRD §7 | L6 | client déjà magasin non facturé en acquisition | DECLARED | Julien | **NOT_RUN** | 0 |  | Acquisition = L6/L8 |
| T27 | PRD §7 | L1 | budget inconnu conservé | DECLARED | CTO | **PASS** | 2 | packages/domain/test/domain.test.ts (vitest) + packages/passport/test/passport.test.ts (vitest) |  |
| T28 | PRD §7 | L1 | test mobile | DECLARED | CTO | **PASS** | 1 | apps/web/e2e/mobile.spec.ts (playwright:desktop-chromium) | Émulation Pixel 7 sous Chromium, pas un appareil physique |
| T29 | PRD §7 | L1 | navigation clavier | DECLARED | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) | Pas d'audit RGAA/WCAG complet |
| T30 | PRD §7 | L2 | suppression/révocation lien | DECLARED | CTO | **NOT_RUN** | 0 |  | Liens de partage = L2 |
| T31 | PRD §7 | L1 | aucun secret dans logs | DECLARED | CTO | **PASS** | 3 | tests/secrets.test.ts (vitest) |  |
| A01 | Atelier 01 | L2 | liste de Noël avant budget | DECLARED | Julien | **NOT_RUN** | 0 |  | Découverte = L2 |
| A02 | Atelier 01 | L1 | budget inconnu ne bloque pas exploration | DECLARED | Julien | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| A03 | Atelier 01 | L3+ | choix des appareils modifie estimation uniquement si prix sourcé | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucun prix en L1 (D01) |
| A04 | Atelier 01 | L4 | choix de façade conserve géométrie sauf règle vérifiée | DECLARED | Julien | **NOT_RUN** | 0 |  | L4 |
| A05 | Atelier 01 | L1 | ouverture avec allège inconnue = UNKNOWN | DECLARED | Julien | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| A06 | Atelier 01 | L3 | obstacle fixe non supprimé par assistant sans accord | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucun assistant en L1 |
| A07 | Atelier 01 | L1 | marche non supportée signalée et non exportée silencieusement | DECLARED | Julien | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| A08 | Atelier 01 | L3 | édition 2D mise à jour 3D | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| A09 | Atelier 01 | L4 | variantes annulables | DECLARED | Julien | **NOT_RUN** | 0 |  | Variantes = L4 (annuler/refaire des saisies testé : L1-UI-01) |
| A10 | Atelier 01 | L2 | dossier professionnel préserve souhaits/arbitrages/inconnues | DECLARED | Julien | **NOT_RUN** | 0 |  | Partiel : inconnues préservées (L1-PASS-01)  |
| A11 | Atelier 01 | L2 | aucun profilage psychologique caché | DECLARED | Julien | **NOT_RUN** | 0 |  | Découverte = L2  |
| A12 | Atelier 01 | L1 | simulation ne se présente pas comme commande | DECLARED | Julien | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| A13 | Atelier 01 | L3 | possibilité parcours assisté et libre | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| A14 | Atelier 01 | L1 | devis final reste professionnel | DECLARED | Julien | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| M02-01 | Atelier 02 | L2 | Client parle d'îlot avant budget | DECLARED | Julien | **NOT_RUN** | 0 |  | Souhaits = L2 |
| M02-02 | Atelier 02 | L2 | Préférence modifiée → révision historisée | DECLARED | Julien | **NOT_RUN** | 0 |  | Préférences = L2  |
| M02-03 | Atelier 02 | L1/L3 | Client refuse suggestion → aucune réinsertion automatique | DECLARED | Julien | **PASS** | 1 | apps/web/lib/editor-state.test.ts (vitest) | Proxy L1 : élément retiré jamais réinséré  |
| M02-04 | Atelier 02 | L1 | Évier existant sans réseaux → arrivée et évacuation inconnues | DECLARED | Julien | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| M02-05 | Atelier 02 | L3 | Évier souhaité déplacé | DECLARED | Julien | **NOT_RUN** | 0 |  | Implantation = L3 |
| M02-06 | Atelier 02 | L1 | Aucune prise renseignée → esquisse possible, validation non acquise | DECLARED | Julien | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| M02-07 | Atelier 02 | L3 | Fenêtre présente, évier ailleurs → aucun ancrage imposé | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M02-08 | Atelier 02 | L3 | Îlot chevauche mur connu → collision signalée | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 (noyau SAT prêt : T08) |
| M02-09 | Atelier 02 | L3 | Passage insuffisant selon règle sourcée | DECLARED | Julien | **NOT_RUN** | 0 |  | Règles de passage différées  |
| M02-10 | Atelier 02 | L3 | Plan modifié en 2D → 3D et dossier même révision | DECLARED | Julien | **NOT_RUN** | 0 |  | 3D = L3  |
| M02-11 | Atelier 02 | L2 | Arrière-cuisine non renseignée → inconnu | DECLARED | Julien | **NOT_RUN** | 0 |  | L2 |
| M02-12 | Atelier 02 | L2 | Dossier : mesures déclarées / inconnues / souhaits / préliminaire | DECLARED | Julien | **NOT_RUN** | 0 |  | Partiel : déclaré vs inconnu dans le PDF (L1-PASS-01/03)  |
| M02-13 | Atelier 02 | L1 | Pas de métré professionnel → aucun statut prêt pour exécution | DECLARED | Julien | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| M02-14 | Atelier 02 | L3 | IA propose meuble inexistant → aucun SKU/tarif inventé | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucune IA ni catalogue en L1 |
| M03-01 | Atelier 03 | L3 | Passage 890 mm → alerte confort cible 900, pas PMR | DECLARED | Julien | **NOT_RUN** | 0 |  | Règles de passage = L3 |
| M03-02 | Atelier 03 | L3 | Passage 900 mm → cible confort, pas de certificat PMR | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-03 | Atelier 03 | L3 | Débord de plan inconnu → passage non certifié | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-04 | Atelier 03 | L3 | Porte ouverte heurte objet connu | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 (débattement de porte non modélisé en L1) |
| M03-05 | Atelier 03 | L3 | Débattement appareil inconnu → pas de faux PASS | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-06 | Atelier 03 | L3 | Client refuse modification de confort | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-07 | Atelier 03 | L3 | Collision certaine → à corriger, alternatives non imposées | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-08 | Atelier 03 | L3 | Budget sans tarif catalogue → aucun prix inventé | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucun prix en L1 (L1-ARCH-04) |
| M03-09 | Atelier 03 | L3 | Pose non chiffrée → total incomplet, pas de zéro | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucun chiffrage en L1 |
| M03-10 | Atelier 03 | L4 | Priorité électroménager dans les variantes | DECLARED | Julien | **NOT_RUN** | 0 |  | L4 |
| M03-11 | Atelier 03 | L4 | Variante retire indispensable → confirmation | DECLARED | Julien | **NOT_RUN** | 0 |  | L4 |
| M03-12 | Atelier 03 | L3 | Budget dépassé sur postes vérifiés | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M03-13 | Atelier 03 | L2 | Lien Pinterest conservé sans appropriation | DECLARED | Julien | **NOT_RUN** | 0 |  | L2 |
| M03-14 | Atelier 03 | L1 | Photo avec données privées → transmission seulement sur choix explicite | DECLARED | Julien | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) | L1 : photo jamais enregistrée ni transmise |
| M03-15 | Atelier 03 | L1 | Export Winner indisponible → PDF utilisable, statut honnête | DECLARED | Julien | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| M03-16 | Atelier 03 | L5 | Révision modifiée après envoi → ancienne identifiable, nouvel envoi explicite | DECLARED | Julien | **NOT_RUN** | 0 |  | Partiel : export périmé identifié (T17)  |
| M04-01 | Atelier 04 | L5 | Plan complet, financement incertain | DECLARED | Julien | **NOT_RUN** | 0 |  | Parcours partenaire = L5 |
| M04-02 | Atelier 04 | L5 | Pas de plan, échéance proche | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M04-03 | Atelier 04 | L2 | Client refuse partage → aucun envoi | DECLARED | Julien | **NOT_RUN** | 0 |  | L2 (aucun envoi possible en L1) |
| M04-04 | Atelier 04 | L6 | Prospect magasin QR → canal magasin | DECLARED | Julien | **NOT_RUN** | 0 |  | L6 |
| M04-05 | Atelier 04 | L5 | Doublon même magasin | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M04-06 | Atelier 04 | L5 | Rendez-vous annulé | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M04-07 | Atelier 04 | L6 | Statut vente absent → inconnu | DECLARED | Julien | **NOT_RUN** | 0 |  | L6 |
| M04-08 | Atelier 04 | L7 | Préparation vendeur incluse dans temps net | DECLARED | Julien | **NOT_RUN** | 0 |  | Mesure pilote L7 |
| M04-09 | Atelier 04 | L5 | Magasin sans créneau → pas de réservation fictive | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M04-10 | Atelier 04 | L6 | Abonnement actif → pas de frais par lead | DECLARED | Julien | **NOT_RUN** | 0 |  | L6 |
| M04-11 | Atelier 04 | L8 | CAC > contribution → pause acquisition | DECLARED | Julien | **NOT_RUN** | 0 |  | L8 |
| M04-12 | Atelier 04 | L3 | Passage ambigu → aucune validation inventée | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M04-13 | Atelier 04 | L5 | Client change de magasin → nouveau consentement | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M04-14 | Atelier 04 | L1 | Export Winner non vérifié → PDF disponible, aucun mensonge d'intégration | DECLARED | Julien | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| M05-01 | Atelier 05 | L1 | Client déclare 15k → budget enregistré, aucun devis ni prix par module | DECLARED | Julien | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| M05-02 | Atelier 05 | L5 | Deux revendeurs mêmes modules → aucune comparaison prix | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-03 | Atelier 05 | L5 | Prospect organique choisit A → A seul reçoit | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-04 | Atelier 05 | L5 | Prospect veut B après A → consentement distinct | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-05 | Atelier 05 | L6 | Lien propre magasin A | DECLARED | Julien | **NOT_RUN** | 0 |  | L6 |
| M05-06 | Atelier 05 | L5 | Territoire sans partenaire → dossier conservé | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-07 | Atelier 05 | L5 | Partenaire saturé → pas de réservation fictive | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-08 | Atelier 05 | L3 | Module générique → aucune référence fabricant inventée | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M05-09 | Atelier 05 | L3 | Variante hors corpus → avertissement, mapping humain | DECLARED | Julien | **NOT_RUN** | 0 |  | L3 |
| M05-10 | Atelier 05 | L9 | Catalogue non autorisé → import interdit | DECLARED | Julien | **NOT_RUN** | 0 |  | L9 |
| M05-11 | Atelier 05 | L3 | Prix/remise demandés à IA → renvoi au magasin | DECLARED | Julien | **NOT_RUN** | 0 |  | Aucune IA en L1 |
| M05-12 | Atelier 05 | L5 | Partenaire demande visibilité concurrent → interdit | DECLARED | Julien | **NOT_RUN** | 0 |  | L5 |
| M05-13 | Atelier 05 | L6 | Abonnement expiré → pas d'envoi auto, dossier accessible | DECLARED | Julien | **NOT_RUN** | 0 |  | L6 |
| M05-14 | Atelier 05 | L1 | Export Winner non qualifié → fallback PDF, statut honnête | DECLARED | Julien | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| PRD-NS-01 | V3 §1 | L6 | North Star calculée : RDV honorés dont le dossier est utilisable, ventilés acquisition KitchenOS / trafic partenaire | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-NS-02 | V3 §1 | L6 | Garde-fous suivis (temps net vendeur, satisfaction, conversion J30/60/90, erreurs critiques, contribution, consentements) — clic, rendus et complétude jamais comptés comme ventes | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-NO-01 | V3 §1 + V2 D01 | L2 | Aucun devis/prix cuisine, transaction, commande, fabrication, métré certifié, comparateur, multi-revente ni commission dans le code | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-NO-02 | V3 §1 + V2 §8 | L2 | Aucune reproduction propriétaire (Winner/HomeByMe), aucun scraping de catalogue privé, aucune extraction Beckermann | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-P-01 | V3 §2 | L2 | Particulier : explorer sans compte, relever, modifier, importer inspirations autorisées, exporter, choisir partenaire, consentir | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-P-02 | V3 §2 | L2 | Client débutant : peut ignorer l'implantation et demander un RDV | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-P-03 | V3 §2 | L7 | Concepteur : lit la synthèse en quelques minutes (objectif à mesurer) | HYPOTHESIS | Julien | **NOT_RUN** | 0 |  | Mesure humaine avec des concepteurs réels (pilote L7) |
| PRD-P-04 | V3 §2 | L5 | Concepteur : récupère plan et variantes, confirme les inconnues, continue dans son outil | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-P-05 | V3 §2 | L6 | Patron : paramètre profil et capacité, reçoit les demandes, suit les résultats, maîtrise l'abonnement | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-P-06 | V3 §2 | L6 | Admin : habilite partenaires, gère incidents et catalogue, ne consulte aucun dossier sans motif autorisé | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S01 | V3 §3 | L2 | Accueil : démarrer, reprendre, inspiration, lien partenaire — pas de mur d'inscription | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S02 | V3 §3 | L2 | Découverte : motif, foyer, usages, neuf/rénovation, horizon, liste de Noël, budget facultatif, appareils, rangement — réponses éditables, inconnues distinctes | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S03 | V3 §3 | L2 | Sources : photos, PDF, croquis, liens d'inspiration, permissions — pas d'OCR silencieux, erreurs d'upload explicites | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S04 | V3 §3 | L1 | Room : contour, saisie mm, portes/fenêtres, allèges, plafond, obstacles — fermeture contrôlée, annuler/refaire, cotes imprimables | DECLARED | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| PRD-S05 | V3 §3 | L3 | Studio : vue 2D/3D persistante, palette modules, glisser + alternative clavier, rotation, dimensions, variantes — une seule source géométrique, aucune collision cachée | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S06 | V3 §3 | L4 | Matières : façades, plans, poignées, couleurs, préférences — échantillons génériques identifiés, couleur écran indicative | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S07 | V3 §3 | L1 | Revue : contrôles, inconnues, conseils, actions — aucun PASS global, aucun blocage injustifié de l'exploration | DECLARED | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| PRD-S08 | V3 §3 | L2 | Passport : résumé, plan, vues, inspirations, budget déclaré, choix, à vérifier — figé à une révision, aperçu de partage | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S09 | V3 §3 | L5 | Partenaires : profils compatibles, zone, services, choix, absence de partenaire — pas d'enchère ni de classement payant caché | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S10 | V3 §3 | L5 | RDV : demande, confirmation, report, annulation — aucun créneau confirmé fictivement | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S11 | V3 §3 | L5 | Partenaire : inbox légère, dossier, téléchargement, statuts en un clic — pas de second CRM imposé | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S12 | V3 §3 | L6 | Pilotage : origine, dossiers, RDV honorés, devis, signatures, temps — inconnues visibles, aucune conversion inventée | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-S13 | V3 §3 | L6 | Admin : partenaires, catalogue, règles, incidents — RBAC, audit, séparation des environnements | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-UX-01 | V3 §3 | L2 | États chargement, vide, erreur, hors ligne, reprise, sauvegarde, conflit explicités pour chaque écran | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-UX-02 | V3 §3 + V2 §6 | L2 | Accessibilité : clavier, focus, contrastes, zoom, alternatives texte, contrôle sans glisser | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-UX-03 | V3 §3 | L2 | Mobile : découverte, photos, inspirations et suivi utilisables — saisie du plan possible | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-UX-04 | V3 §3 + V2 §6 | L2 | Interface premium originale, sans copie (HomeByMe ou autre) | DECLARED | Julien (revue) | **NOT_RUN** | 0 |  | Revue visuelle humaine par Julien |
| PRD-ARC-01 | V3 §4 | L1 | Monolithe modulaire TypeScript — noyau géométrique pur, indépendant du framework | DECLARED | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| PRD-ARC-02 | V3 §4 | L2 | PostgreSQL après prototype local — migrations versionnées | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ARC-03 | V3 §4 | L2 | Stockage privé de fichiers — jobs asynchrones simples pour exports et e-mails | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ARC-04 | V3 §4 | L2 | Adaptateurs mail, Winner, stockage, IA, paiement isolés — factice uniquement en bac à sable/test, avec étiquette visible | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ARC-05 | V3 §4 | L2 | Contrats stricts, formatage, CI, scripts reproductibles | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ARC-06 | V3 §4 | L1 | Dépendances épinglées, scan licences et vulnérabilités | DECLARED | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| PRD-ARC-07 | V3 §4 + V2 §5 | L3 | Rendu 3D WebGL comparé à une solution sous licence (ADR : coût, licence, export, fidélité, accessibilité) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-DATA-01 | V3 §5 | L2 | Entités canoniques avec identifiant stable, tenant, created/updated, revision, provenance | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-DATA-02 | V3 §5 | L1 | Dimensions entières mm, angles explicites, repère cartésien documenté et testé | DECLARED | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| PRD-DATA-03 | V3 §5 | L3 | Géométrie et enveloppes 3D partagent le même repère | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-01 | V3 §5 | L2 | POST projects | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-02 | V3 §5 | L2 | GET projects/:id | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-03 | V3 §5 | L2 | PATCH projects/:id/revisions avec expectedRevision (409 si obsolète) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-04 | V3 §5 | L2 | POST validate | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-05 | V3 §5 | L2 | POST passports (revision) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-06 | V3 §5 | L2 | GET passports/:id/export | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-07 | V3 §5 | L2 | POST share-grants | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-08 | V3 §5 | L2 | DELETE share-grants/:id | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-09 | V3 §5 | L5 | GET partners | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-10 | V3 §5 | L5 | POST appointments | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-11 | V3 §5 | L5 | PATCH appointments/:id/status | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-12 | V3 §5 | L6 | POST events | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-13 | V3 §5 | L6 | GET partner metrics | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-14 | V3 §5 | L2 | Chaque commande valide schéma, droits, tenant et clé d'idempotence — 409 / 422 / 403 | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-15 | V3 §5 | L2 | Aucun envoi déclenché par un GET | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-16 | V3 §5 | L2 | E-mail : lien expirant et révocable, pas de fichier privé joint inutilement | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-API-17 | V3 §5 | L4 | Exports PDF / CSV / JSON versionnés avec empreinte | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-TR-01 | V3 §5 | L2 | Projet draft → ready_to_share (dossier, pas faisabilité) → shared | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-TR-02 | V3 §5 | L1 | Révisions immuables | DECLARED | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| PRD-TR-03 | V3 §5 | L2 | Partage révocable | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-TR-04 | V3 §5 | L5 | RDV requested → confirmed → attended / cancelled / no_show → quote / signed / lost / unknown selon observation | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-TR-05 | V3 §5 | L5 | Un état inconnu n'est pas une perte | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-TR-06 | V3 §5 | L5 | Réservation et ventes indépendantes | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-RU-01 | V3 §6 | L1 | Règles versionnées : id, catégorie, source, paramètres, données nécessaires, résultat PASS/FAIL/UNKNOWN/NOT_APPLICABLE, mesure, preuve, alternatives | DECLARED | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| PRD-RU-02 | V3 §6 | L3 | Règles : obstacles, limites de pièce, chevauchements, débattements connus, circulation, zones techniques | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-RU-03 | V3 §6 | L3 | Aucune recommandation technique non sourcée — seuils métier marqués à valider | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-AI-01 | V3 §6 | L3 | IA facultative : sortie structurée validée, confirmation utilisateur, citations exactes des champs | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-AI-02 | V3 §6 | L3 | Un LLM ne crée ni cote, ni SKU, ni prix, ni validation, ni statut de vente, ni partenaire | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-AI-03 | V3 §6 | L3 | Refus des instructions adversariales contenues dans un PDF | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-AI-04 | V3 §6 | L2 | Aucune photo privée envoyée à un modèle externe sans validation de confidentialité et autorisation | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-AI-05 | V3 §6 | L9 | Branchement d'un modèle d'IA réel (extraction, reformulation) | DECLARED | Julien (contrat, données) | **BLOCKED** | 0 |  | Service payant et données : autorisation et revue de confidentialité requises |
| PRD-CAT-01 | V3 §7 + V2 D04 | L3 | 15–25 variantes génériques : l/h/p, emprise, ouverture si connue, type, provenance, statut, identifiant stable — dimensions validées par Julien | DECLARED | Julien (dimensions) | **NOT_RUN** | 0 |  |  |
| PRD-CAT-02 | V3 §7 + V2 §8 | L3 | Corpus de 20 cas — mesure des besoins non couverts — cible 80 % des implantations simples | HYPOTHESIS | Julien | **NOT_RUN** | 0 |  |  |
| PRD-CAT-03 | V3 §7 | L9 | Catalogue commercial derrière drapeau G4 et licence écrite | DECLARED | Julien (licence) | **NOT_RUN** | 0 |  |  |
| PRD-CAT-04 | V3 §7 | L9 | Table de mapping partenaire indépendante et versionnée — sans correspondance, reprise humaine, jamais de SKU inventé | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-CAT-05 | V2 §5 | L3 | Catalogue : version, droits, géométrie, source, date de validité — quarantaine des ambiguïtés | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-GATE-G1 | V3 §8 | L1 | G1 : laboratoire, tests critiques réels | DECLARED | Julien (décision) | **NOT_RUN** | 0 |  | Décision de Julien sur les preuves du rapport L1 |
| PRD-GATE-G2 | V3 §8 | L2 | G2 : interviews et démonstration | DECLARED | Julien | **NOT_RUN** | 0 |  | Entretiens réels à mener par Julien |
| PRD-GATE-G3 | V3 §8 | L7 | G3 : pilote payant limité | DECLARED | Julien | **BLOCKED** | 0 |  | Partenaires, contrats et paiements réels requis |
| PRD-GATE-G4 | V3 §8 | L9 | G4 : expansion | DECLARED | Julien | **BLOCKED** | 0 |  | Après G3 |
| PRD-PERF-01 | V3 §9 | L1 | Interaction dessin p95 < 100 ms sur desktop de référence déclaré | HYPOTHESIS | Julien (matériel) | **NOT_RUN** | 0 |  | Desktop de référence non fourni — mesure conteneur seulement (L1-PERF-01) |
| PRD-PERF-02 | V3 §9 | L2 | Premier écran p75 < 2,5 s sur réseau de test documenté | HYPOTHESIS | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PERF-03 | V3 §9 | L2 | Export : 30 s maximum avant statut de job | HYPOTHESIS | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PERF-04 | V3 §9 | L3 | 100 % de cohérence des attributs critiques sur corpus gelé (modèle ↔ exports) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-01 | V3 §9 | L2 | Sauvegarde et restauration testées | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-02 | V3 §9 | L2 | Migration de schéma testée | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-03 | V3 §9 | L2 | Perte de connexion et reprises | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-04 | V3 §9 | L2 | Double clic et dédoublonnage | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-05 | V3 §9 | L2 | Concurrence (versions) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-06 | V3 §9 | L2 | Quotas de fichiers et contrôle MIME | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-07 | V3 §9 | L2 | Autorisation par objet et accès croisé entre tenants refusé | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-08 | V3 §9 | L3 | Injection via documents neutralisée | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-09 | V3 §9 | L2 | Aucune fuite de données personnelles ou de jetons dans les journaux serveur | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-10 | V3 §9 + V2 §5 | L2 | Suppression et export des données utilisateur — révocation | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-11 | V3 §9 | L2 | Matrice des menaces et registre des incidents maintenus | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-SEC-12 | V3 §9 | L8 | Avant production : revue RGPD/contrats, conservation, DPA, sécurité, sauvegardes testées | DECLARED | Julien | **BLOCKED** | 0 |  | Aucune production autorisée — revue juridique externe requise |
| PRD-SEC-13 | V2 §5 | L2 | Liens expirables et révocables, journal d'accès minimal, consentement de partage traçable | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-COM-01 | V3 §10 + V2 D05 | L6 | Abonnement par point de vente (99/199/299 EUR HT hypothèse), sans commission ni paiement par lead | HYPOTHESIS | Julien | **NOT_RUN** | 0 |  |  |
| PRD-COM-02 | V3 §10 | L7 | Test 2–3 partenaires autour de Tours, 10 dossiers préparés + 10 comparables | DECLARED | Julien | **BLOCKED** | 0 |  | Partenaires réels et dossiers consentis requis |
| PRD-COM-03 | V3 §10 + atelier 04 | L6 | Chronométrage avant / pendant / après RDV, corrections et préparation incluses | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-COM-04 | V3 §10 | L7 | Gate gain net médian ≥ 30 % | HYPOTHESIS | Julien | **BLOCKED** | 0 |  | Mesures de pilote réelles requises |
| PRD-COM-05 | V3 §10 | L6 | Suivi signature J30 / J60 / J90, abandon et rendez-vous | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-COM-06 | V3 §10 | L7 | Deux paiements réels, renouvellement, contribution ≥ 40 % | HYPOTHESIS | Julien | **BLOCKED** | 0 |  | Contrats et paiements réels requis |
| PRD-COM-07 | V3 §10 | L8 | Aucune publicité payante avant autorisation et économie validée | DECLARED | Julien | **NOT_RUN** | 0 |  |  |
| PRD-COM-08 | V3 §10 + V2 D03 | L5 | Exclusivité 90 jours = hypothèse non contractée — libre choix du client — pas de multi-envoi | HYPOTHESIS | Julien | **NOT_RUN** | 0 |  |  |
| PRD-COM-09 | V3 §10 | L7 | Comparaison avec formulaire + rappel, outils existants, service concierge | DECLARED | Julien | **BLOCKED** | 0 |  | Expérimentation réelle requise |
| PRD-ECO-01 | V2 §10 + atelier 04 | L6 | Contribution, ROI et valeur temps calculés sans double comptage, inconnues propagées | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ECO-02 | V2 §10 | L6 | Valeur testée séparément : Passport seul, Room + Passport, 3D en plus (variante tracée) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-A | V2 §3 A | L6 | Acquisition : origine attribuée à la création, lien marque blanche, contacts magasin distincts | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-A2 | V2 §3 A | L2 | Sauvegarde via lien sécurisé (sans compte obligatoire) | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-C | V2 §3 C + §6 L1 | L2 | Croquis PDF ou photo en référence manuelle, sans OCR | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-C2 | V2 §3 C | L9 | OCR : suggestion surlignée dans la source, confirmation utilisateur | DECLARED | Julien | **BLOCKED** | 0 |  | Extension conditionnelle (V2 §6 L5) — moteur OCR non autorisé |
| PRD-PAR-D | V2 §3 D | L3 | Plusieurs implantations proposées, contraintes et raisons affichées | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-E | V2 §3 E | L4 | 1 à 3 combinaisons de matières, échantillons génériques, couleurs indicatives | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-F | V2 §3 F | L2 | Passport : projet, plan, préférences, vues, questions non résolues, historique et version | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-I | V2 §3 I | L5 | Livraison : un e-mail client, un e-mail pro avec lien sécurisé — nouvelle révision = nouvelle version et notification autorisée | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-PAR-J | V2 §3 J | L6 | Après RDV : présence, statut devis / vente / perdu, motif facultatif, contestation, temps | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-D02 | V2 D02 | L5 | Un seul destinataire actif par projet, choisi par le particulier | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-ROOM-EXT | Addendum 01 | L3 | Extensions Room : gaz, ventilation, gaines, murs non droits, sous-pentes, plinthes, seuils, tolérances | UNKNOWN | Julien | **NOT_RUN** | 0 |  | Règles à valider par Julien avant implémentation (aucune règle technique inventée) |
| PRD-PREF-01 | Atelier 02 §2 | L2 | Préférence : id, type, valeur, provenance, état (indispensable / souhaité / optionnel / inconnu), révision | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-OBJ-01 | Atelier 02 §2 | L3 | Objet spatial : position et dimensions mm, source, existant/projeté, confiance, mobilité, vérification | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-BUD-01 | Atelier 03 §2 | L4 | Lignes de budget par poste : inclus / exclu / inconnu, TTC ou HT explicite, source, date, quantité — jamais de somme entre bases fiscales différentes | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-DOS-01 | Atelier 03 §3 | L2 | Dossier revendeur : aperçu une page, plan coté, mesures à confirmer, préférences, contraintes, appareils conservés/remplacés, budget et périmètre, liens d'inspiration, consentement | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-QUAL-01 | Atelier 04 | L5 | Trois axes indépendants : préparation du dossier, maturité déclarée, disponibilité — aucun score psychologique ni de solvabilité | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-QUAL-02 | Atelier 04 | L5 | Statuts brouillon, partage autorisé, transmis, accepté, RDV planifié, honoré, devis, signé, perdu, inconnu — historique horodaté | DECLARED | CTO | **NOT_RUN** | 0 |  |  |
| PRD-L10 | V3 §8 | L10 | Marge / SAV : projet distinct, seulement après preuve de demande | DECLARED | Julien | **NOT_APPLICABLE** | 0 |  | Hors MVP (V3 §1, V2 §3 J) |
| L1-API-01 | CTO (dérivée L1) | L1 | révision obsolète → 409, aucune écriture | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-API-02 | CTO (dérivée L1) | L1 | données invalides → 422 ; accès croisé tenant → 403 ; absent → 404 | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-API-03 | CTO (dérivée L1) | L1 | double soumission (même clé, même charge) idempotente ; même clé autre charge → 422 | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-API-04 | CTO (dérivée L1) | L1 | révisions immuables (gel profond) et empreinte par révision | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-ARCH-01 | CTO (dérivée L1) | L1 | le noyau géométrique n’importe aucun module (zéro dépendance) | HYPOTHESIS | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| L1-ARCH-02 | CTO (dérivée L1) | L1 | aucun paquet métier n’importe React, Next ou un client réseau | HYPOTHESIS | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| L1-ARCH-03 | CTO (dérivée L1) | L1 | l’application web n’appelle aucun service distant (fetch/XHR/WebSocket) | HYPOTHESIS | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| L1-ARCH-04 | CTO (dérivée L1) | L1 | D01 : le modèle de domaine ne porte aucun champ de prix cuisine | HYPOTHESIS | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| L1-ARCH-05 | CTO (dérivée L1) | L1 | aucun export nommé Winner tant que G0 n’est pas qualifié (code applicatif et paquets) | HYPOTHESIS | CTO | **PASS** | 1 | tests/architecture.test.ts (vitest) |  |
| L1-DOM-01 | CTO (dérivée L1) | L1 | JSON canonique indépendant de l’ordre des clés ; SHA-256 vecteur connu | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-DOM-02 | CTO (dérivée L1) | L1 | la moindre modification change l’empreinte de contenu | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-DOM-03 | CTO (dérivée L1) | L1 | contenu valide accepté | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-DOM-04 | CTO (dérivée L1) | L1 | inconnue portant une valeur, cote non entière, angle plat, mur fantôme → refus détaillé | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-DOM-05 | CTO (dérivée L1) | L1 | identifiants dupliqués refusés | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-DOM-06 | CTO (dérivée L1) | L1 | gabarit : longueurs inconnues, angles marqués « preset_assumption » | HYPOTHESIS | CTO | **PASS** | 1 | packages/domain/test/domain.test.ts (vitest) |  |
| L1-FIX-01 | CTO (dérivée L1) | L1 | toutes les fixtures sont structurellement valides et marquées synthétiques | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-GEO-01 | CTO (dérivée L1) | L1 | inconnue jamais remplacée par 0 : tracé incomplet, pas d’aire | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-GEO-02 | CTO (dérivée L1) | L1 | sens horaire refusé (convention CCW documentée) | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-GEO-03 | CTO (dérivée L1) | L1 | mur biais (7-24-25) : angles non droits, fermeture < 1e-6 mm | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-GEO-04 | CTO (dérivée L1) | L1 | angle arrondi à 0,1° sur mur biais : écart > tolérance, signalé | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-NET-01 | CTO (dérivée L1) | L1 | aucune requête hors de l’origine locale pendant un parcours complet | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-PASS-01 | CTO (dérivée L1) | L1 | inconnues collectées avec chemin et motif (F06 : sens et allège) | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PASS-02 | CTO (dérivée L1) | L1 | export JSON versionné, vérifiable ; altération détectée | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PASS-03 | CTO (dérivée L1) | L1 | cotes inconnues imprimées « ? (inconnu) », jamais 0 | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PASS-04 | CTO (dérivée L1) | L1 | rendu déterministe : mêmes entrées → mêmes octets (golden) | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PASS-05 | CTO (dérivée L1) | L1 | toutes les fixtures se rendent sans exception (y compris auto-intersectant, cm, incomplet) | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PASS-06 | CTO (dérivée L1) | L1 | échelle normalisée choisie si possible, sinon signalée « ajustée » | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/passport.test.ts (vitest) |  |
| L1-PERF-01 | CTO (dérivée L1) | L1 | latence saisie → plan redessiné (mesure, conteneur headless) | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-PROP-01 | CTO (dérivée L1) | L1 | relevé ↔ polygone : aller-retour ferme et conserve l’aire | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-PROP-02 | CTO (dérivée L1) | L1 | aire invariante par transformation rigide ; orientation inversée = aire opposée | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-PROP-03 | CTO (dérivée L1) | L1 | rectangle W×H quelconque : aire exacte W·H, fermeture exacte | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-PROP-04 | CTO (dérivée L1) | L1 | polygone convexe jamais signalé auto-intersectant | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-PROP-05 | CTO (dérivée L1) | L1 | SAT symétrique et nulle après éloignement | HYPOTHESIS | CTO | **PASS** | 1 | packages/geometry/test/geometry.test.ts (vitest) |  |
| L1-RS-01 | CTO (dérivée L1) | L1 | ordre de saisie : pièce, murs dans l’ordre du relevé, puis ouvertures triées par mur et position | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-02 | CTO (dérivée L1) | L1 | tri total des ouvertures (F06) : mur 1 par position, puis mur 2, puis mur 3 | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-03 | CTO (dérivée L1) | L1 | inconnu ≠ 0 : cote, sens et allège inconnus rendus « INCONNU », motif en remarque | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-04 | CTO (dérivée L1) | L1 | aucun ajustement silencieux : relevé non fermé (F03) et tracé incomplet (F09) signalés en tête | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-05 | CTO (dérivée L1) | L1 | angle non entier : affichage arrondi déclaré, valeur saisie conservée en remarque | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-06 | CTO (dérivée L1) | L1 | éléments fixes, dénivelé et contrôles en échec reportés sur la ligne concernée (F08, F06) | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-07 | CTO (dérivée L1) | L1 | CSV : BOM UTF-8, séparateur « ; », CRLF, révision et empreinte en tête | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-08 | CTO (dérivée L1) | L1 | déterminisme : mêmes entrées → même CSV, octet pour octet | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-09 | CTO (dérivée L1) | L1 | textes saisis neutralisés (formules tableur) et guillemets échappés | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-10 | CTO (dérivée L1) | L1 | format neutre : aucun nom de logiciel tiers, aucun prix | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-11 | CTO (dérivée L1) | L1 | le Passport PDF contient la fiche de ressaisie avec les cotes saisies et les inconnus | HYPOTHESIS | CTO | **PASS** | 1 | packages/passport/test/reentry.test.ts (vitest) |  |
| L1-RS-12 | CTO (dérivée L1) | L1 | fiche de ressaisie CSV : téléchargée localement, révision et cotes saisies, aucun nom de logiciel tiers | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-RUL-01 | CTO (dérivée L1) | L1 | F06 : chevauchement de 300 mm entre ovl1 et ovl2 détecté | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-RUL-02 | CTO (dérivée L1) | L1 | F08 : radiateur sous fenêtre sans conflit de hauteur → PASS (pas de faux FAIL) | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-RUL-03 | CTO (dérivée L1) | L1 | F09 incomplet : UNKNOWN (jamais PASS) pour fermeture, aire non calculée | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-RUL-04 | CTO (dérivée L1) | L1 | aucun verdict global ; aucune sévérité ne bloque l’exploration | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-RUL-05 | CTO (dérivée L1) | L1 | règles versionnées avec source et statut de source ; évaluation déterministe | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-RUL-06 | CTO (dérivée L1) | L1 | F04 mur biais : fermeture PASS, angles non droits acceptés | HYPOTHESIS | CTO | **PASS** | 1 | packages/rules/test/rules.test.ts (vitest) |  |
| L1-UI-01 | CTO (dérivée L1) | L1 | annuler / refaire restaurent exactement l’état précédent | HYPOTHESIS | CTO | **PASS** | 2 | apps/web/lib/editor-state.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-UI-01b | CTO (dérivée L1) | L1 | frappes successives d’un même champ regroupées (< 1,5 s) en une entrée | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/lib/editor-state.test.ts (vitest) |  |
| L1-UI-02 | CTO (dérivée L1) | L1 | sauvegarde puis restauration à l’identique | HYPOTHESIS | CTO | **PASS** | 2 | apps/web/lib/workspace.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-UI-02b | CTO (dérivée L1) | L1 | champ vidé → inconnu (jamais 0), provenance utilisateur horodatée | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/lib/editor-state.test.ts (vitest) |  |
| L1-UI-03b | CTO (dérivée L1) | L1 | suppression d’un mur : ses ouvertures sont retirées, jamais réaffectées ailleurs | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/lib/editor-state.test.ts (vitest) |  |
| L1-UI-04 | CTO (dérivée L1) | L1 | saisie invalide signalée sur place, aucune valeur transmise | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-UI-05 | CTO (dérivée L1) | L1 | deux onglets : le second enregistrement obsolète → 409, rien d’écrasé | HYPOTHESIS | CTO | **PASS** | 2 | apps/web/lib/workspace.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-UI-06 | CTO (dérivée L1) | L1 | stockage corrompu détecté, jamais écrasé silencieusement | HYPOTHESIS | CTO | **PASS** | 2 | apps/web/lib/workspace.test.ts (vitest) + apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
| L1-UI-07 | CTO (dérivée L1) | L1 | import JSON : export intègre accepté, export altéré refusé | HYPOTHESIS | CTO | **PASS** | 1 | apps/web/e2e/l1.spec.ts (playwright:desktop-chromium) |  |
