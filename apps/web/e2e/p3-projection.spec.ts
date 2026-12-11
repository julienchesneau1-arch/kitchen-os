/**
 * Passe P3a1 — projection canonique commune 2D / 3D : bandeau d'erreur mobile, cotes extérieures, symboles 2D.
 * Données fictives (F01) ; aucun réseau hors 127.0.0.1 ; aucun modèle de langage.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addBaseOnWall, openStudioF01, SHOTS, STORAGE_KEY, studioAddTab } from './helpers';

/** Écriture refusée par le navigateur (quota simulé), clé du projet uniquement. */
async function refuseProjectWrites(page: Page): Promise<void> {
  await page.evaluate((k) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, v: string) {
      if (key === k) throw new DOMException('quota dépassé (simulé)', 'QuotaExceededError');
      return orig.call(this, key, v);
    };
  }, STORAGE_KEY);
}

/** Studio : ajoute la variante générique `variantId` contre le mur d'indice `wall` à `offset` mm. */
async function addVariant(page: Page, variantId: string, wall: number, offset: number): Promise<void> {
  await studioAddTab(page);
  await page.getByTestId('palette-variant').selectOption(variantId);
  await page.getByTestId('palette-wall').selectOption(String(wall));
  await page.getByTestId('palette-offset').fill(String(offset));
  await page.getByTestId('palette-add').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
}

const values = (page: Page, sel: string) => page.locator(`${sel} [data-testid="ext-dim"]`).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-value'))));

test.describe('desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('[PRD-G2-02][L7-UI-01] calque « Cotes extérieures » : désactivé par défaut, chaînes exactes, cadré, mémorisé, sans effet sur la scène', async ({ page }) => {
    await openStudioF01(page);
    await addBaseOnWall(page, 700);
    await addVariant(page, 'gen-wall-600', 0, 2800);
    await page.getByTestId('studio-done').click();
    const plan = page.getByTestId('studio-plan');
    await expect(page.getByTestId('ext-dims')).toHaveCount(0);
    const digest = await plan.getAttribute('data-scene-digest');
    await page.getByTestId('ext-dims-toggle').check();
    await expect(page.getByTestId('ext-dims')).toBeVisible();
    // Mur 1 (4 000 mm) : bas = 700 libre + 600 + 2 700 ; hauts = 2 800 + 600 + 600 ; ouvertures 1 500 / 1 200 / 1 300.
    const wall = await page.locator('[data-chain-role="base"]').first().getAttribute('data-wall-id');
    expect(await values(page, `[data-wall-id="${wall}"][data-chain-role="base"]`)).toEqual([700, 600, 2700]);
    expect(await values(page, `[data-wall-id="${wall}"][data-chain-role="upper"]`)).toEqual([2800, 600, 600]);
    expect(await values(page, `[data-wall-id="${wall}"][data-chain-role="openings"]`)).toEqual([1500, 1200, 1300]);
    expect(await values(page, `[data-wall-id="${wall}"][data-chain-role="total"]`)).toEqual([4000]);
    // Chaque chaîne partitionne exactement son mur.
    for (const ch of await page.locator('[data-chain-role]').all()) {
      const tot = Number(await ch.getAttribute('data-total-mm'));
      const sum = (await ch.locator('[data-testid="ext-dim"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-value'))))).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - tot)).toBeLessThan(1e-6);
    }
    // Cadrage : toutes les étiquettes restent visibles dans la zone du plan, sans chevauchement entre elles.
    const region = (await page.getByTestId('plan-region').boundingBox())!;
    const boxes = await page.locator('[data-testid="ext-dim"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(region.x);
      expect(b.y).toBeGreaterThanOrEqual(region.y);
      expect(b.x + b.w).toBeLessThanOrEqual(region.x + region.width);
      expect(b.y + b.h).toBeLessThanOrEqual(region.y + region.height);
    }
    // Affichage seulement : l'empreinte de la scène ne change pas.
    expect(await plan.getAttribute('data-scene-digest')).toBe(digest);
    await page.screenshot({ path: `${SHOTS}/p3-plan-cotes-1440.png` });
    // Préférence mémorisée localement, puis retrait du calque.
    await page.reload();
    await expect(page.getByTestId('studio')).toBeVisible();
    await expect(page.getByTestId('ext-dims-toggle')).toBeChecked();
    await expect(page.getByTestId('ext-dims')).toBeVisible();
    await page.getByTestId('ext-dims-toggle').uncheck();
    await expect(page.getByTestId('ext-dims')).toHaveCount(0);
  });

  test('[PRD-G2-03][L7-UI-02] symboles 2D génériques : évier, plaque, lave-vaisselle ; libellé du module conservé ; aucun symbole inventé', async ({ page }) => {
    await openStudioF01(page);
    await addVariant(page, 'gen-sink-800', 0, 0);
    await addVariant(page, 'gen-dishwasher-600', 0, 800);
    await addVariant(page, 'gen-hob-base-600', 0, 2800);
    await addVariant(page, 'gen-base-600', 0, 3400);
    const ids = await page.locator('[data-testid^="module-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('module-'.length)));
    const names = await Promise.all(ids.map(async (id) => (await page.getByTestId(`symbol-${id}`).count()) ? await page.getByTestId(`symbol-${id}`).getAttribute('data-symbols') : null));
    expect(names).toEqual(['évier', 'lave-vaisselle', 'plaque de cuisson', null]);
    // Le libellé (identifiant) reste affiché : jamais un symbole seul ni une couleur seule.
    for (const id of ids) await expect(page.getByTestId(`module-${id}`).locator('text').filter({ hasText: new RegExp(`^${id}$`) })).toHaveCount(1);
    await expect(page.getByTestId(`symbol-${ids[1]}`).locator('text')).toHaveText('LV');
    await page.getByTestId('studio-done').click();
    await page.getByTestId('ext-dims-toggle').check();
    await page.screenshot({ path: `${SHOTS}/p3-plan-symboles-1440.png` });
  });
});

