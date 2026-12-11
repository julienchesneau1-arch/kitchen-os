# Notices de tiers

Code tiers **adapté** dans les sources de KitchenOS (et non importé comme dépendance). Les dépendances npm, elles, sont
inventoriées par l'étape `licenses` de `npm run verify` (`scripts/license-scan.mjs` → `evidence/runs/licenses.json`) et dans
`docs/REUSE_LEDGER.md`.

## openPlan3D — MIT

- Dépôt : https://github.com/laanlabs/openPlan3D, commit `c8097c1d0fa0db2f7d3d3bc51f1e18c990391e74` (8/12/2026), clone de lecture.
- Fonctions adaptées (P3a2, 11/12/2026), réécrites en TypeScript pur, en mm, sans Svelte et sans les valeurs par défaut amont :
  - `src/lib/utils/wallProfiles.ts`, `segmentsAroundOpenings` (découpe d'un mur autour de ses ouvertures en trumeaux,
    allège et linteau) → `apps/web/lib/scene3d/geometry.ts`, `wallPieces`. Écart volontaire : **aucune hauteur de porte ni
    d'allège par défaut** ; une ouverture dont la hauteur ou l'allège est inconnue ne crée aucun trou, seulement un repère
    « à vérifier ».
  - `src/lib/utils/frameScene.ts`, `frameScene` (cadrage perspective des 8 coins d'une boîte dans les deux angles de champ,
    avec une réserve verticale pour l'interface) → `apps/web/lib/scene3d/camera.ts`, `frameCorners`. Ajouts : cadrage
    orthographique, élévation par mur, murs masqués face caméra.
  - Cas de test amont `tests/frame-scene.test.ts` (mêmes rapports d'aspect) transposés dans `apps/web/lib/scene3d/camera.test.ts`.

```
MIT License

Copyright (c) 2026 theLodgeStudio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
