/**
 * Parcours L3 réels dans Chromium : Studio 2D/3D, palette, clavier, glisser, contrôles, propositions assistées.
 * Données fictives (fixtures F01) ; aucun réseau hors 127.0.0.1 ; aucun modèle de langage.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { GENERIC_CATALOG, variantById } from '../../../packages/catalog/src/index';
import { freshRoom, loadFixture, SHOTS, studioAddTab, studioProjectTab } from './helpers';

async function openStudio(page: Page): Promise<void> {
  await freshRoom(page);
  await loadFixture(page, 'F01_RECT');
  await page.getByRole('link', { name: '4. Studio' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Studio d’implantation');
  await expect(page.getByTestId('studio')).toBeVisible();
}

async function addOnWall(page: Page, variant: string, wall: number, offset: number): Promise<void> {
  await studioAddTab(page);
  await page.getByTestId('palette-variant').selectOption(variant);
  await page.getByTestId('palette-wall').selectOption(String(wall));
  await page.getByTestId('palette-offset').fill(String(offset));
  await page.getByTestId('palette-add').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
}

const mod = (page: Page, id: string) => page.getByTestId(`module-${id}`);

test('[L3-E2E-01][PRD-S05][PRD-UX-02][M02-08][V5-U07][V7-17][V9-S10] Studio au clavier : conflit visible sur les deux modules, jamais corrigé ; déplacer, pivoter, retirer', async ({ page }) => {
  await openStudio(page);
  await addOnWall(page, 'gen-base-600', 0, 0);
  await addOnWall(page, 'gen-base-600', 0, 300);
  // Chevauchement de 300 mm : les DEUX modules en rouge, position demandée conservée.
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-status', 'FAIL');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-status', 'FAIL');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '300');
  await expect(page.getByTestId('lay-R-LAY-002-mod-2')).toHaveAttribute('data-status', 'FAIL');
  await expect(page.getByTestId('layout-counts')).toContainText('aucun verdict global');
  await page.screenshot({ path: `${SHOTS}/l3-studio-conflit.png`, fullPage: true });

  // Clavier seul : focus sur le module, Maj+→ = 100 mm.
  await mod(page, 'mod-2').focus();
  await page.evaluate(() => { window.__kosLatencies = []; });
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '600');
  await expect(mod(page, 'mod-2')).not.toHaveAttribute('data-status', 'FAIL');
  await expect(mod(page, 'mod-1')).not.toHaveAttribute('data-status', 'FAIL');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '620');
  await page.keyboard.press('r');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-rot', '90');
  await page.keyboard.press('Shift+R');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-rot', '0');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '620');
  // Inspecteur : saisie directe de la position (alternative sans glisser).
  await page.getByTestId('insp-x').fill('1200');
  await page.getByTestId('insp-x').press('Enter');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '1200');
  // Dimensions modifiées : acceptées, signalées « à valider ».
  await page.getByText('Dimensions (modifier = « à valider »)').click();
  await page.getByTestId('insp-w').fill('550');
  await page.getByTestId('insp-w').press('Enter');
  await expect(page.getByTestId('lay-R-LAY-009-mod-2')).toContainText('dimensions modifiées');
  // Suppression au clavier.
  await mod(page, 'mod-2').focus();
  await page.keyboard.press('Delete');
  await expect(mod(page, 'mod-2')).toHaveCount(0);
  await expect(mod(page, 'mod-1')).toHaveCount(1);

  const lat = await page.evaluate(() => window.__kosLatencies ?? []);
  const s = [...lat].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  mkdirSync('evidence/runs', { recursive: true });
  writeFileSync('evidence/runs/perf-studio.json', JSON.stringify({
    measure: 'Studio : action clavier → scène redessinée (ms)', samples: s.length, p50: Number(q(0.5).toFixed(2)), p95: Number(q(0.95).toFixed(2)),
    environment: 'conteneur headless Chromium (pas le desktop de référence PRD-PERF-01)', target: 'p95 < 100 ms sur desktop de référence (proposition PRD §9, non SLA)',
  }, null, 2) + '\n');
  expect(s.length).toBeGreaterThan(0);
});

test('[L3-E2E-02][A08][T09][M02-10][PRD-S05][V6-T05][V7-08] glisser en 2D : la 3D et le dossier dérivent de la même scène ; vue 3D persistante', async ({ page }) => {
  await openStudio(page);
  await addOnWall(page, 'gen-base-600', 0, 0);
  await page.getByTestId('toggle-3d').click();
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', /^(webgl|fallback)$/, { timeout: 20_000 });
  const render = await v3.getAttribute('data-render');

  // Glisser à la souris le long du mur 1 : aimanté au mur (y = 0, cap 0°).
  const b = (await mod(page, 'mod-1').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2 + 6, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('studio-message')).toHaveText('Déplacement : fait.');
  const x = Number(await mod(page, 'mod-1').getAttribute('data-x'));
  expect(x).toBeGreaterThan(100);
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-y', '0');
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-rot', '0');

  // Même empreinte de scène en 2D et en 3D ; boîte 3D centrée sur l'emprise 2D.
  await expect.poll(async () => (await v3.getAttribute('data-scene-digest')) === (await page.getByTestId('studio-plan').getAttribute('data-scene-digest'))).toBe(true);
  const digest = (await page.getByTestId('studio-plan').getAttribute('data-scene-digest'))!;
  expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  const meshes = JSON.parse((await v3.getAttribute('data-meshes'))!) as { id: string; x: number; y: number; z: number; ry: number }[];
  expect(meshes).toHaveLength(1);
  expect(Math.abs(meshes[0]!.x * 1000 - (x + 300))).toBeLessThan(1);
  expect(Math.abs(-meshes[0]!.z * 1000 - 300)).toBeLessThan(1);
  const v = variantById(GENERIC_CATALOG, 'gen-base-600')!;
  expect(Math.abs(meshes[0]!.y * 1000 - (v.elevationMm + v.heightMm / 2))).toBeLessThan(1);
  await page.screenshot({ path: `${SHOTS}/l3-studio-3d-${render}.png`, fullPage: true });

  // Vue 3D persistante au rechargement.
  await page.reload();
  await expect(page.getByTestId('studio3d')).toBeVisible();
  await expect(page.getByTestId('studio3d')).toHaveAttribute('data-scene-digest', digest);

  // Dossier : même révision → même scène (mots-clés PDF). Synchronisation dans l'onglet « Projet » du panneau.
  await studioProjectTab(page);
  await page.getByTestId('sync-bar').getByRole('button').first().click();
  await expect(page.getByTestId('sync-message')).toHaveText(/Projet créé sur le serveur bac à sable : révision serveur 1/);
  await page.getByTestId('studio-next').click();
  await page.getByTestId('generate-passport').click();
  await expect(page.getByTestId('dossier-message')).toContainText('Passport prêt', { timeout: 30_000 });
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('passport-list').getByRole('button', { name: 'PDF' }).first().click()]);
  const doc = await PDFDocument.load(readFileSync((await pdf.path())!));
  expect(doc.getKeywords()).toContain(`scene:${digest}`);
});

test('[L3-E2E-03][A13][PRD-AI-02][M02-03][M02-14] parcours assisté : aperçu, confirmation explicite, refus mémorisé ; parcours libre toujours disponible', async ({ page }) => {
  await openStudio(page);
  await expect(page.getByTestId('palette')).toBeVisible();
  await page.getByTestId('drawer-tab-proposals').click();
  await expect(page.getByTestId('palette')).toBeHidden(); // un seul panneau visible (V11-UX02)
  await expect(page.getByTestId('assistant-label')).toContainText('aucun modèle de langage');
  await page.getByTestId('assistant-generate').click();
  const linear = page.getByTestId('proposal-linear');
  await expect(linear).toBeVisible();
  // Aperçu : fantômes sur le plan, rien d'appliqué.
  await linear.getByTestId('proposal-preview').click();
  expect(await page.getByTestId('ghost-module').count()).toBeGreaterThan(0);
  await expect(page.locator('[data-testid^="module-mod-"]')).toHaveCount(0);
  // Aucun montant ni SKU dans les propositions (catalogue générique) ; la mention « aucun prix » est affichée.
  await expect(page.getByTestId('proposals')).not.toContainText(/€|\bEUR\b|SKU/);
  await expect(page.getByTestId('proposals')).toContainText('aucun prix ni aucune référence fabricant');
  // Refus mémorisé : non reproposé à la génération suivante.
  const parallel = page.getByTestId('proposal-parallel');
  if (await parallel.count()) {
    await parallel.getByTestId('proposal-refuse').click();
    await expect(page.getByTestId('studio-message')).toContainText('ne sera plus reproposée');
    await page.getByTestId('assistant-generate').click();
    await expect(page.getByTestId('proposal-parallel')).toHaveCount(0);
    await expect(page.getByTestId('proposals-skipped')).toContainText('déjà refusée');
  }
  // Confirmation explicite exigée.
  const apply = page.getByTestId('proposal-linear').getByTestId('proposal-apply');
  await expect(apply).toBeDisabled();
  await page.getByTestId('proposal-linear').getByTestId('proposal-confirm').check();
  await apply.click();
  await expect(page.getByTestId('studio-message')).toContainText('Proposition appliquée');
  const n = await page.locator('[data-testid^="module-mod-"]').count();
  expect(n).toBeGreaterThan(2);
  await page.screenshot({ path: `${SHOTS}/l3-studio-propose.png`, fullPage: true });
  // Parcours libre ensuite : chaque module reste modifiable.
  await mod(page, 'mod-1').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-testid^="module-mod-"]')).toHaveCount(n - 1);
});
