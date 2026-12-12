# ADR-003 — Studio L3 : scène unique, rendu 3D WebGL, migration à la lecture

- Statut : **ACCEPTÉ pour le bac à sable L3**. Réversible. Aucune production, aucun déploiement.
- Date : 2026-12-09.
- Décideurs : CTO pour les choix techniques réversibles ; Julien pour tout achat de licence, les dimensions du catalogue (CAT-01) et les seuils métier.
- Exigences : PRD-ARC-07, PRD-DATA-03, T09, A08, M02-10, PRD-S05, PRD-PERF-04.

## Contexte

- Le PRD V3 §4 (ARC-07) demande un rendu 3D WebGL **comparé** à une solution sous licence, sur cinq critères : coût, licence, export, fidélité, accessibilité.
- T09 et M02-10 exigent que la 2D, la 3D et le dossier partagent les **mêmes coordonnées** et la même révision.
- Interdits : aucun service payant, aucun contact avec un éditeur tiers, aucune copie d’interface existante (UX-04).

## Décisions

1. **Une seule source géométrique : la scène** (`packages/layout`, `buildScene`).
   - La scène est dérivée du modèle (relevé + implantation) en O(murs + ouvertures + éléments + modules), de façon déterministe.
   - Le plan 2D (SVG), la vue 3D (WebGL) et le Passport (PDF, JSON, CSV) lisent la scène. Aucun ne recalcule de coordonnées ailleurs.
   - Empreinte `sceneDigest` (SHA-256 de la scène canonique). Elle est exposée par le plan (`data-scene-digest`), par la vue 3D, et dans les mots-clés du PDF (`scene:<empreinte>`).
   - Preuves :
     - `[L3-SCENE-01]` ;
     - `[L3-3D-01]` : boîtes 3D = emprises 2D ;
     - `[L3-COH-01]` : 25 contenus, modèle et exports identiques ;
     - `[L3-E2E-02]` : glisser en 2D, puis même empreinte en 3D et dans le PDF.
   - Les éléments sans position ou dimension connue ne sont pas représentés. Ils sont listés comme « non représentés » ; aucune position n’est supposée.

2. **Rendu 3D : three.js 0.187.0 (licence MIT), chargé à la demande.**
   - Il n’est chargé que par `apps/web/components/Studio3D.tsx`, par import dynamique, quand l’utilisateur ouvre la vue 3D. Le premier écran n’embarque pas le moteur (`[L3-ARCH-02]`).
   - Le passage scène → géométrie 3D est pur et testé sans navigateur (`apps/web/lib/scene3d/geometry.ts` depuis P3a2 ; `three-scene.ts` supprimé, voir amendement).
     - Repère : pièce (x, y, z) → three (x, z, −y), en mètres ; la rotation θ devient `rotation.y = θ`.
   - Si la hauteur sous plafond est inconnue, les murs sont tracés au sol : aucune hauteur n’est inventée (`[L3-3D-02]`).
   - Sans WebGL : une description textuelle équivalente est affichée, avec la même empreinte de scène. Elle reste disponible même quand WebGL fonctionne.

3. **Migration à la lecture (schéma 2 → 3).**
   - Le stockage n’est jamais réécrit : les révisions restent immuables (déclencheur `revisions_immutable`).
   - L’API sert la version 3. Elle indique `migratedFromSchema` et conserve l’empreinte du contenu stocké.
   - Le Passport indique `sourceSchemaVersion`. La date de migration est celle de la création de la révision (déterministe).
   - Preuve : `[L3-MIG-03]`.

4. **Assistant d’implantation : règles déterministes, aucun modèle de langage.**
   - Les propositions sont signées (`prop-<empreinte>`). Elles citent les champs utilisés.
   - Elles sont validées à nouveau au moment de l’application ; une proposition périmée est refusée.
   - Elles ne sont appliquées qu’avec une confirmation explicite. Un refus est mémorisé.
   - Aucun SDK de modèle de langage dans le dépôt (`[L3-ARCH-01]`). Le branchement d’un modèle réel reste BLOCKED (PRD-AI-05, L9).

## Comparaison ARC-07 : WebGL maison (three.js) et solution sous licence

