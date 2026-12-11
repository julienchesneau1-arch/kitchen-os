import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Harnais de mesure 3D (P3a2), HORS `npm run verify` : `npm run perf:3d` (PERF_PASS=<passe>, PERF_LABEL=<étiquette>,
 * sortie `evidence/perf/<passe>/<étiquette>`). Les dossiers de `evidence/perf/REFERENCE.json` sont figés : refus d'écrire.
 * Environnement : Chromium headless de ce conteneur, WebGL logiciel (SwiftShader) — mesures d'émulation, non
 * représentatives d'un appareil physique (PRD-G2-04 reste BLOCKED). Mêmes fixtures et même méthode avant / après.
 */
const label = process.env['PERF_LABEL'] ?? 'run';
const pass = process.env['PERF_PASS'] ?? 'p3a';
const frozen = (JSON.parse(readFileSync('evidence/perf/REFERENCE.json', 'utf8')) as { frozenDirs: string[] }).frozenDirs;
// Refus AVANT tout rapport : le rapporteur JSON écraserait sinon `playwright.json` de la référence (PRD-G3-06).
if (frozen.includes(`evidence/perf/${pass}/${label}`)) throw new Error(`evidence/perf/${pass}/${label} est une référence figée`);

export default defineConfig({
  testDir: 'apps/web/perf',
  timeout: 30 * 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: `evidence/perf/${pass}/${label}/playwright.json` }]],
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'off', headless: true },
  webServer: {
    command: 'node dist/server/main.mjs serve --data .sandbox/perf --port 3100 --static apps/web/out --fresh',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
