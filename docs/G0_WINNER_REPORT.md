# Rapport G0 — Intégration Winner

**Statut : BLOCKED** (aucun accès autorisé à ce jour). Fallback actif : Passport PDF + JSON générique + **fiche de ressaisie** (PDF + CSV). Intégration : **demande à l'éditeur levée de HOLD**, envoi par Julien.

> **Décision de Julien, 2026-12-08 (2ᵉ arbitrage) : A + B en parallèle.** Elle remplace le « HOLD prolongé » du même jour.
> - **A** : Julien envoie la demande de partenariat à l'éditeur (brouillon §5.1). Envoi par Julien uniquement ; la session ne contacte personne.
> - **B** : fiche de ressaisie générique livrée : page du Passport PDF + export CSV (`packages/passport/src/reentry.ts`, tests [L1-RS-01] à [L1-RS-12]). Aucun nom de logiciel tiers.
> - **Pas de compte Winner** chez Julien : l'environnement de test doit être demandé à l'éditeur (point 5 du brouillon).
> - Le protocole du §4 reste prêt ; il ne sera exécuté qu'avec le schéma officiel et un accès autorisé.

- Date : 2026-12-08.
- Auteur : CTO (Claude).
- Décideur : Julien.

## 1. Motif du blocage

| # | Condition G0 (PRD §4) | État | Preuve |
|---|---|---|---|
| 1 | Compte Winner autorisé + extension d'import JSON | **Absent** | Aucun accès fourni. |
| 2 | Schéma officiel, exemples autorisés, versions | **Absent** | Aucun schéma ni fichier d'exemple n'est lié sur la page officielle (§2, source S1). |
| 3 | Droit d'intégration commerciale, prix de l'extension, restrictions | **UNKNOWN** | Non publié. À obtenir auprès de l'éditeur. |
| 4 | Environnement de test | **Absent** | — |

Règles PRD appliquées :
- « aucun test d'import sans accès autorisé » ;
- « Ne pas rétroconcevoir formats privés » ;
- « Aucun export nommé Winner compatible avant qualification » ;
- « Ne pas contacter tiers ».

Conséquences :
- aucun fichier .json, .ifc, .prw, .drw ou .egi « pour Winner » n'a été produit ;
- l'éditeur n'a pas été contacté.

## 2. Sources officielles vérifiées

Toutes les pages ont été lues le **2026-12-08 entre 15:20:11Z et 15:20:27Z** via `curl`, depuis le domaine de support officiel cité par le PRD.

Limites de ces preuves :
- les empreintes SHA-256 portent sur le HTML reçu ; elles **ne sont pas reproductibles**, car la page est dynamique (jetons, horodatages) ;
- elles prouvent seulement ce qui a été lu à cette date ;
- le HTML brut n'est pas versionné, car c'est un contenu tiers ;
- les citations ci-dessous sont des extraits verbatim courts.

### S1 — Import de définitions de pièce depuis un fichier .json

**Source**
- URL : https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/22149025518865-How-to-import-room-definitions-from-a-json-file
- Mise à jour affichée : 2026-03-12T11:51:00Z.
- SHA-256 du HTML : `853dd8c275ec7b12c6c0356ef4e548056a42d22790ebf589b4565c9c61f86931`.

**Citations**
- « Before you start you will need an extension adding to your Winner account. You will also need to export your room measurements as a .json file, for example using iMapper. »
- « Importing a .json file will create only one design in Winner. »
- Procédure :
  - « Select Project > Import > Room definition(s) » ;
  - « Select the design model, worktop model and confirm the drawing settings » ;
  - « A new design will be created for this design and automatically open in Room definition mode ».
- « Note! Imported windows and doors will be set to the default parameters set in Winner. »

**Constat**
- Aucun schéma, aucune version de format et aucun fichier d'exemple ne sont publiés sur la page.
- Les portes et fenêtres importées prennent les **paramètres par défaut** de Winner. Le sens, l'allège et la hauteur saisis côté KitchenOS risquent donc d'être perdus. C'est le risque couvert par T16.

### S2 — Import de définitions de pièce depuis un fichier .ifc