| Critère | three.js (retenu en bac à sable) | Solution 3D sous licence (moteur ou SDK de configurateur commercial) |
|---|---|---|
| **Coût** | 0 € de licence. Coût = temps de développement (vue L3 : 147 lignes pour `Studio3D.tsx` et 70 pour `three-scene.ts` ; après P3a2 : 754 lignes pour `Studio3D.tsx` et 994 lignes de couches pures `apps/web/lib/scene3d/` hors tests ; après P3b1 : 766 et 1 385, dont 383 pour `parts.ts`). | **[DONNÉE_MANQUANTE]** : aucun devis demandé, aucun éditeur contacté (interdit sans autorisation). |
| **Licence** | MIT (vérifiée dans `node_modules/three/package.json` par `[L3-ARCH-02]`) ; version exacte épinglée. | Licence commerciale à négocier ; conditions de redistribution, de volume et de données inconnues. Achat = décision de Julien. |
| **Export** | Aucun export 3D en L3 : le dossier contient le plan et une vue axonométrique calculée depuis la même scène. Un export glTF serait possible (module MIT de three), sans besoin exprimé. | Formats d’export propres à chaque produit : [DONNÉE_MANQUANTE]. Aucun format privé n’est rétroconçu (règle PRD). |
| **Fidélité** | Volumes génériques (boîtes), couleurs indicatives, sans matière ni éclairage réaliste. Suffisant pour vérifier une implantation ; insuffisant pour une présentation commerciale photoréaliste. | Rendu réaliste probable, à vérifier sur pièce : [DONNÉE_MANQUANTE]. Risque : une fidélité visuelle supérieure à la fidélité des données (catalogue non validé). |
| **Accessibilité** | La 3D est un complément : tout se fait au clavier sur le plan 2D et dans l’inspecteur (`[L3-E2E-01]`). Une description textuelle de la 3D est fournie ; le canevas est masqué aux lecteurs d’écran. | Dépend du produit : [DONNÉE_MANQUANTE]. La règle reste la même : aucune action ne doit exiger la 3D ou le glisser. |

**Conclusion.**
- three.js suffit pour L3 : mêmes coordonnées que le reste, aucun coût, aucune dépendance commerciale.
- La comparaison reste **PARTIAL** tant que les données de la colonne « sous licence » manquent.
- La réévaluation est déclenchée par un besoin de rendu photoréaliste (L4, matières) ou par une demande partenaire. Elle se fait sur devis et après accord de Julien.

## Conséquences

- Ajouter un type d’objet (matières en L4, par exemple) passe par la scène : une seule évolution pour la 2D, la 3D et le dossier.
- La couleur et la matière affichées en 3D restent **indicatives** (PRD S06 : « couleur écran indicative »).
- Le moteur `three` pèse environ 750 Ko minifiés (environ 190 Ko gzip, mesuré sur l’export du 2026-12-09). Il est absent des scripts initiaux de `/studio/` (vérifié sur l’export) et n’est chargé qu’à l’ouverture de la vue 3D.
- Les lots suivants pourront ajouter un rendu de qualité supérieure sans toucher au modèle.

## Alternatives écartées

- **Babylon.js** (Apache-2.0) : équivalent fonctionnel, plus lourd pour un besoin de boîtes.
- **Recalculer la 3D directement depuis le modèle** : deux chemins de calcul, donc un risque de divergence. Contraire à T09.
- **Rendu 3D côté serveur pour le PDF** : dépendance native ou navigateur headless dans le serveur. Une projection axonométrique vectorielle calculée depuis la scène suffit.

## Amendement P3a2 (11/12/2026, D-R11-40 à D-R11-48)

- **Décision inchangée** : une seule scène canonique (`buildScene`), la 3D en est une projection, jamais une seconde source de vérité. Julien (gate P3a1) en fait un principe non négociable (PRD-G3-01).
- **Remplacement de `apps/web/lib/three-scene.ts`** par trois couches pures séparées (`apps/web/lib/scene3d/`) :
  - `geometry.ts` : géométrie métier en mm exacts (murs extrudés vers l’extérieur, trous d’ouvertures, sol au polygone exact, sous-parties contenues dans l’enveloppe du module) ;
  - `appearance.ts` : apparence (couleurs de la charte, états d’affichage), sans effet sur la géométrie ;
  - `decor.ts` : emplacement réservé au décor (Living Engine P3c), vide en P3a2 ; hors BOM, hors W0, hors empreinte technique.
- `camera.ts`, `mesh.ts`, `quality.ts`, `axonometric.ts` : caméras et murs masqués, fusion des maillages, paliers de qualité, repli axonométrique SVG sans GPU.
- **Moteur** : three.js 0.187 inchangé, aucune nouvelle dépendance. Deux fonctions d’openPlan3D (MIT, SHA c8097c1) adaptées avec notice (`THIRD_PARTY_NOTICES.md`).
- Repère inchangé : pièce (x, y, z) → three (x, z, −y), conversion mm → m par une seule échelle de groupe (0,001), sans arrondi.


## Amendement P3b1 (11/12/2026, D-R11-50 à D-R11-53)

- **Décision inchangée** : la scène canonique reste la seule source ; les pièces en sont une lecture, jamais un champ du projet.
- **Nouvelle couche pure `apps/web/lib/scene3d/parts.ts`** (sans three, sans apparence, sans décor, contrôlée par `[PRD-G4-04][L7-3D-11]`) :
  chaque module est décomposé en pièces typées (socle, caisson, portes, tiroirs, coulissants, façade d’appareil, poignées, gorge,
  plan de travail, crédence, cuve, verre de plaque, hotte), identifiants stables, surface de matière, sens du fil et provenance
  (canonique, catalogue, convention d’affichage, style).
