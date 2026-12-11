/**
 * Passe P2b — captures réelles de l'application (Chromium headless), 3 viewports × 8 états.
 * Sortie : evidence/screenshots/p2/<phase>/<viewport>-<état>.jpg (phase = KOS_CAPTURE_PHASE, « apres » par défaut).
 * Les captures « avant » ont été prises une fois sur main 6d93265, avant toute modification visuelle.
 * Données fictives (F01) ; aucun réseau hors 127.0.0.1. Sélecteurs limités aux testids stables avant/après.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { addBaseOnWall, openStudioF01, STORAGE_KEY, studioAddTab } from './helpers';

const PHASE = process.env.KOS_CAPTURE_PHASE === 'avant' ? 'avant' : 'apres';
const DIR = `evidence/screenshots/p2/${PHASE}`;
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop-1440', viewport: { width: 1440, height: 900 }, mobile: false },
  { name: 'tablette-1024', viewport: { width: 1024, height: 768 }, mobile: false },
  { name: 'mobile-390', viewport: { width: 390, height: 844 }, mobile: true },
] as const;

const shot = (page: Page, vp: string, state: string) =>
  page.screenshot({ path: `${DIR}/${vp}-${state}.jpg`, type: 'jpeg', quality: 80 });

for (const vp of VIEWPORTS) {
  test.describe(`captures ${vp.name}`, () => {
    test.use({ viewport: vp.viewport, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile });

    test(`[L6-CAP-01] ${vp.name} : accueil, studio vide, catalogue, sélection, conflit, sauvegarde, erreur, clavier`, async ({ page }) => {
      await page.goto('/');
      await shot(page, vp.name, '0-accueil');

      await openStudioF01(page);
      await shot(page, vp.name, '1-studio-vide');

      await studioAddTab(page);
      await page.getByTestId('palette-variant').selectOption('gen-base-600');
      await page.getByTestId('palette').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '2-catalogue');

      await addBaseOnWall(page, 0);
      await page.getByTestId('module-mod-1').click();
      await expect(page.getByTestId('inspector')).toBeVisible();
      await page.getByTestId('studio-plan').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '3-selection');

      await addBaseOnWall(page, 300);
      await expect(page.getByTestId('module-mod-2')).toHaveAttribute('data-status', 'FAIL');
      await page.getByTestId('studio-plan').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '4-conflit');

      await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
      await page.getByTestId('save-state').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '5-sauvegarde');

      // Écriture refusée par le navigateur (quota simulé), clé du projet uniquement.
      await page.evaluate((k) => {
        const orig = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, v: string) {
          if (key === k) throw new DOMException('quota dépassé (simulé)', 'QuotaExceededError');
          return orig.call(this, key, v);
        };
      }, STORAGE_KEY);
      await page.getByTestId('module-mod-2').click();
      await page.getByTestId('insp-x').fill('900');
      await page.getByTestId('insp-x').press('Enter');
      await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'error');
      await page.getByTestId('save-state').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '6-erreur');

      // Clavier : focus sur le module 1, déplacement à la flèche, focus visible.
      await page.getByTestId('module-mod-1').focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('studio-message')).toHaveText('Déplacement : fait.');
      await page.getByTestId('module-mod-1').scrollIntoViewIfNeeded();
      await shot(page, vp.name, '7-clavier');
    });
  });
}