**Source**
- URL : https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/6617404846097-How-to-import-room-definitions-from-an-ifc-file
- Mise à jour affichée : 2026-03-12T11:55:44Z.
- SHA-256 du HTML : `4f2b6e0b06a758e8bbed3c836c7d33f57570104558e09f67a7247d6245ae0276`.

**Citations**
- « In order to activate the import of an .ifc file you need to contact support. If you are on version 12.2a6 or later the option to export .ifc is included with your account. »
- « The .ifc files only will be imported into Winner if it has been exported from the software Autodesk Revit. »
- « When importing a .ifc file, Winner looks for Spaces (rooms) »
- Le complément Revit « Winner Design export » : « The file will be of type .json » ; « The exported file can now be imported by the Winner Design-application. »

**Constat**
- La voie IFC est **exclue** pour KitchenOS : seuls les IFC exportés par Revit sont acceptés.
- Le complément Revit produit lui aussi un .json. Un format JSON d'échange existe donc, mais il n'est pas documenté publiquement.
- Non lu : le PDF « Revit tips » lié sur la page, et l'article « How to export an .IFC file ».

### S3 — Import d'un projet ou d'un design depuis un fichier (.prw / .drw)

**Source**
- URL : https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/360010057238-Importing-a-Project-or-Design-from-File
- Mise à jour affichée : 2026-03-12T13:09:30Z.
- SHA-256 du HTML : `36978bea7c167cc972f4c330c806159cdf56a88309c5ae5e189b4640281c8ded`.

**Citations**
- « This function is used to transfer an existing project or designs between Winner Design installations. In order to use this function you must first have exported the project or design. »

**Constat**
- .prw et .drw sont des formats d'échange entre installations Winner.
- **Ne pas fabriquer** ces fichiers (règle PRD).

### S4 — Import d'un fichier .egi (relevé laser)

**Source**
- URL : https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/360010447297-How-to-import-an-egi-file-Room-information-file
- Mise à jour affichée : 2026-03-12T13:47:49Z.
- SHA-256 du HTML : `53c9bacb29901e98f3f9080290e009dc2dbd39c78c3798caa913ae72de0714da`.

**Citations**
- « Important: please contact Compusoft support before you begin, so you can get access to the required Winner extension (this may require an additional fee). »
- « After importing the file, the original room is replaced by the new imported room. »
- « Note: After the import, check if the current plan matches the customer's site or whether you may need to make further adjustments! »

**Constat**
- Format Edigraph, destiné aux prestataires de relevé 3D.
- Il faut une extension, possiblement payante.
- Le format n'est pas public : il n'a pas été étudié.

### S5 — Types de fichiers exportables depuis Winner

**Source**
- URL : https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/4420353450257-File-types-that-can-be-exported-from-Winner
- Mise à jour affichée : 2026-03-18T09:38:16Z.
- SHA-256 du HTML : `30e10d7952d24a0aa70e25a8f4598f3c205abd88d56bd1f2ee69d39081f2bc29`.

**Citations**
- « Plan - .PNG, .BMP, .JPEG, .EMF, .DXF and .IFC »
- « Plans, perspectives and elevations can also be exported as .PDF using the print function »

**Constat**
- Une fois l'accès obtenu, l'export **.DXF du plan** depuis Winner permet une comparaison **automatisée** des coordonnées : import KitchenOS → Winner → DXF → diff avec la source.
- C'est la méthode retenue pour le protocole du §4.

## 2 bis. Recherche complémentaire (2026-12-08, 16:14Z–16:16Z)

**Méthode**
- API publique du centre d'aide (Zendesk Help Center), en lecture seule :
  - recherche : `/api/v2/help_center/articles/search.json?query=…&locale=en-gb` ;
  - article : `/api/v2/help_center/en-gb/articles/<id>.json`.
