# PLAN — KitchenOS, laboratoire L0 → L6 (L7–L10 préparés)

- Référence : PRD KitchenOS V3.0, §8 (lots et gates) et §12 (instruction de démarrage).
- Périmètre initial : L0 + L1, arrêt à la revue L1.
- **Décision de Julien, 2026-12-08 : « continue la suite du PRD point par point, sans zone d'ombre » ; import Winner reporté.** Le laboratoire continue sur L2 → L6, en local et en bac à sable.
- Risque assumé et signalé : le PRD (§8) conditionne l'ampleur L3–L6 à G2/G3. Aucune preuve G2/G3 n'existe encore ; ce qui est construit reste un laboratoire à valider par des entretiens réels.
- Traçabilité : **chaque point du PRD** (V3, V2, addenda 01–04, atelier 05) a un identifiant dans `docs/requirements.csv` (T, A, M, PRD-*), un lot et un statut. La matrice `docs/TEST_MATRIX.md` est générée depuis les exécutions ; ce qui n'est pas testé reste NOT_RUN, BLOCKED ou NOT_APPLICABLE avec motif.

## Principes appliqués

- Un relevé saisi n'est **jamais corrigé ni complété en silence**. Inconnu ≠ 0. Pas de verdict global.
- Pas de prix ni de devis. Pas d'IA ni d'OCR réels. Données de démo fictives.
- Bac à sable uniquement : serveur local (`127.0.0.1`), aucun envoi d'e-mail réel (boîte d'envoi locale étiquetée), aucun paiement, aucun déploiement, aucun service payant.
- Aucun export nommé Winner avant qualification G0.
- Tests réels uniquement : un test non exécuté vaut NOT_RUN ; la matrice est générée depuis les rapports d'exécution.

## L0 — Fondations : FAIT

| Étape | Livrable | Sortie |
|---|---|---|
| L0.1 | Isolation dans `kitchenos/` de CAO-LEGO, puis déplacement vers le dépôt privé dédié `kitchen-os` avec son historique (décision de Julien) | CAO-LEGO restauré à l'identique |
| L0.2 | ADR-001 architecture et build/buy | `docs/adr/ADR-001-architecture-build-buy.md` |
| L0.3 | Vérification des sources officielles Winner | `docs/G0_WINNER_REPORT.md` → **BLOCKED**, fallback PDF / JSON |
| L0.4 | Contrats géométriques et modèle canonique (`Measured<T>`, provenance, révisions) | `packages/geometry`, `packages/domain` |
| L0.5 | Corpus gelé synthétique F01–F09 | `packages/fixtures` |
| L0.6 | Registre d'hypothèses | `docs/HYPOTHESES.md` |

## L1 — Prototype Room + Passport local : FAIT, en attente de revue

| Étape | Livrable | Tests clés |
|---|---|---|
| L1.1 | 15 règles versionnées (fermeture, angles, gabarit, polygone simple, unités, ouvertures, obstacles, niveaux, réseaux) | T03–T07, A05, A07, M02-04/06 |
| L1.2 | Passport : instantané figé, PDF A4 coté déterministe, export JSON à double empreinte, détection de périmé | T14, T17, T27, M05-01, L1-PASS-* |
| L1.3 | Éditeur Room : murs (mm), angles, gabarits rectangle / L, portes et fenêtres, obstacles, niveaux, budget déclaratif, annuler / refaire, zoom, erreurs sur place | L1-UI-*, T29 |
| L1.4 | Révisions locales immuables, conflit entre onglets (409), stockage corrompu, import JSON vérifié | L1-UI-02/05/06/07 |
| L1.5 | E2E Chromium, desktop + mobile émulé, aucune requête sortante, mesure de latence | T28, T29, L1-NET-01, L1-PERF-01 |
| L1.6 | Garde-fous : architecture, absence de secrets, licences, audit npm | L1-ARCH-*, T31 |

**Condition de sortie L1** (PRD §8) : « Dossier PDF fidèle, édition, tests géométrie ».
- Preuves : `docs/TEST_MATRIX.md`, `evidence/`, `docs/L1_REPORT.md`.
- Revue : Julien.

## Gate suivante — décisions requises avant L2

| Décision | Propriétaire | Bloque |
|---|---|---|
| Dépôt dédié vs sous-dossier CAO-LEGO | Julien | **Tranché le 2026-12-08 : dépôt privé dédié** |
| Validation H-10, H-12, H-14 (convention d'ouverture, tolérance 1 mm, heuristique cm) | Julien | **Validés le 2026-12-08** (règles en v1.0.1, jeu de règles 0.1.1-L1) |
| Persistance serveur (Supabase / PostgreSQL), hébergement, RGPD (ADR-002) | Julien | L2 partage |
| Démarche éditeur Winner (G0 §5) | Julien | **Relancée le 2026-12-08 (A + B)** : Julien envoie la demande (brouillon G0 §5.1) ; fiche de ressaisie PDF + CSV livrée en attendant |

## Suite du PRD — ordre d'exécution

| Lot | Livrable (PRD V3 §8) | Condition de sortie | Faisable en laboratoire | Statut |
|---|---|---|---|---|
| L2 | UX découverte et partage bac à sable | Test utilisateurs synthétique, permissions | Oui : serveur local, PostgreSQL embarqué, e-mails en boîte locale | En cours |
| L3 | Studio 2D/3D, modules génériques | Synchronisation et collisions vérifiées | Oui : catalogue fictif marqué « à valider par Julien » | À faire |
| L4 | Matières et variantes | Identité géométrique et droits des assets | Oui : échantillons génériques générés, aucun asset tiers | À faire |
| L5 | Parcours partenaire et RDV bac à sable | Statuts, dédoublonnage, notifications sans envoi externe | Oui : partenaires fictifs | À faire |
| L6 | Abonnement test et suivi des métriques | Aucun paiement réel ; isolation | Oui : facturation de test sans moyen de paiement | À faire |
| L7 | Pilote local autorisé | Dossiers réels consentis | **Non** : partenaires, consentements et paiements réels → BLOCKED, protocole préparé | À préparer |
| L8 | Acquisition locale et industrialisation | Rentabilité unitaire | **Non** : données réelles, revue RGPD → BLOCKED | À préparer |
| L9 | Catalogue commercial et intégrations | Droits, preuve d'import, sponsor | **Non** : licences, G0 → BLOCKED | À préparer |
| L10 | Marge / SAV | Projet distinct | Hors MVP → NOT_APPLICABLE | — |

Chaque lot se termine par : commit, `npm run verify`, matrice régénérée, rapport de lot (`docs/L<n>_REPORT.md`).

## Reproduire

```bash
npm ci
npm run verify   # typecheck, unitaires, PDF fixtures, build, E2E, matrice, audit, licences → evidence/runs/
```
