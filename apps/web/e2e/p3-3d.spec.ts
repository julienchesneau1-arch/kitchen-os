/**
 * P3a2 — vue 3D fidèle : passe d'identifiants (IoU 3D ↔ emprise 2D), synchronisation de sélection, caméras conservées,
 * clavier, perte de contexte, repli sans WebGL, captures des implantations.
 * Environnement : Chromium headless, WebGL logiciel (SwiftShader) : rendu réel, performances non représentatives.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene } from '@kitchenos/layout';
import { pointInPolygon } from '@kitchenos/geometry';
import { STORAGE_KEY } from './helpers';

const VIEW_KEY = 'kitchenos.studio.view3d';
// Captures vivantes (régénérées à chaque recette) ; celles de P3a2 restent figées dans `evidence/screenshots/p3a2/` (e69a5bb).
const SHOTS = 'evidence/screenshots/p3';
mkdirSync(SHOTS, { recursive: true });

type Region = { minX: number; minY: number; maxX: number; maxY: number };
interface Verif {
  mask(id: string, region: Region, mmPerPx: number): { w: number; h: number; bits: string; triangles: number };
  project(id: string): { x: number; y: number } | null;
  state(): { preset: string; projection: string; position: [number, number, number]; tier: number; lost: boolean; calls: number; meshes: number; outline: boolean; hidden: string[] };
}
const mask = (page: Page, id: string, region: Region, mm: number) => page.evaluate(([i, r, k]) => (window as unknown as { __kosVerif3d: Verif }).__kosVerif3d.mask(i, r, k), [id, region, mm] as const);
const project = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __kosVerif3d: Verif }).__kosVerif3d.project(i), id);
const state = (page: Page) => page.evaluate(() => (window as unknown as { __kosVerif3d: Verif }).__kosVerif3d.state());

async function seed(page: Page, fx: ImplantationId, view3d = true) {
  const content = implantationContent(fx, (room) => analyzeRoom(room).frames);
  const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: `p3a2-${fx}`, draft: content, revisions: [] });
  await page.addInitScript(([k, v, vk, on]) => {
    if (!sessionStorage.getItem('p3a2-seeded')) { localStorage.setItem(k!, v!); localStorage.setItem(vk!, on!); sessionStorage.setItem('p3a2-seeded', '1'); }
  }, [STORAGE_KEY, ws, VIEW_KEY, view3d ? '1' : '0']);
  return content;
}

async function open3d(page: Page, fx: ImplantationId, query = '?verif3d=1') {
  const content = await seed(page, fx);
  await page.goto(`/studio/${query}`);
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
  await page.waitForFunction(() => Boolean((window as unknown as { __kosVerif3d?: unknown }).__kosVerif3d));
  return { content, v3 };
}

/** Part de pixels différents du coin dans la capture de l'élément (image réellement affichée). */
async function painted(page: Page): Promise<number> {
  const b64 = (await page.getByTestId('studio3d-canvas').screenshot()).toString('base64');
  return page.evaluate((src) => new Promise<number>((res) => {
    const img = new Image();
    img.onload = () => {
      const k = document.createElement('canvas');
      k.width = 160; k.height = Math.max(1, Math.round((160 * img.height) / img.width));
      const g = k.getContext('2d')!;
      g.drawImage(img, 0, 0, k.width, k.height);
      const d = g.getImageData(0, 0, k.width, k.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - d[0]!) + Math.abs(d[i + 1]! - d[1]!) + Math.abs(d[i + 2]! - d[2]!) > 24) n++;
      res(n / (d.length / 4));
    };
    img.src = `data:image/png;base64,${src}`;
  }), b64);
}