- Requêtes lancées : `dxf import`, `import room definition`, `imapper`, `json`, `room survey`, `simpliplan`, `underlay`, `dwg import`, `import plan image`, `integrator extension`, `api`, `measurement provider`, `edigraph`.
- Les SHA-256 portent sur le champ `body` de l'API. Ce champ est stable tant que l'article n'est pas modifié ; l'empreinte est donc reproductible à `updated_at` égal.
- Note sur S1 : l'API indique `updated_at` 2026-03-24T16:39:43Z. La date affichée en §2 (2026-03-12) venait du HTML. Les citations de S1 sont inchangées.

### S6 — L'import JSON de relevé de pièce est une extension « Room Survey » alimentée par des partenaires

| Article | `updated_at` | SHA-256 `body` | Citation verbatim |
|---|---|---|---|
| [Release Notes v12.1a5](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/4407335946897) | 2024-02-21 | `309e94007c237128fc126d35189f09d4a59665450a5294e02de5d4e8262c15b0` | « New extension to import Room Survey from SimpliPlan » |
| [Release Notes v12.2](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/4410473063825) | 2024-02-21 | `796c1c5fb08c651d6b76f217d3709531f8c4ceabfde7be8446cfbb6f132edb0c` | « New possibility to import room survey (JSON files) from SimpliPlan » |
| [Release Notes v12.2a4](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/6812785002769) | 2024-08-29 | `ce3852551d594f0d2d72fbb74d75a68ad4c0c5f666630ffd156c6966c44d3b2c` | « Enhanced JSON handling for Room Survey » |
| [Release Notes v12.2a8](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/12453962248209) | 2025-07-21 | `b903cbb678953cb3801735d2b53c34be32a00b28bea62d2b9fe3252010e42733` | « Improved JSON room import functionality regarding different topics » |

**Constat**
- Trois producteurs du JSON de pièce sont cités officiellement :
  - iMapper (S1) ;
  - SimpliPlan (S6) ;
  - le complément Revit de l'éditeur (S2).
- Chaque fois, l'import passe par une **extension** activée sur le compte.
- Le format évolue d'une version à l'autre (v12.2, v12.2a4, v12.2a8). Un adaptateur bâti sans schéma versionné casserait sans préavis.
- **Conclusion : le « format spécifique » existe, mais il s'obtient par un partenariat avec l'éditeur, comme pour SimpliPlan.** Il ne se devine pas.

### S7 — Import SketchUp : objets 3D uniquement

- Source : [How to import a Sketchup™ model](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/28097003437969), `updated_at` 2026-09-12. SHA-256 `b4ab4448137537dd465282a109191e96d8b79ddffb3f07d4c0588330d74deaf1`.
- Citations :
  - « This feature is only available to Winner Flex subscriptions » ;
  - « Import 3d object > Import 3D object from file ».
- Constat : cela importe un **objet** placé dans le plan, pas une définition de pièce. **Hors sujet** pour le relevé.

### S8 — Images importées : matériaux uniquement, pas de calque de plan

- Sources :
  - [How can I add my own image files](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/360010221398), `updated_at` 2026-04-01. SHA-256 `e79825042868b67ae37de614c54137017d9e7a27c59ef8ad42c1505a4f504f0b`.
  - [How to add a background to a window](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/4411989483921), `updated_at` 2024-12-17. SHA-256 `200f2013aa8ae8ed5fad69055c72e437f591f8f264ee118746fffcb489fb1477`.
- Citations :
  - « These can be used as a material to use as a background, such as scenery, or on an object » ;
  - formats acceptés : « .jpg, .jpeg, .tga, .dds, .png ».
- Constat :
  - aucun article ne documente un calque de plan (image ou DXF) à décalquer ;
  - la recherche `underlay` renvoie **0 résultat**.
- Voie « fond de plan » : **non documentée → non retenue**.

### S9 — API Flex Enterprise : événements sortants, pas d'écriture de pièce documentée

- Sources :
  - [Flex Cloud: Create an API key](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/17478758538257), `updated_at` 2026-09-11. SHA-256 `228d277870aab8a30000693f0ce4b25abf22901b1b4ef7debb6a327b6dd09144`.
  - [How to setup Flex Cloud to integrate with Anthill](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/25001619317137), `updated_at` 2026-08-03. SHA-256 `78f56c1f7943652ae048fd2ce807cfc1f610a03be97f333ad51661926ecae312`.
