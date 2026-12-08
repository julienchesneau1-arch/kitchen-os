import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'apps/web/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: 'evidence/runs/playwright.json' }]],
  use: { baseURL: 'http://127.0.0.1:3100', acceptDownloads: true, trace: 'off' },
  // Serveur bac à sable L2 (API + export statique), base PGlite neuve à chaque exécution, 127.0.0.1 uniquement.
  webServer: {
    command: 'node dist/server/main.mjs serve --data .sandbox/e2e --port 3100 --static apps/web/out --fresh',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
