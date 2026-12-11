/**
 * P3b1 — pièces paramétriques universelles en 3D : socle, façades (portes, tiroirs, coulissants, appareils), poignées,
 * gorge, plan, crédence, équipements. Captures avant / après sur le MÊME build (`?pieces3d=0` = rendu par enveloppes
 * de P3a2), 5 implantations en perspective et en élévation ; styles de poignée ; plafond d'appels de dessin.
 * Environnement : Chromium headless, WebGL logiciel (SwiftShader) : rendu réel, performances non représentatives.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { STORAGE_KEY } from './helpers';

const VIEW_KEY = 'kitchenos.studio.view3d';
const SHOTS = 'evidence/screenshots/p3b1';
mkdirSync(SHOTS, { recursive: true });
/** Plafond d'appels de dessin : double de la référence P3a2 (7 à 8, D-R11-49). */
const MAX_CALLS = 16;

interface Verif { state(): { calls: number; meshes: number; tier: number } }
const state = (page: Page) => page.evaluate(() => (window as unknown as { __kosVerif3d: Verif }).__kosVerif3d.state());

async function open3d(page: Page, fx: ImplantationId, query: string) {
  const content = implantationContent(fx, (room) => analyzeRoom(room).frames);
  const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: `p3b1-${fx}`, draft: content, revisions: [] });
  await page.addInitScript(([k, v, vk]) => { localStorage.setItem(k!, v!); localStorage.setItem(vk!, '1'); }, [STORAGE_KEY, ws, VIEW_KEY]);
  await page.goto(`/studio/?verif3d=1${query}`);
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __kosVerif3d?: unknown }).__kosVerif3d));
  return v3;
}

test.describe('P3b1 — pièces paramétriques en 3D', () => {
  test('[PRD-G4-09][PRD-G4-11][L7-3D-10] 5 implantations : pièces rendues, appels de dessin ≤ 16 ; captures avant (enveloppes) / après (pièces), perspective et élévation', async ({ browser }) => {
    test.setTimeout(240_000);
    const report: Record<string, unknown>[] = [];
    for (const fx of ['LIN', 'L', 'U', 'ILOT', 'OBL', 'STRESS100'] as const) {
      for (const [label, q] of [['avant', '&pieces3d=0'], ['apres', '']] as const) {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await ctx.newPage();
        const v3 = await open3d(page, fx, q);
        const parts = Number(await v3.getAttribute('data-parts'));
        const unknown = Number(await v3.getAttribute('data-parts-unknown'));
        await page.getByTestId('view3d-perspective').click();
        await page.waitForTimeout(600);
        const s = await state(page);
        report.push({ fixture: fx, rendu: label, parts, unknown, calls: s.calls, meshes: s.meshes });
        if (label === 'apres') expect(parts, fx).toBeGreaterThan(0);
        else expect(parts).toBe(0);
        expect(s.calls, `${fx} ${label} appels de dessin`).toBeLessThanOrEqual(MAX_CALLS);
        if (fx !== 'STRESS100') {
          await v3.screenshot({ path: `${SHOTS}/3d-${fx}-perspective-${label}.png` });
          await page.getByTestId('view3d-elevation').click();
          await page.waitForTimeout(600);
          await v3.screenshot({ path: `${SHOTS}/3d-${fx}-elevation-${label}.png` });
        }
        await ctx.close();
      }
    }
    writeFileSync('evidence/runs/p3b1-parts.json', `${JSON.stringify({ gpu: 'Chromium headless + SwiftShader', maxCalls: MAX_CALLS, rows: report }, null, 2)}\n`);
  });

  test('[PRD-G4-05][PRD-G4-12] styles de poignée (barre, bouton, profil, aucune), gorge et crédence : rendus distincts, même scène et même empreinte', async ({ browser }) => {
    test.setTimeout(120_000);
    const digests = new Set<string>();
    for (const [name, q] of [['barre', ''], ['bouton', '&poignee3d=knob'], ['profil', '&poignee3d=profile'], ['aucune', '&poignee3d=none'], ['gorge', '&gorge3d=1'], ['sans-credence', '&credence3d=0']] as const) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const v3 = await open3d(page, 'U', q);
      digests.add((await v3.getAttribute('data-scene-digest'))!);
      const style = (await v3.getAttribute('data-part-style'))!;
      expect(style.split('|')[0]).toBe({ barre: 'bar', bouton: 'knob', profil: 'profile', aucune: 'none', gorge: 'bar', 'sans-credence': 'bar' }[name]);
      // Élévation du mur 1 (évier, lave-vaisselle, meubles hauts) : façades face à l'observateur.
      await page.getByTestId('view3d-elevation').click();
      await page.waitForTimeout(600);
      expect((await state(page)).calls).toBeLessThanOrEqual(MAX_CALLS);
      await v3.screenshot({ path: `${SHOTS}/3d-U-style-${name}.png` });
      await ctx.close();
    }
    // Le style n'atteint jamais la scène canonique : une seule empreinte pour les 6 rendus.
    expect(digests.size).toBe(1);
  });

  test('[PRD-G4-03] composition non renseignée signalée en texte (jamais par la couleur seule)', async ({ page }) => {
    const v3 = await open3d(page, 'U', '');
    const n = Number(await v3.getAttribute('data-parts-unknown'));
    if (n > 0) {
      await expect(v3).toContainText('composition de façade non renseignée');
      await page.getByText(/Description textuelle de la vue 3D/).click();
      await expect(page.getByTestId('studio3d-list')).toContainText('composition de façade non renseignée');
    }
    const ctx = await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const m = await ctx.newPage();
    await open3d(m, 'L', '');
    await m.waitForTimeout(600);
    await m.screenshot({ path: `${SHOTS}/3d-L-mobile-390.png` });
    await ctx.close();
  });
});