- Citations :
  - « unless you are an Enterprise customer you will need an extension adding to your account » ;
  - webhooks disponibles : « Design created », « Design updated », « Document created ».
- Constat :
  - l'API documentée **émet** des événements vers un tiers (exemple : Anthill) ;
  - aucune opération documentée ne **crée** une définition de pièce ou un meuble ;
  - le PRD interdit de supposer le contraire. **Non retenue** sans confirmation écrite de l'éditeur.

### S10 — Design@Web / Showcase 360 : canal client propre à l'éditeur

- Sources :
  - [Import a Design@Web file into Winner Design](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/360010468418), `updated_at` 2026-08-17. SHA-256 `8b6b8956d67e3b69a129144759f9e0e650a086ea50794844a6605c4ed8d0d1aa`.
  - [Collaborate: Manage Plans](https://winnerdesign.support.compusoftgroup.com/hc/en-gb/articles/4409344727953), `updated_at` 2026-03-18. SHA-256 `7738e8c6a8af85e59906fefa8722dac41d5eea1ad88d2402876eedf1216c3dbd`.
- Citations :
  - « You will also require access to the Showcase 360 extension » ;
  - « If you do not have access to Showcase 360 you will need to recreate the design in Winner using the PDF files of the plan view ».
- Constat :
  - l'éditeur a son propre canal « client → plan → Winner », fermé aux tiers ;
  - **sans** l'extension, sa propre procédure de repli est la **ressaisie depuis un PDF**. C'est exactement le fallback KitchenOS actuel ;
  - c'est aussi un **concurrent fonctionnel** de KitchenOS. Il faut l'intégrer au positionnement (décision de Julien).

## 3. Voies d'intégration — état

| Voie | Accès requis | Faisabilité KitchenOS | Décision |
|---|---|---|---|
| JSON « Room definition(s) » / extension Room Survey (S1, S6) | Partenariat avec l'éditeur + schéma versionné + extension sur le compte du pro | **Seule voie « format spécifique » réelle.** Précédents : iMapper, SimpliPlan | **HOLD**. Voie prioritaire, demande prête (§5) |
| IFC (S2) | Activation support + IFC issu de Revit | Non (contrainte Revit) | Exclue |
| PRW / DRW (S3) | Fichier issu de Winner | Non (ne pas fabriquer) | Exclue |
| EGI / Edigraph (S4) | Extension (frais possibles) + format prestataire | Non documenté publiquement | Exclue sauf accord |
| SketchUp .skp (S7) | Abonnement Flex | Objets 3D seulement, pas de pièce | Hors sujet |
| Image / fond de plan (S8) | — | Matériaux seulement ; aucun calque de plan documenté | Non retenue |
| API Flex Enterprise (S9) | Extension ou contrat Enterprise | Événements sortants ; aucune écriture de pièce documentée | Non retenue sans confirmation écrite |
| Dossier PDF / JSON générique | Aucun | **Livré (L1)**. Même repli que celui de l'éditeur (S10) | Fallback actif |
| Fiche de ressaisie (PDF + CSV, voie B) | Aucun | **Livrée** : relevé rangé dans un ordre de saisie générique ; gain de temps = H-29, non mesuré | Fallback actif |

## 4. Protocole G0, prêt à exécuter dès accès autorisé

1. **Corpus.** Utiliser les fixtures gelées de `packages/fixtures` (synthétiques) :
   - F01 : rectangle 4000 × 3000 ;
   - F02 : pièce en L ;
   - F04 : angles non droits ;
   - F06 : portes et fenêtres ;
   - F08 : obstacles et hauteurs.
2. **Production.** Générer le fichier selon le **schéma officiel fourni**, sans rétroconception. Créer l'adaptateur dans `packages/adapters/winner` (non créé à ce jour).
3. **Import manuel.** Faire l'import dans Winner, sur l'environnement autorisé. Noter la version de Winner et de l'extension.
4. **Réexport.** Exporter le plan en .DXF. Comparer chaque sommet, chaque ouverture (mur, position, largeur, hauteur, allège, sens) et la hauteur sous plafond.
5. **Seuil.** Tolérance de **sérialisation** de 1 mm (H-12). Ce n'est pas une tolérance de métré ; elle doit être validée par Julien.
6. **Écarts.** Consigner les valeurs par défaut appliquées (S1 : portes et fenêtres), les erreurs et les éléments perdus.
7. **Robustesse.** Tester le doublon, l'import d'une révision, les unités et l'orientation miroir.
8. **Règle de blocage.** Toute perte inconnue bloque l'export. Aucun libellé « compatible Winner » avant un PASS sur tout le corpus.

## 5. Demande à adresser à l'éditeur (levée de HOLD le 2026-12-08 ; envoi par Julien)

Cette démarche revient à Julien : le CTO ne contacte pas de tiers. Éléments à obtenir :
1. le schéma officiel du JSON « Room definition(s) », versionné, avec exemples autorisés ;
2. l'extension requise, son prix, ses versions de Winner compatibles et son mode d'activation ;
3. le droit d'intégration commerciale pour un tiers (KitchenOS), avec ses restrictions, la mention de marque autorisée et la durée ;
4. un environnement de test ou un compte bac à sable ;
5. la liste des attributs conservés ou perdus à l'import : portes, fenêtres, allège, sens, obstacles, hauteurs, niveaux ;
6. la confirmation qu'aucune API ne permet d'écrire des meubles. Le PRD interdit de supposer le contraire.

### 5.1 Brouillon prêt à envoyer (NON ENVOYÉ)

Envoi par Julien uniquement, via le canal partenaires ou le support de l'éditeur. Les champs entre crochets sont à compléter. Le brouillon n'invoque aucun client ni aucune traction : il n'y en a pas de validés (règle PRD).

> **Objet :** Demande de partenariat technique — import de relevés de pièce (Room Survey / Room definition JSON)
>
> Bonjour,
>
> Je développe [SOCIÉTÉ], un outil qui aide les particuliers à préparer le relevé de leur pièce avant un rendez-vous chez un cuisiniste : murs, angles, ouvertures, arrivées d'eau et d'électricité, hauteur sous plafond. Le professionnel garde la main sur le métré et le devis ; notre outil ne calcule aucun prix.
>
> Vos notes de version mentionnent l'import de relevés JSON (« Room definition(s) », extension Room Survey), déjà proposé avec iMapper et SimpliPlan. Nous souhaiterions que les cuisinistes utilisant Winner puissent importer nos relevés de la même manière, plutôt que de les ressaisir.
>
> Pourriez-vous nous indiquer :
> 1. si un programme partenaire existe pour les producteurs de relevés JSON, et ses conditions (droits d'intégration commerciale, mention de marque, durée) ;
> 2. le schéma officiel versionné du format, avec des fichiers d'exemple autorisés ;
> 3. l'extension requise côté cuisiniste, son prix et les versions de Winner / Winner Flex compatibles ;
> 4. la liste des attributs conservés à l'import (portes, fenêtres, allège, sens d'ouverture, obstacles, hauteurs) ;
> 5. la possibilité d'obtenir un environnement de test.
>
> Nous ne produirons aucun fichier destiné à Winner sans votre schéma officiel et votre accord.
>
> Cordialement,
> [NOM] — [FONCTION] — [SOCIÉTÉ] — [CONTACT]

## 6. Ce qui n'a PAS été fait, volontairement

- Aucun import ni test Winner.
- Aucune rétroconception, aucun fichier « Winner » fabriqué.
- Aucun contact avec l'éditeur.
- Aucune lecture des formats iMapper, SimpliPlan ou Edigraph.
- Aucun appel à l'API Flex (aucune clé, aucun compte).
- Brouillon §5.1 rédigé, **non envoyé**.
- Aucun libellé « compatible Winner » dans l'application.
  - Garde-fou testé par `tests/architecture.test.ts`, test [L1-ARCH-05].
  - L'interface affiche « Export vers un logiciel de conception professionnel : non disponible (intégration non qualifiée) », couvert par [M05-14][M03-15][M04-14].