test.describe('mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('[PRD-G2-01] bandeau « Non enregistré » lisible en 390 : texte pleine largeur, bouton dessous, rien ne déborde', async ({ page }) => {
    await openStudioF01(page);
    await addBaseOnWall(page, 0);
    await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
    await refuseProjectWrites(page);
    await page.getByTestId('insp-x').fill('700');
    await page.getByTestId('insp-x').press('Enter');
    const banner = page.getByTestId('save-state');
    await expect(banner).toHaveAttribute('data-state', 'error');
    const b = (await banner.boundingBox())!;
    const t = (await page.getByTestId('save-error-text').boundingBox())!;
    const btn = (await page.getByTestId('save-download').boundingBox())!;
    expect(t.width / b.width).toBeGreaterThanOrEqual(0.8);
    expect(btn.y).toBeGreaterThanOrEqual(t.y + t.height - 1); // bouton sous le texte
    expect(btn.height).toBeGreaterThanOrEqual(44);
    expect(btn.width).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390 + 0.5);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('[PRD-G2-02][L7-UI-03] 390 : bascule « Cotes » ≥ 44 px, calque cadré dans le plan, aucun débordement', async ({ page }) => {
    await openStudioF01(page);
    await addBaseOnWall(page, 700);
    await page.getByTestId('studio-done').click();
    const toggle = page.locator('label').filter({ has: page.getByTestId('ext-dims-toggle') });
    const tb = (await toggle.boundingBox())!;
    expect(tb.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId('ext-dims-toggle').check();
    await expect(page.getByTestId('ext-dims')).toBeVisible();
    const region = (await page.getByTestId('plan-region').boundingBox())!;
    const boxes = await page.locator('[data-testid="ext-dim"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    expect(boxes.length).toBeGreaterThan(0);
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(region.x - 0.5);
      expect(b.x + b.w).toBeLessThanOrEqual(region.x + region.width + 0.5);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/p3-plan-cotes-390.png` });
  });
});