- **Deux niveaux en 3D** : l’enveloppe (`sceneGeometry3d`) reste la référence de vérification, de sélection, de cadrage, des joints
  et du repli SVG ; le rendu dessine les pièces (`detailedGeometry`). `?pieces3d=0` rend les enveloppes de P3a2 sur le même build.
- **Valeurs** : socle, épaisseurs, joints, plan de travail, poignées et pondération des rangées sont des conventions d’affichage
  déclarées (H-40 à H-45), jamais des cotes de fabrication. Une composition inconnue donne une façade d’un seul tenant annoncée par
  un texte ; aucun tiroir n’est inventé (D-R11-52, question à Julien).
- **Aucune dépendance ajoutée** : three.js 0.187 inchangé ; aucun code tiers copié.

## Amendement P3b2a (11/12/2026, D-R11-52 à D-R11-56) : couches géométrie / construction / apparence / textures

- **Décision inchangée** : la scène canonique reste la seule source ; la 3D, la 2D, la nomenclature et le PDF en sont des lectures.
- **Quatre couches séparées** (préparent le Surface Engine R4 sans l’implémenter) :
  1. *géométrie canonique* : murs, ouvertures, enveloppes des modules — seule entrée de `geometryHash` ;
  2. *construction* : choix constructifs de l’utilisateur portés par le modèle et vérifiés par les règles — composition générique
     de façade (`front.composition`), système de prise (`layout.frontSystem`) ; plus tard épaisseurs réelles, chants, découpes (R4) ;
  3. *apparence* : intentions esthétiques (`content.presentation`, P3b2b) — aspect, finition, veinage, lumière ; aucun effet sur les
     couches 1 et 2 ;
  4. *textures* : ressources graphiques et paliers de qualité (P3b2b), registre de licence et d’empreinte obligatoire.
- `parts.ts` lit la couche 2 : rangées de la composition (provenance `user_generic`, note « proportions génériques ») prioritaires
  sur le catalogue universel ; style de poignée dérivé du système de prise, l’URL de recette gardant la priorité.
- Un aspect ne porte jamais d’épaisseur, de produit ni d’usage ; une épaisseur affichée reste une convention (H-41, H-42) tant que la
  couche 2 ne la porte pas.
- **Aucune dépendance ajoutée.**


## Amendement P3b2b (11/12/2026, D-R11-57, D-R11-58) : apparence et textures, contrôle de compatibilité R4

- **Décision inchangée** : la scène canonique reste la seule source. `content.presentation` (couche 3) est lue par la 3D, l’écran
  Matières, l’inspecteur, le PDF et le `project_json` W0 ; elle n’entre jamais dans `buildScene`, `geometryHash`, la nomenclature,
  les règles ni `planSvg` (100 commandes aléatoires, `[PRD-G5-07]` ; `packages/passport/test/presentation-outputs.test.ts`).
- **Couche 3, apparence** — `packages/materials` (TypeScript pur, dépend du seul domaine) : 20 aspects au plus, nommés par leur
  apparence (« Aspect chêne clair »), jamais une marque, un produit, un matériau ni une épaisseur ; résolution pure meuble → groupe →
  global → neutre ; 3 variantes au plus ; une ambiance par projet. Le ciblage `scope` (`all`, `group:…`, `module:…`) est un texte
  ouvert : une cible `surface:<id>` (Surface Engine R4) s’ajoutera sans migration, les identifiants de pièces restant stables.
- **Couche 4, textures** — 10 jeux CC0 Poly Haven, dérivés en JPEG 1024 / 512 (D-R11-57), registre `docs/ASSETS_REGISTER.csv`
  (URL, auteur, licence, sha256 source et dérivé, transformations) vérifié par `tests/assets-register.test.ts` ; échelle physique
  `tileMm` ; UV en mm locales à chaque pièce avec un décalage tiré de son identifiant (aucune fausse continuité de veinage entre
  pièces) ; aucune normale ne simule une géométrie absente. `MaterialCache` : un matériau par clé (aspect, finition, veinage,
  palier), une texture GPU par fichier, balayage des orphelins (`[PRD-G5-12]`, 40 bascules sans fuite).
- **Séparation runtime** : `material-cache.ts` ne fait aucun import de three à l’exécution (module injecté par `Studio3D`, test
  L3-ARCH-02) ; aucune dépendance ajoutée (three 0.187.0 et fast-check 4.11.0 sont aussi ceux de R4 : aucun doublon).
- **Contrôle R4 (sans implémentation)** : les 4 couches restent séparées ; l’épaisseur du plan de travail reste la convention H-42
  tant que la couche 2 ne la porte pas ; R-LAY-013 n’émet que UNKNOWN, compatible avec UNKNOWN / REVIEW / PROFESSIONAL_REQUIRED.
  Aucune donnée du registre R4 (marques, documents fabricants, règles candidates) n’entre dans le dépôt.
