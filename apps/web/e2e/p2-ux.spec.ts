/**
 * Passe P2b — ergonomie « Maison vivante » du Studio, mesurée dans Chromium réel (CHARTE.md, plan du 11/12).
 * Données fictives (F01) ; aucun réseau hors 127.0.0.1 ; aucun modèle de langage.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addBaseOnWall, freshRoom, loadFixture, openStudioF01, STORAGE_KEY } from './helpers';

const plan = (page: Page) => page.getByTestId('plan-region');
const zoom = async (page: Page) => Number(await page.getByTestId('studio-plan').getAttribute('data-zoom'));

test.describe('desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('[L6-UX-01][V11-UX02] le plan occupe au moins 70 % de la largeur utile, panneau ouvert ou replié', async ({ page }) => {
    await openStudioF01(page);
    const vw = page.viewportSize()!.width;
    const open = (await plan(page).boundingBox())!;
    expect(open.width / vw).toBeGreaterThanOrEqual(0.7);
    await page.getByTestId('panel-toggle').click();
    await expect(page.getByTestId('studio-drawer')).toHaveAttribute('data-open', 'false');
    const closed = (await plan(page).boundingBox())!;
    expect(closed.width).toBeGreaterThan(open.width);
    expect(closed.width / vw).toBeGreaterThanOrEqual(0.9);
  });

  test('[L6-UX-05][V11-UX02] panneau replié : état mémorisé après rechargement, puis déplié de nouveau', async ({ page }) => {
    await openStudioF01(page);
    const drawer = page.getByTestId('studio-drawer');
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await page.getByTestId('panel-toggle').click();
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('palette')).toBeHidden();
    await page.reload();
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await page.getByTestId('panel-toggle').click();
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await page.reload();
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await expect(page.getByTestId('palette')).toBeVisible();
  });

  test('[L6-UX-04][PRD-UX-02] conflit signalé par icône ET texte, jamais par la couleur seule', async ({ page }) => {
    await openStudioF01(page);
    await addBaseOnWall(page, 0);
    await addBaseOnWall(page, 300);
    await expect(page.getByTestId('module-mod-2')).toHaveAttribute('data-status', 'FAIL');
    // Marque graphique distincte (forme + glyphe), pas seulement un remplissage.
    const mark = page.getByTestId('conflict-mark-mod-2');
    await expect(mark).toBeVisible();
    await expect(mark).toContainText('!');
    // Meuble ajouté = sélectionné : le compteur reste visible dans l'en-tête des propriétés, mot affiché.
    const count = page.getByTestId('checks-count');
    await expect(page.getByTestId('inspector')).toBeVisible();
    await expect(count).toBeVisible();
    await expect(count).toHaveText(/^\d+ conflits?$/);
    await expect(page.getByTestId('inspector').getByText('Conflit', { exact: true }).first()).toBeVisible();
    // Sélection terminée : compteur dans l'onglet Contrôles (icône + nombre ; mot pour les lecteurs d'écran).
    await page.getByTestId('studio-done').click();
    await expect(count).toBeVisible();
    await expect(count).toContainText('conflit');
    // Texte « Conflit » lisible dans l'onglet Contrôles.
    await page.getByTestId('drawer-tab-checks').click();
    await expect(page.getByTestId('studio-drawer').getByText('Conflit', { exact: true }).first()).toBeVisible();
  });

  test('[L6-UX-07] zoom : boutons, clavier, ajustement ; le contenu reste à l’échelle', async ({ page }) => {
    await openStudioF01(page);
    expect(await zoom(page)).toBe(1);
    await page.getByTestId('zoom-in').click();
    const z1 = await zoom(page);
    expect(z1).toBeGreaterThan(1);
    await expect(page.getByTestId('zoom-level')).toHaveText(`${Math.round(z1 * 100)} %`);
    await page.getByTestId('zoom-out').click();
    await page.getByTestId('zoom-out').click();
    expect(await zoom(page)).toBeLessThan(1);
    await page.getByTestId('zoom-fit').click();
    expect(await zoom(page)).toBe(1);
    // Clavier : « + » sur le plan focalisé.
    await page.getByTestId('studio-plan').focus();
    await page.keyboard.press('+');
    expect(await zoom(page)).toBeGreaterThan(1);
    await page.keyboard.press('0');
    expect(await zoom(page)).toBe(1);
  });

  test('[L6-UX-03][PRD-UX-02] reduced-motion : durées de transition calculées à 0', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openStudioF01(page);
    const dur = () => page.getByTestId('studio-undo').evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(await dur()).not.toBe('0s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await dur()).toBe('0s');
  });
});

test.describe('mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });

  test('[L6-UX-02][PRD-UX-02][V7-17] cibles tactiles du Studio ≥ 44 px (bandeau, étapes, plan, panneau ; ajout puis propriétés)', async ({ page }) => {
    await openStudioF01(page);
    const undersized = () => page.evaluate(() => {
      const roots = ['studio-header', 'studio-steps', 'plan-region', 'studio-drawer']
        .map((id) => document.querySelector(`[data-testid="${id}"]`)).filter((e): e is Element => e !== null);
      const out: string[] = [];
      for (const root of roots) {
        for (const el of root.querySelectorAll<HTMLElement>('button, a[href], summary, select, input, [role="tab"]')) {
          if (!el.checkVisibility()) continue;
          // Une case à cocher dans un libellé cliquable : la cible est le libellé.
          const target = el instanceof HTMLInputElement && el.type === 'checkbox' && el.closest('label') ? el.closest('label')! : el;
          const r = target.getBoundingClientRect();
          if (r.height < 44 || r.width < 44) out.push(`${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 20)}] ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
      }
      return out;
    });
    expect(await undersized()).toEqual([]);
    // Contexte « propriétés du meuble » (cotes, variante, position, rotation).
    await addBaseOnWall(page, 0);
    await expect(page.getByTestId('inspector')).toBeVisible();
    expect(await undersized()).toEqual([]);
  });

  test('[L6-UX-08][V11-UX02] un seul menu : le panneau est en bas, le plan au-dessus, sans débordement horizontal', async ({ page }) => {
    await openStudioF01(page);
    const p = (await plan(page).boundingBox())!;
    const d = (await page.getByTestId('studio-drawer').boundingBox())!;
    expect(d.y).toBeGreaterThanOrEqual(p.y + p.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByRole('navigation')).toHaveCount(1);
  });
});

test('[L6-SAVE-02][V7-14] relevé : un rechargement immédiat après modification ne perd rien (écriture à pagehide)', async ({ page }) => {
  await freshRoom(page);
  await loadFixture(page, 'F01_RECT');
  // Aucun délai : le rechargement intervient avant la fin de l'autosauvegarde différée (300 ms).
  await page.reload();
  await expect(page.getByTestId('status')).toContainText('Projet repris');
  const walls = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.draft?.room?.walls?.length ?? 0, STORAGE_KEY);
  expect(walls).toBeGreaterThan(0);
  await expect(page.getByTestId('wall-length-1')).not.toHaveValue('');
});