test.describe('P3a2 vue 3D', () => {
  test('[PRD-G3-01][L7-3D-03][L3-3D-01][T09][V6-T05] passe d’identifiants : chaque volume 3D rendu de dessus = emprise 2D (IoU ≥ 0,99 à 5 mm/px), 5 implantations', async ({ browser }) => {
    test.setTimeout(180_000);
    const MM = 5;
    const report: Record<string, unknown>[] = [];
    for (const fx of ['LIN', 'L', 'U', 'ILOT', 'OBL'] as const) {
      // Contexte neuf par implantation : aucune donnée d'une implantation précédente.
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const { content } = await open3d(page, fx);
      const scene = buildScene(content, analyzeRoom(content.room));
      for (const m of scene.modules) {
        const xs = m.footprint.map((p) => p.x);
        const ys = m.footprint.map((p) => p.y);
        const region = { minX: Math.floor((Math.min(...xs) - 20) / MM) * MM, minY: Math.floor((Math.min(...ys) - 20) / MM) * MM, maxX: Math.ceil((Math.max(...xs) + 20) / MM) * MM, maxY: Math.ceil((Math.max(...ys) + 20) / MM) * MM };
        const r = await mask(page, m.id, region, MM);
        const bits = Buffer.from(r.bits, 'base64');
        let inter = 0, uni = 0, area3d = 0, area2d = 0;
        for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
          const a = bits[j * r.w + i] === 1;
          const b = pointInPolygon({ x: region.minX + (i + 0.5) * MM, y: region.minY + (j + 0.5) * MM }, m.footprint);
          if (a) area3d++;
          if (b) area2d++;
          if (a && b) inter++;
          if (a || b) uni++;
        }
        const iou = uni ? inter / uni : 0;
        report.push({ fixture: fx, module: m.id, px3d: area3d, px2d: area2d, iou: Math.round(iou * 1e5) / 1e5, triangles: r.triangles });
        expect(r.triangles, `${fx} ${m.id} : volume absent`).toBeGreaterThan(0);
        expect(iou, `${fx} ${m.id} IoU`).toBeGreaterThanOrEqual(0.99);
      }
      await ctx.close();
    }
    writeFileSync('evidence/runs/p3a2-iou.json', `${JSON.stringify({ mmPerPx: MM, threshold: 0.99, gpu: 'Chromium headless + SwiftShader', modules: report }, null, 2)}\n`);
  });

  test('[L7-3D-04][V9-S10] sélection synchronisée 2D ↔ 3D, contour en 3D ; point de vue et sélection conservés à la bascule ; clavier', async ({ page }) => {
    const { content, v3 } = await open3d(page, 'L');
    const scene = buildScene(content, analyzeRoom(content.room));
    // Clic 3D sur le dessus du module le plus haut (visible depuis la maison de poupée) → sélection 2D.
    const top = [...scene.modules].sort((a, b) => b.zMax - a.zMax)[0]!;
    const pt = await project(page, top.id);
    expect(pt).not.toBeNull();
    await page.mouse.click(pt!.x, pt!.y);
    await expect(page.getByTestId(`module-${top.id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('studio3d-list').locator('li[data-selected="true"]')).toContainText(top.id);
    expect((await state(page)).outline).toBe(true);
    // Sélection 2D (clavier : focus) → contour 3D sur l'autre module.
    const other = scene.modules.find((m) => m.id !== top.id)!;
    await page.getByTestId(`module-${other.id}`).focus();
    await expect(page.getByTestId('studio3d-list').locator('li[data-selected="true"]')).toContainText(other.id);
    expect((await state(page)).outline).toBe(true);
    // Préréglage « Dessus », puis masquer/afficher la 3D : même point de vue, même sélection.
    await page.getByTestId('view3d-top').click();
    await expect(v3).toHaveAttribute('data-preset', 'top');
    await page.waitForTimeout(400);
    const before = await state(page);
    expect(before.projection).toBe('orthographic');
    expect(before.hidden).toEqual([]);
    await page.getByTestId('toggle-3d').click();
    await expect(page.getByTestId('studio3d')).toHaveCount(0);
    await page.getByTestId('toggle-3d').click();
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-preset', 'top');
    await page.waitForFunction(() => Boolean((window as unknown as { __kosVerif3d?: unknown }).__kosVerif3d));
    const after = await state(page);
    expect(after.position.map((x) => Math.round(x * 1e4))).toEqual(before.position.map((x) => Math.round(x * 1e4)));
    await expect(page.getByTestId(`module-${other.id}`)).toHaveAttribute('aria-pressed', 'true');
    // Clavier : maison de poupée, flèche gauche → la caméra tourne ; murs face caméra masqués.
    await page.getByTestId('view3d-dollhouse').click();
    await page.waitForTimeout(400);
    const d0 = await state(page);
    expect(d0.hidden.length).toBeGreaterThan(0);
    await page.getByRole('group', { name: /Vue 3D : flèches/ }).focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(300);
    const d1 = await state(page);
    expect(d1.position).not.toEqual(d0.position);
    // Élévation : un seul mur affiché, choisi dans la liste.
    await page.getByTestId('view3d-elevation').click();
    await expect(page.getByTestId('view3d-wall')).toBeVisible();
    const walls = await page.getByTestId('view3d-wall').locator('option').count();
    await page.waitForTimeout(400);
    expect((await state(page)).hidden).toHaveLength(walls - 1);
    // Cibles tactiles ≥ 44 px pour toutes les commandes de vue.
    for (const b of await page.getByTestId('view3d-presets').locator('button, select').all()) {
      const box = (await b.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });

  test('[V9-S10][V11-UX07] perte du contexte WebGL : message, projet intact, reprise automatique ; sans WebGL : axonométrie SVG + description', async ({ page, browser }) => {
    const { v3 } = await open3d(page, 'U');
    const digest0 = await v3.getAttribute('data-scene-digest');
    const stored0 = await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);
    const lost = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="studio3d-canvas"]') as HTMLCanvasElement;
      const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext;
      const ext = gl.getExtension('WEBGL_lose_context');
      (window as unknown as { __lose: unknown }).__lose = ext;
      ext?.loseContext();
      return Boolean(ext);
    });
    expect(lost).toBe(true);
    await expect(page.getByTestId('studio3d-lost')).toHaveText(/Vue 3D interrompue — votre projet est intact/);
    await expect(v3).toHaveAttribute('data-context', 'lost');
    // Pendant l'interruption : canevas masqué, axonométrie SVG de la même géométrie à sa place (la cuisine reste visible).
    await expect(page.getByTestId('studio3d-canvas')).toBeHidden();
    await expect(page.getByTestId('studio3d-axo')).toBeVisible();
    expect(await page.getByTestId('studio3d-axo').locator('polygon[data-owner]').count()).toBeGreaterThan(0);
    await page.getByTestId('studio3d').screenshot({ path: `${SHOTS}/3d-U-contexte-perdu.png` });
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBe(stored0);
    await page.evaluate(() => (window as unknown as { __lose: { restoreContext(): void } }).__lose.restoreContext());
    await expect(v3).toHaveAttribute('data-context', 'ok', { timeout: 10_000 });
    await expect(page.getByTestId('studio3d-lost')).toHaveCount(0);
    await expect(page.getByTestId('studio3d-axo')).toHaveCount(0);
    await page.getByTestId('view3d-perspective').click();
    await page.waitForTimeout(600);
    expect((await state(page)).calls).toBeGreaterThan(0);
    expect(await painted(page)).toBeGreaterThan(0.05);
    expect(await v3.getAttribute('data-scene-digest')).toBe(digest0);
    expect(await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)).toBe(stored0);

    // Sans WebGL : getContext neutralisé avant le chargement.
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx.newPage();
    await p2.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return /webgl/i.test(id) ? null : (orig as (...a: unknown[]) => unknown).call(this, id, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    const content = await seed(p2, 'L');
    await p2.goto('/studio/');
    await expect(p2.getByTestId('studio3d')).toHaveAttribute('data-render', 'fallback', { timeout: 30_000 });
    await expect(p2.getByTestId('studio3d-fallback')).toContainText('WebGL indisponible');
    const axo = p2.getByTestId('studio3d-axo');
    await expect(axo).toHaveAttribute('data-angle', '0');
    for (const m of content.layout.modules) expect(await axo.locator(`polygon[data-owner="${m.id}"]`).count()).toBeGreaterThan(0);
    await expect(p2.getByTestId('studio3d-list').locator('li')).toHaveCount(content.layout.modules.length);
    await axo.screenshot({ path: `${SHOTS}/3d-L-sans-webgl-axo.png` });
    await p2.getByTestId('axo-right').click();
    await expect(axo).toHaveAttribute('data-angle', '1');
    await expect(p2.getByTestId('studio3d-canvas')).toHaveCount(0);
    await ctx.close();
  });

  test('[L7-3D-09] captures réelles : 6 implantations (maison de poupée), U sous 4 points de vue, mobile 390', async ({ browser }) => {
    test.setTimeout(180_000);
    for (const fx of ['LIN', 'L', 'U', 'ILOT', 'OBL', 'STRESS100'] as const) {
      const ctx0 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx0.newPage();
      const { v3, content } = await open3d(page, fx);
      // La vue affiche bien CETTE implantation (mêmes modules que la fixture).
      expect((JSON.parse((await v3.getAttribute('data-meshes'))!) as { id: string }[]).map((x) => x.id)).toEqual(content.layout.modules.map((x) => x.id));
      await page.waitForTimeout(500);
      expect(await painted(page)).toBeGreaterThan(0.05);
      if (fx === 'L') {
        // Mur rentrant (normale extérieure +y, au milieu de la pièce) : masqué, il cacherait le bras de la pièce.
        const sc = buildScene(content, analyzeRoom(content.room));
        const ys = sc.walls.flatMap((w) => [w.a.y, w.b.y]);
        const yMax = Math.max(...ys);
        const reflex = sc.walls.find((w) => Math.abs(w.a.y - w.b.y) < 1e-6 && w.a.y > 0 && w.a.y < yMax)!;
        expect(reflex).toBeDefined();
        expect((await v3.getAttribute('data-hidden-walls'))!.split(',')).toContain(reflex.id);
      }
      await v3.screenshot({ path: `${SHOTS}/3d-${fx}-maison.png` });
      if (fx === 'U') {
        for (const p of ['perspective', 'top', 'elevation'] as const) {
          await page.getByTestId(`view3d-${p}`).click();
          await page.waitForTimeout(600);
          await v3.screenshot({ path: `${SHOTS}/3d-U-${p}.png` });
        }
      }
      await ctx0.close();
    }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const m = await ctx.newPage();
    await seed(m, 'LIN');
    await m.goto('/studio/');
    await expect(m.getByTestId('studio3d')).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
    await m.waitForTimeout(600);
    // Écran étroit : la 3D occupe toute la zone de travail (le plan ne la recouvre plus), canevas exploitable.
    await expect(m.getByTestId('plan-region')).toBeHidden();
    // Hauteur de canevas réellement visible dans la zone de travail (tiroir ouvert par défaut) : ≥ 180 px.
    const cv = (await m.getByTestId('studio3d-canvas').boundingBox())!;
    const ws = (await m.getByTestId('studio-workspace').boundingBox())!;
    expect(Math.min(cv.y + cv.height, ws.y + ws.height) - Math.max(cv.y, ws.y)).toBeGreaterThanOrEqual(180);
    await m.screenshot({ path: `${SHOTS}/3d-LIN-mobile-390.png` });
    for (const b of await m.getByTestId('view3d-presets').locator('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // « Plan 2D » ramène au plan ; sélection conservée dans les deux sens.
    const back = m.getByTestId('view3d-plan');
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(m.getByTestId('studio3d')).toHaveCount(0);
    await expect(m.getByTestId('plan-region')).toBeVisible();
    const first = (await m.locator('[data-testid^="module-"]').first().getAttribute('data-testid'))!.slice('module-'.length);
    await m.getByTestId(`module-${first}`).focus();
    await m.getByTestId('toggle-3d').click();
    await expect(m.getByTestId('studio3d')).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
    await expect(m.getByTestId('studio3d-list').locator('li[data-selected="true"]')).toContainText(first);
    await m.getByTestId('view3d-plan').click();
    await expect(m.getByTestId(`module-${first}`)).toHaveAttribute('aria-pressed', 'true');
    await ctx.close();
  });
});
