/**
 * P3b2a — compositions GÉNÉRIQUES de façades et système de prise, de bout en bout : inspecteur → commande →
 * modèle canonique → règles (R-LAY-013) → 2D (symbole) → 3D (pièces) → persistance ; réglage « Poignées » (gorge :
 * avertissement), URL de recette prioritaire. Captures 1440 et 390 (Chromium headless + SwiftShader, non représentatif).
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { implantationContent } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { STORAGE_KEY } from './helpers';

const VIEW_KEY = 'kitchenos.studio.view3d';
const SHOTS = 'evidence/screenshots/p3b2';
mkdirSync(SHOTS, { recursive: true });

async function openL(page: Page, query = '') {
  const content = implantationContent('L', (room) => analyzeRoom(room).frames);
  const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: 'p3b2a-L', draft: content, revisions: [] });
  // Le stockage n'est amorcé qu'une fois : un rechargement relit le brouillon enregistré par l'application.
  await page.addInitScript(([k, v, vk]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k!, v!); localStorage.setItem(vk!, '1'); sessionStorage.setItem('seeded', '1'); } }, [STORAGE_KEY, ws, VIEW_KEY]);
  await page.goto(`/studio/?verif3d=1${query}`);
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
  return { content, v3 };
}
const draftFront = (page: Page, id: string) =>
  page.evaluate(([k, mid]) => JSON.parse(localStorage.getItem(k!) ?? '{}')?.draft?.layout?.modules?.find((m: { id: string }) => m.id === mid)?.front?.composition ?? null, [STORAGE_KEY, id]);

test.describe('P3b2a — façades génériques', () => {
  test('[PRD-G5-01][PRD-G5-02][PRD-G5-03][PRD-G5-04] inspecteur « Façade » : 3 tiroirs → 3D, symbole 2D, R-LAY-013, annuler, persistance ; compatibles seulement', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { v3 } = await openL(page);
    const digest0 = await v3.getAttribute('data-scene-digest');
    const parts0 = Number(await v3.getAttribute('data-parts'));
    await expect(v3).toHaveAttribute('data-parts-generic', '0');
    await page.getByTestId('module-b1').click();
    const front = page.getByTestId('insp-front');
    await expect(front).toHaveAttribute('data-front-current', 'none');
    await expect(page.getByTestId('symbol-b1')).toHaveCount(0); // meuble bas à porte : aucun symbole supposé
    // Meuble bas 600 : les 8 compositions sont proposées, chacune ≥ 44 px.
    for (const id of ['door1', 'door2', 'drawer1_door1', 'drawer1_door2', 'pullout2', 'drawer1_pullout2', 'drawer3', 'drawer4']) {
      const box = await page.getByTestId(`front-${id}`).boundingBox();
      expect(box!.height, id).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('front-drawer3').click();
    await expect(front).toHaveAttribute('data-front-current', 'drawer3');
    await expect(page.getByTestId('front-drawer3').locator('input')).toBeChecked();
    await expect(v3).toHaveAttribute('data-parts-generic', '1');
    // 1 porte + barre (4 pièces) → 3 tiroirs + 3 barres (12 pièces).
    await expect(v3).toHaveAttribute('data-parts', String(parts0 + 8));
    expect(await v3.getAttribute('data-scene-digest')).not.toBe(digest0);
    await expect(page.getByTestId('symbol-b1')).toHaveAttribute('data-symbols', /tiroirs \(composition générique\)/);
    await expect(page.getByTestId('lay-R-LAY-013-b1')).toHaveAttribute('data-status', 'UNKNOWN');
    await expect(page.getByTestId('front-note')).toContainText('Proportions génériques (non documentées)');
    await page.getByTestId('view3d-frame').click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/facade-inspecteur-3-tiroirs-1440.png` });
    await v3.screenshot({ path: `${SHOTS}/3d-L-b1-3-tiroirs.png` });
    // Annuler : retour exact (empreinte de scène), puis rétablir.
    await page.getByTestId('studio-undo').click();
    await expect(front).toHaveAttribute('data-front-current', 'none');
    await expect(v3).toHaveAttribute('data-scene-digest', digest0!);
    await page.keyboard.press('Control+Shift+Z');
    await expect(front).toHaveAttribute('data-front-current', 'drawer3');
    // Meuble haut : portes seulement ; lave-vaisselle : verrouillé, motif lisible.
    await page.getByTestId('module-h1').click();
    await expect(page.getByTestId('front-door1')).toBeVisible();
    await expect(page.getByTestId('front-drawer3')).toHaveCount(0);
    await page.getByTestId('module-d1').focus(); // sous le meuble haut h2 en plan : sélection au clavier
    await expect(page.getByTestId('insp-front')).toHaveAttribute('data-front-locked', 'true');
    // Persistance : brouillon enregistré puis relu après rechargement.
    await expect.poll(() => draftFront(page, 'b1'), { timeout: 10_000 }).toEqual({ id: 'drawer3', source: 'user_generic' });
    await page.reload();
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-parts-generic', '1', { timeout: 30_000 });
    await page.getByTestId('module-b1').click();
    await expect(page.getByTestId('insp-front')).toHaveAttribute('data-front-current', 'drawer3');
    // « Non renseignée » : retour à la façade de la variante.
    await page.getByTestId('front-none').click();
    await expect(page.getByTestId('insp-front')).toHaveAttribute('data-front-current', 'none');
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-parts-generic', '0');
  });

  test('[PRD-G5-05][PRD-G5-04] réglage « Poignées » : système canonique → 3D ; gorge = avertissement hauteurs et R-LAY-013 ; URL de recette prioritaire', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const { content, v3 } = await openL(page);
    const digest0 = await v3.getAttribute('data-scene-digest');
    await expect(v3).toHaveAttribute('data-part-style', 'bar|-|credence');
    await page.getByTestId('drawer-tab-settings').click();
    await expect(page.getByTestId('handle-system')).toHaveAttribute('data-handle', 'none');
    await page.getByTestId('handle-knob').click();
    await expect(v3).toHaveAttribute('data-part-style', 'knob|-|credence');
    await page.getByTestId('handle-gorge').click();
    await expect(v3).toHaveAttribute('data-part-style', 'none|gorge|credence');
    await expect(page.getByTestId('handle-gorge-warning')).toContainText('Incidence possible sur les hauteurs');
    await expect(page.getByTestId(`lay-R-LAY-013-${content.room.id}`)).toHaveAttribute('data-status', 'UNKNOWN');
    expect(await v3.getAttribute('data-scene-digest')).not.toBe(digest0);
    // Élévation du mur 6 (angle, évier, lave-vaisselle, meuble bas b1, meubles hauts) : gorge sous plan visible.
    await page.getByTestId('view3d-elevation').click();
    await page.getByTestId('view3d-wall').selectOption({ label: 'Mur 6' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/poignees-gorge-1440.png` });
    await v3.screenshot({ path: `${SHOTS}/3d-L-elevation-gorge.png` });
    await page.getByTestId('handle-push').click();
    await expect(v3).toHaveAttribute('data-part-style', 'none|-|credence');
    await page.getByTestId('handle-none').click();
    await expect(v3).toHaveAttribute('data-part-style', 'bar|-|credence');
    await expect(v3).toHaveAttribute('data-scene-digest', digest0!);
  });

  test('[PRD-G5-05] URL de recette ?poignee3d= prioritaire sur le système choisi', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { v3 } = await openL(page, '&poignee3d=profile');
    await page.getByTestId('drawer-tab-settings').click();
    await page.getByTestId('handle-gorge').click();
    await expect(v3).toHaveAttribute('data-part-style', 'profile|gorge|credence');
  });
});

test.describe('P3b2a — mobile 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  test('[PRD-G5-01][PRD-G5-03] inspecteur « Façade » en 390 : pictogrammes ≥ 44 px, aucun débordement horizontal', async ({ page }) => {
    test.setTimeout(90_000);
    const content = implantationContent('L', (room) => analyzeRoom(room).frames);
    const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: 'p3b2a-L-390', draft: content, revisions: [] });
    await page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [STORAGE_KEY, ws]);
    await page.goto('/studio/');
    await expect(page.getByTestId('studio')).toBeVisible();
    await page.getByTestId('module-b1').tap();
    const front = page.getByTestId('insp-front');
    await front.scrollIntoViewIfNeeded();
    await page.getByTestId('front-drawer1_pullout2').tap();
    await expect(front).toHaveAttribute('data-front-current', 'drawer1_pullout2');
    for (const el of await front.locator('label').all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await front.screenshot({ path: `${SHOTS}/facade-inspecteur-390.png` });
    await page.screenshot({ path: `${SHOTS}/facade-studio-390.png` });
  });
});
