/**
 * P3b2b — écran « Matières » de bout en bout : point de départ, lumière, surfaces par groupe et par meuble, finition,
 * veinage, variantes → `content.presentation` → 3D (aspects, textures, ambiance) → persistance → inspecteur du Studio ;
 * géométrie jamais touchée (empreinte de scène identique). Cache GPU sans fuite après bascules répétées.
 * Captures 1440 et 390 (Chromium headless + SwiftShader : émulation, non représentatif du rendu réel).
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import type { Presentation } from '@kitchenos/domain';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { PRESETS } from '@kitchenos/materials';
import { STORAGE_KEY } from './helpers';

const SHOTS = 'evidence/screenshots/p3b2';
mkdirSync(SHOTS, { recursive: true });

async function openMaterials(page: Page, id: ImplantationId, presentation?: Presentation, query = '') {
  const c = implantationContent(id, (room) => analyzeRoom(room).frames);
  const content = presentation ? { ...c, presentation } : c;
  const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: `p3b2b-${id}`, draft: content, revisions: [] });
  await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k!, v!); sessionStorage.setItem('seeded', '1'); } }, [STORAGE_KEY, ws]);
  await page.goto(`/matieres/?verif3d=1${query}`);
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', 'webgl', { timeout: 30_000 });
  return v3;
}
const draftPres = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.draft?.presentation ?? null, STORAGE_KEY);
// Le signal « textures prêtes » (attribut React) peut précéder d'une image le rendu qui envoie la dernière texture au GPU :
// on attend deux images avant chaque relevé des compteurs GPU (course mesurée : 13 puis 14 à l'image suivante, EV-R11-P3B2B-14).
// Une fuite reste visible : le compte excédentaire ne redescend pas.
const afterFrame = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const state = (page: Page) => page.evaluate(() => (window as unknown as { __kosVerif3d: { state(): { textures: number; geometries: number; sceneGeometries: number; hidden: string[]; cache: { textures: number; materials: number; wanted: number; ready: number; errors: number } } } }).__kosVerif3d.state());

test.describe('P3b2b — écran Matières', () => {
  test('[PRD-G5-06][PRD-G5-07][PRD-G5-08][PRD-G5-09][PRD-G5-10][PRD-G5-13][PRD-PAR-E][PRD-S06] point de départ, lumière, groupe, meuble, finition, veinage, variantes ; géométrie intacte ; persistance ; inspecteur', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const v3 = await openMaterials(page, 'ILOT');
    const digest0 = await v3.getAttribute('data-scene-digest');
    expect(digest0).toMatch(/^sha256:[0-9a-f]{64}$/);
    await expect(v3).toHaveAttribute('data-light', 'neutral');
    await expect(v3).toHaveAttribute('data-looks', '0');
    await expect(page.getByTestId('studio-steps').getByRole('link', { name: /Matières/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('mat-note')).toHaveText('Couleurs et aspects indicatifs : la finition réelle se choisit avec votre concepteur.');

    // Point de départ « Îlot contrasté » : aspects chargés progressivement, lumière du jour par défaut.
    await page.getByTestId('mat-preset-ilot-contraste').click();
    await expect(v3).toHaveAttribute('data-light', 'day');
    await expect(v3).not.toHaveAttribute('data-looks', '0');
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    expect(await v3.getAttribute('data-scene-digest')).toBe(digest0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/matieres-ilot-contraste-1440.png` });

    // Lumière : radios natives, ambiance appliquée à la 3D.
    for (const m of ['golden', 'evening', 'day'] as const) {
      await page.getByTestId(`mat-light-${m}`).click();
      await expect(v3).toHaveAttribute('data-light', m);
      await expect(page.getByTestId(`mat-light-${m}`).locator('input')).toBeChecked();
    }

    // Façades du groupe « Bas » : aspect sauge satiné ; le groupe Îlot garde son noyer.
    await page.getByTestId('mat-surface-fronts').click();
    await page.getByTestId('mat-scope-base').click();
    await page.getByTestId('mat-swatch-uni-sauge').click();
    await expect(page.getByTestId('mat-swatches')).toHaveAttribute('data-checked', 'uni-sauge');
    await page.getByTestId('mat-finish-gloss').click();
    await expect(page.getByTestId('mat-finish')).toHaveAttribute('data-current', 'gloss');
    await expect(page.getByTestId('mat-current')).toContainText('Aspect uni sauge');
    await expect(page.getByTestId('mat-current')).toHaveAttribute('data-from', 'group');
    // Un aspect sans veinage n'affiche pas le réglage de veinage ; un bois l'affiche.
    await expect(page.getByTestId('mat-grain')).toHaveCount(0);

    // Ce meuble (alternative clavier au clic 3D) : noyer à veinage horizontal, puis retour au groupe.
    await page.getByTestId('mat-module').selectOption('b1');
    await expect(page.getByTestId('mat-scope-module').locator('input')).toBeChecked();
    await expect(page.getByTestId('mat-current')).toHaveAttribute('data-from', 'group');
    await page.getByTestId('mat-swatch-noyer').click();
    await expect(page.getByTestId('mat-current')).toHaveAttribute('data-from', 'module');
    await page.getByTestId('mat-grain-horizontal').click();
    await expect(page.getByTestId('mat-grain')).toHaveAttribute('data-current', 'horizontal');
    await expect(page.getByTestId('materials')).toHaveAttribute('data-scope', 'module:b1');
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await page.screenshot({ path: `${SHOTS}/matieres-meuble-noyer-1440.png` });
    // Annuler / rétablir (Ctrl+Z) : veinage revenu, puis rétabli.
    await page.keyboard.press('Control+Z');
    await expect(page.getByTestId('mat-grain')).toHaveAttribute('data-current', 'vertical');
    await page.keyboard.press('Control+Shift+Z');
    await expect(page.getByTestId('mat-grain')).toHaveAttribute('data-current', 'horizontal');
    await page.getByTestId('mat-swatch-none').click();
    await expect(page.getByTestId('mat-current')).toHaveAttribute('data-from', 'group');

    // Clic en 3D sur un meuble : même sélection que le sélecteur.
    await page.getByTestId('mat-module').selectOption('');
    const at = await page.evaluate(() => (window as unknown as { __kosVerif3d: { project(id: string): { x: number; y: number } | null } }).__kosVerif3d.project('i1'));
    await page.mouse.click(at!.x, at!.y);
    await expect(page.getByTestId('mat-module')).toHaveValue('i1');

    // Crédence : la peinture du mur dit « pas de crédence rapportée », sans changer la géométrie.
    await page.getByTestId('mat-surface-splashback').click();
    await page.getByTestId('mat-swatch-peinture-sauge').click();
    await expect(page.getByTestId('mat-aspect-note')).toContainText('pas de crédence rapportée');

    // Variantes : copie, point de départ différent, retour à la première, renommage, suppression.
    await page.getByTestId('mat-scheme-add').click();
    await expect(page.getByTestId('materials')).toHaveAttribute('data-schemes', '2');
    await expect(page.getByTestId('materials')).toHaveAttribute('data-scheme', '1');
    await page.getByTestId('mat-preset-naturelle').click();
    await page.getByTestId('mat-scheme-rename').click();
    await page.getByTestId('mat-scheme-name').fill('Chêne clair');
    await page.getByTestId('mat-scheme-name').press('Enter');
    await expect(page.getByTestId('mat-scheme-1')).toContainText('Chêne clair');
    await page.getByTestId('mat-scheme-0').click();
    await expect(page.getByTestId('materials')).toHaveAttribute('data-scheme', '0');
    expect(await v3.getAttribute('data-scene-digest')).toBe(digest0);

    // Persistance : brouillon relu après rechargement (variantes, lumière, choix).
    await expect.poll(async () => (await draftPres(page))?.schemes?.length, { timeout: 10_000 }).toBe(2);
    const saved = (await draftPres(page)) as Presentation;
    expect(saved.schemes[1]!.name).toBe('Chêne clair');
    expect(saved.schemes[0]!.assign).toContainEqual({ surface: 'fronts', scope: 'group:base', choice: { appearance: 'uni-sauge', finish: 'gloss' } });
    await page.reload();
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-light', 'day', { timeout: 30_000 });
    await expect(page.getByTestId('materials')).toHaveAttribute('data-schemes', '2');
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-scene-digest', digest0!);

    // Cohérence des vues : l'inspecteur du Studio lit la même résolution.
    await page.getByTestId('studio-steps').getByRole('link', { name: /Implantation/ }).click();
    await page.getByTestId('module-b1').click();
    await expect(page.getByTestId('insp-aspect')).toContainText('Aspect uni sauge, brillant — groupe Bas');
    await page.getByTestId('module-i1').click();
    await expect(page.getByTestId('insp-aspect')).toContainText('Aspect noyer');
  });

  test('[PRD-G5-12] cache GPU : une texture par fichier, aucune fuite après 40 bascules de points de départ et d’ambiances, aucune géométrie orpheline', async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    const v3 = await openMaterials(page, 'U');
    await page.getByTestId('mat-preset-naturelle').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await afterFrame(page);
    const a = await state(page);
    await page.getByTestId('mat-preset-contemporaine').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await afterFrame(page);
    const b = await state(page);
    for (let i = 0; i < 40; i++) {
      await page.getByTestId(i % 2 ? 'mat-preset-contemporaine' : 'mat-preset-naturelle').click();
      await page.getByTestId(`mat-light-${(['day', 'golden', 'evening'] as const)[i % 3]}`).click();
    }
    await page.getByTestId('mat-preset-naturelle').click();
    await page.getByTestId('mat-light-day').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await afterFrame(page);
    const z = await state(page);
    // Même état qu'au début : mêmes textures, matériaux et géométries GPU (balayage des orphelins).
    expect(z.cache.textures).toBe(a.cache.textures);
    expect(z.cache.materials).toBe(a.cache.materials);
    expect(z.textures).toBe(a.textures);
    expect(z.geometries).toBe(a.geometries);
    expect(z.cache.errors).toBe(0);
    // Une texture GPU par fichier distinct voulu (aucun doublon par aspect, finition ni veinage).
    expect(a.cache.textures).toBe(a.cache.wanted);
    expect(b.cache.textures).toBe(b.cache.wanted);
    // Vue de dessus : aucun mur masqué, donc toute géométrie de la scène est envoyée au GPU.
    // Égalité stricte = aucune géométrie GPU orpheline (ex. pièce source de l'environnement non libérée).
    await page.getByTestId('view3d-top').click();
    await expect.poll(async () => { const t = await state(page); return t.hidden.length === 0 && t.geometries === t.sceneGeometries; }, { timeout: 15_000 }).toBe(true);
  });
});

test.describe('P3b2b — ombres', () => {
  type Sh = { shadows: boolean; shadowUpdates: number; frame: number; calls: number; hidden: string[] };
  const shadow = (page: Page) => page.evaluate(() => (window as unknown as { __kosVerif3d: { state(): Sh } }).__kosVerif3d.state());

  test('[PRD-G5-12][L7-PERF-02] ombre du soleil calculée une fois par état (lumière, maillages, murs masqués), jamais à chaque image', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    const v3 = await openMaterials(page, 'U', undefined, '&tier3d=0');
    await page.getByTestId('mat-preset-naturelle').click();
    await page.getByTestId('mat-light-day').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await page.waitForTimeout(300);
    const a = await shadow(page);
    expect(a.shadows).toBe(true);
    expect(a.shadowUpdates).toBeGreaterThan(0);
    // Zoom à la molette : point de vue changé, mêmes murs masqués → des images rendues, aucun recalcul de l'ombre.
    const box = (await page.getByTestId('studio3d-canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, i % 2 ? 120 : -120); await page.waitForTimeout(150); }
    await page.waitForTimeout(600);
    const b = await shadow(page);
    expect(b.hidden).toEqual(a.hidden);
    expect(b.frame).toBeGreaterThan(a.frame + 5);
    expect(b.shadowUpdates).toBe(a.shadowUpdates);
    // Nouvelle lumière (fin de journée, soleil bas) puis nouveau point de départ (maillages) : ombre recalculée.
    await page.getByTestId('mat-light-golden').click();
    await expect(v3).toHaveAttribute('data-light', 'golden');
    await page.waitForTimeout(300);
    const c = await shadow(page);
    expect(c.shadows).toBe(true);
    expect(c.shadowUpdates).toBeGreaterThan(b.shadowUpdates);
    // Appels de dessin de la dernière image : l'image du recalcul inclut la passe d'ombre ; une image de zoom, non.
    expect(b.calls).toBeLessThan(c.calls);
    await page.getByTestId('mat-preset-contemporaine').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    await page.waitForTimeout(300);
    expect((await shadow(page)).shadowUpdates).toBeGreaterThan(c.shadowUpdates);
    // Soir : aucune ombre portée, aucun recalcul compté.
    await page.getByTestId('mat-light-evening').click();
    await expect(v3).toHaveAttribute('data-light', 'evening');
    await page.waitForTimeout(300);
    const e = await shadow(page);
    expect(e.shadows).toBe(false);
  });
});

test.describe('P3b2b — mobile 390', () => {
  test('[PRD-G5-13] Matières en 390 : 3D en haut, panneau dessous, échantillons ≥ 44 px, aucun débordement horizontal', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const v3 = await openMaterials(page, 'L');
    await page.getByTestId('mat-preset-bicolore').click();
    await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
    const view = await page.getByTestId('materials-view').boundingBox();
    const panel = await page.getByTestId('materials-panel').boundingBox();
    expect(panel!.y).toBeGreaterThanOrEqual(view!.y + view!.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const t of ['mat-preset-naturelle', 'mat-light-evening', 'mat-surface-floor', 'mat-swatch-none', 'mat-swatch-uni-craie', 'mat-scheme-add']) {
      const box = await page.getByTestId(t).boundingBox();
      expect(box!.height, t).toBeGreaterThanOrEqual(44);
      expect(box!.x + box!.width, t).toBeLessThanOrEqual(390);
    }
    await page.screenshot({ path: `${SHOTS}/matieres-390.png` });
    await page.getByTestId('materials-panel').evaluate((el) => el.scrollTo(0, 600));
    await page.screenshot({ path: `${SHOTS}/matieres-390-surfaces.png` });
  });
});

/** Captures réelles : 5 implantations × 3 ambiances, un point de départ par implantation, perspective ; maison de poupée en jour. */
test.describe('P3b2b — captures implantations × ambiances', () => {
  const PLAN: readonly (readonly [ImplantationId, string])[] = [['LIN', 'naturelle'], ['L', 'bicolore'], ['U', 'contemporaine'], ['ILOT', 'ilot-contraste'], ['OBL', 'mediterraneenne']];
  for (const [id, preset] of PLAN) {
    test(`[PRD-G5-10][PRD-G5-13] ${id} · ${preset} : jour, fin de journée, soir`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      const p = PRESETS.find((x) => x.id === preset)!;
      const v3 = await openMaterials(page, id, { version: 1, light: 'day', active: 0, schemes: [{ name: p.label, assign: p.assign }] });
      await expect(v3).toHaveAttribute('data-textures-ready', 'ready', { timeout: 60_000 });
      await page.waitForTimeout(300);
      await v3.screenshot({ path: `${SHOTS}/${id}-${preset}-jour-maison.png` });
      await page.getByTestId('view3d-perspective').click();
      for (const m of ['day', 'golden', 'evening'] as const) {
        await page.getByTestId(`mat-light-${m}`).click();
        await expect(v3).toHaveAttribute('data-light', m);
        await page.waitForTimeout(700);
        await v3.screenshot({ path: `${SHOTS}/${id}-${preset}-${m === 'day' ? 'jour' : m === 'golden' ? 'fin-de-journee' : 'soir'}-perspective.png` });
      }
    });
  }
});
