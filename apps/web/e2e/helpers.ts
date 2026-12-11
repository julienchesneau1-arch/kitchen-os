/** Outils E2E partagés. Aucun accès réseau hors 127.0.0.1. */
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

export const STORAGE_KEY = 'kitchenos.l1.workspace';
export const SHOTS = 'evidence/screenshots';
mkdirSync(SHOTS, { recursive: true });

/** Ouvre le relevé sur un stockage local vierge. */
export async function freshRoom(page: Page): Promise<void> {
  // L'accueil ne fait que lire le stockage : on l'efface là, avant que l'éditeur ne s'ouvre.
  await page.goto('/');
  await page.evaluate((k) => window.localStorage.removeItem(k), STORAGE_KEY);
  await page.goto('/room/');
  await expect(page.getByTestId('status')).toContainText('Nouveau projet local créé');
}

/** Remplit le rectangle 4000 × 3000 du gabarit par défaut (4 murs, angles 90° présumés). */
export async function fillRectangle(page: Page): Promise<void> {
  for (const [i, v] of [4000, 3000, 4000, 3000].entries()) await page.getByTestId(`wall-length-${i + 1}`).fill(String(v));
}

export async function loadFixture(page: Page, key: string): Promise<void> {
  await page.getByLabel('Charger un exemple fictif').selectOption(key);
  await expect(page.getByTestId('status')).toContainText(`Exemple fictif ${key} chargé`);
}

/** Studio : revient au tiroir « Ajouter » (termine d'abord l'édition du module sélectionné, s'il y en a un). */
export async function studioAddTab(page: Page): Promise<void> {
  const done = page.getByTestId('studio-done');
  if (await done.isVisible()) await done.click();
  await page.getByTestId('drawer-tab-add').click();
  await expect(page.getByTestId('palette')).toBeVisible();
}

/** Relevé F01 chargé puis navigation directe vers le Studio (attend l'écriture réelle du brouillon). */
export async function openStudioF01(page: Page): Promise<void> {
  await freshRoom(page);
  await loadFixture(page, 'F01_RECT');
  await page.waitForFunction((k) => JSON.stringify(JSON.parse(localStorage.getItem(k) ?? '{}')?.draft?.room?.walls ?? []).includes('4000'), STORAGE_KEY);
  await page.goto('/studio/');
  await expect(page.getByTestId('studio')).toBeVisible();
}

/** Studio : ajoute un meuble bas 60 cm contre le mur 1 à `offset` mm. */
export async function addBaseOnWall(page: Page, offset: number): Promise<void> {
  await studioAddTab(page);
  await page.getByTestId('palette-variant').selectOption('gen-base-600');
  await page.getByTestId('palette-wall').selectOption('0');
  await page.getByTestId('palette-offset').fill(String(offset));
  await page.getByTestId('palette-add').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
}

/** Studio : ouvre l'onglet « Projet » du panneau (export W0, historique, synchronisation). */
export async function studioProjectTab(page: Page): Promise<void> {
  const done = page.getByTestId('studio-done');
  if (await done.isVisible()) await done.click();
  await page.getByTestId('drawer-tab-settings').click();
  await expect(page.getByTestId('settings')).toBeVisible();
}
