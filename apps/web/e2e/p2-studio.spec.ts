/**
 * Passe P2 — Studio 2D (V9-S01, V11-UX02, V11-UX08, V7-14, V7-17, V9-S10), dans Chromium réel.
 * Données fictives (fixture F01) ; aucun réseau hors 127.0.0.1 ; aucun modèle de langage.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { freshRoom, loadFixture, SHOTS, STORAGE_KEY, studioAddTab } from './helpers';

const mod = (page: Page, id: string) => page.getByTestId(`module-${id}`);

async function openStudio(page: Page): Promise<void> {
  await freshRoom(page);
  await loadFixture(page, 'F01_RECT');
  await page.getByRole('link', { name: '4. Studio' }).click();
  await expect(page.getByTestId('studio')).toBeVisible();
}

async function screenOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.getByTestId('studio-plan').evaluate((svg, p) => {
    const q = new DOMPoint(p.x, -p.y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
    return { x: q.x, y: q.y };
  }, { x, y });
}

/** Libellés des boutons primaires visibles (V11-UX02 : au plus une action primaire par contexte). */
const visiblePrimaries = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.btn-primary')]
  .filter((el) => el.checkVisibility()).map((el) => (el.textContent ?? '').trim()));

/** Panneaux du tiroir visibles (un seul attendu). */
async function visiblePanels(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (const id of ['palette', 'assistant', 'settings', 'inspector']) if (await page.getByTestId(id).isVisible()) out.push(id);
  return out;
}

async function addOnWall(page: Page, offset: number): Promise<void> {
  await studioAddTab(page);
  await page.getByTestId('palette-variant').selectOption('gen-base-600');
  await page.getByTestId('palette-wall').selectOption('0');
  await page.getByTestId('palette-offset').fill(String(offset));
  await page.getByTestId('palette-add').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
}

test('[L6-E2E-01][V9-S01] meuble 600 en approche du mur : cote visible pendant le geste, adossé et orienté au lâcher, cotes éditables au clavier', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('palette-variant').selectOption('gen-base-600');
  await page.getByTestId('palette-add-free').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
  const m = mod(page, 'mod-1');
  const x0 = Number(await m.getAttribute('data-x'));
  const y0 = Number(await m.getAttribute('data-y'));
  expect(y0).toBeGreaterThan(600); // posé au centre de la pièce, loin du mur 1
  // Module sélectionné : ses cotes sont affichées sur le plan, dos vers le mur 1.
  const back = page.getByTestId('dim-back');
  await expect(back).toHaveAttribute('data-target', /^wall:/);
  const wallTarget = (await back.getAttribute('data-target'))!;
  expect(Number(await back.getAttribute('data-value'))).toBeCloseTo(y0, 3);

  // Approche du mur : la cote suit le geste (aperçu, rien n'est commis).
  const grip = await screenOf(page, x0 + 300, y0 + 200);
  const far = await screenOf(page, x0 + 300, 200 + 250);
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(far.x, far.y, { steps: 10 });
  await expect(page.getByTestId('studio-plan')).not.toHaveAttribute('data-snap', /^wall:/);
  await expect(back).toHaveAttribute('data-target', wallTarget);
  const approach = Number(await back.getAttribute('data-value'));
  expect(approach).toBeGreaterThan(150);
  expect(approach).toBeLessThan(350);
  await expect(back.locator('text')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/p2-cote-approche.png`, fullPage: true });
  // Plus près : aimanté dos au mur, cote 0 (contact) affichée.
  const near = await screenOf(page, x0 + 300, 200 + 20);
  await page.mouse.move(near.x, near.y, { steps: 6 });
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-snap', /^wall:/);
  await expect(back).toHaveAttribute('data-value', '0');
  await page.mouse.up();
  await expect(page.getByTestId('studio-message')).toHaveText('Déplacement : fait.');
  await expect(m).toHaveAttribute('data-y', '0');
  await expect(m).toHaveAttribute('data-rot', '0');
  await expect(page.getByTestId('cote-back')).toHaveValue('0');

  // Édition au clavier (sans glisser) : la cote demandée devient la position.
  await page.getByTestId('cote-back').fill('50');
  await page.getByTestId('cote-back').press('Enter');
  await expect(page.getByTestId('studio-message')).toHaveText('Cote : 50 mm, fait.');
  await expect(m).toHaveAttribute('data-y', '50');
  await expect(back).toHaveAttribute('data-value', '50');
  await page.getByTestId('cote-left').fill('1000');
  await page.getByTestId('cote-left').press('Enter');
  await expect(m).toHaveAttribute('data-x', '1000');
  await expect(page.getByTestId('dim-left')).toHaveAttribute('data-value', '1000');
  // Valeur négative : refusée sur place, aucune commande.
  const rev = await page.getByTestId('studio').getAttribute('data-revision');
  await page.getByTestId('cote-left').fill('-5');
  await page.getByTestId('cote-left').press('Enter');
  await expect(page.getByTestId('insp-cotes').getByRole('alert')).toHaveText('Une cote est positive ou nulle');
  await expect(page.getByTestId('studio')).toHaveAttribute('data-revision', rev!);
  await expect(m).toHaveAttribute('data-x', '1000');
  // Annuler : la cote revient avec la position (un geste = une entrée).
  await page.getByTestId('studio-undo').click();
  await expect(m).toHaveAttribute('data-x', String(x0));
  await page.screenshot({ path: `${SHOTS}/p2-cotes-inspecteur.png`, fullPage: true });
});

test('[L6-E2E-02][V11-UX02] un seul panneau contextuel et une seule action primaire par contexte ; la sélection ouvre les propriétés, Terminer ou Échap les ferment', async ({ page }) => {
  await openStudio(page);
  const drawer = page.getByTestId('studio-drawer');
  await expect(drawer).toHaveAttribute('data-context', 'add');
  expect(await visiblePanels(page)).toEqual(['palette']);
  expect(await visiblePrimaries(page)).toEqual(['Ajouter contre le mur']);
  await expect(page.getByTestId('sync-button')).not.toHaveClass(/btn-primary/);
  await expect(page.getByTestId('export-w0')).not.toHaveClass(/btn-primary/);
  await page.screenshot({ path: `${SHOTS}/p2-tiroir-ajouter.png`, fullPage: true });

  // Onglets au clavier (motif ARIA) : un seul panneau à la fois.
  await page.getByTestId('drawer-tab-add').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('drawer-tab-proposals')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('drawer-tab-proposals')).toBeFocused();
  expect(await visiblePanels(page)).toEqual(['assistant']);
  expect(await visiblePrimaries(page)).toEqual(['Proposer des implantations']);
  await page.keyboard.press('ArrowRight');
  expect(await visiblePanels(page)).toEqual(['settings']);
  expect((await visiblePrimaries(page)).length).toBeLessThanOrEqual(1);
  await page.keyboard.press('Home');
  expect(await visiblePanels(page)).toEqual(['palette']);

  // Sélection (ajout) → propriétés seules, « Terminer » seule action primaire.
  await addOnWall(page, 0);
  await expect(drawer).toHaveAttribute('data-context', 'module');
  expect(await visiblePanels(page)).toEqual(['inspector']);
  expect(await visiblePrimaries(page)).toEqual(['Terminer']);
  await page.screenshot({ path: `${SHOTS}/p2-tiroir-module.png`, fullPage: true });
  await page.getByTestId('studio-done').click();
  await expect(drawer).toHaveAttribute('data-context', 'add');
  expect(await visiblePanels(page)).toEqual(['palette']);
  // Échap depuis le plan referme aussi ; clic sur un module rouvre.
  await mod(page, 'mod-1').focus();
  await expect(drawer).toHaveAttribute('data-context', 'module');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveAttribute('data-context', 'add');
  // Les propositions générées survivent à un aller-retour par l'inspecteur (panneau masqué, pas détruit).
  await page.getByTestId('drawer-tab-proposals').click();
  await page.getByTestId('assistant-generate').click();
  await expect(page.getByTestId('proposals')).toBeVisible();
  expect((await visiblePrimaries(page)).length).toBeLessThanOrEqual(1);
  await page.getByTestId('proposal-linear').getByTestId('proposal-confirm').check();
  expect(await visiblePrimaries(page)).toEqual(['Appliquer']);
  await mod(page, 'mod-1').focus();
  await page.getByTestId('studio-done').click();
  await expect(page.getByTestId('proposals')).toBeVisible();
});

test('[L6-E2E-03][V11-UX08] stockage du navigateur plein : erreur visible, jamais « enregistré », brouillon téléchargeable, reprise ensuite', async ({ page }) => {
  await openStudio(page);
  await addOnWall(page, 0);
  const save = page.getByTestId('save-state');
  await expect(save).toHaveAttribute('data-state', 'saved');
  await expect(save).toContainText('Enregistré');
  await expect(save).toHaveAttribute('title', /^Brouillon enregistré dans ce navigateur à \d{2}:\d{2}:\d{2}$/);
  // Écriture refusée par le navigateur (quota) pour la clé du projet uniquement.
  await page.evaluate((k) => {
    const orig = Storage.prototype.setItem;
    (window as unknown as { __kosSetItem: typeof orig }).__kosSetItem = orig;
    Storage.prototype.setItem = function (key: string, v: string) {
      if (key === k) throw new DOMException('quota dépassé (simulé)', 'QuotaExceededError');
      return orig.call(this, key, v);
    };
  }, STORAGE_KEY);
  await page.getByTestId('insp-x').fill('700');
  await page.getByTestId('insp-x').press('Enter');
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-x', '700'); // l'édition reste affichée
  await expect(save).toHaveAttribute('data-state', 'error');
  await expect(save).toHaveAttribute('role', 'alert');
  await expect(save).toContainText('Non enregistré dans ce navigateur (stockage du navigateur plein');
  await expect(page.getByText('Enregistré', { exact: true })).toHaveCount(0);
  await expect(page.locator('[title^="Brouillon enregistré"]')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/p2-sauvegarde-erreur.png`, fullPage: true });
  // Sortie sans perte : le brouillon EN MÉMOIRE est téléchargeable.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-download').click()]);
  const json = JSON.parse(readFileSync((await dl.path())!, 'utf8')) as { layout: { modules: { id: string; xMm: number }[] } };
  expect(json.layout.modules.map((x) => [x.id, x.xMm])).toEqual([['mod-1', 700]]);
  // Le stockage contient encore l'état précédent (rien de corrompu), et le serveur n'est pas présenté comme à jour.
  const stored = await page.evaluate((k) => JSON.parse(window.localStorage.getItem(k)!) as { draft: { layout: { modules: { xMm: number }[] } } }, STORAGE_KEY);
  expect(stored.draft.layout.modules[0]!.xMm).toBe(0);
  await expect(page.getByTestId('sync-state')).not.toHaveAttribute('data-state', 'synced');
  // Le navigateur accepte de nouveau : l'écriture suivante réussit et le dit.
  await page.evaluate(() => { Storage.prototype.setItem = (window as unknown as { __kosSetItem: Storage['setItem'] }).__kosSetItem; });
  await page.getByTestId('insp-x').fill('710');
  await page.getByTestId('insp-x').press('Enter');
  await expect(save).toHaveAttribute('data-state', 'saved');
  await page.reload();
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-x', '710');
});

test('[L6-E2E-04][V7-14] crash du processus de rendu : à la réouverture, le brouillon est restauré sans perte', async ({ page, context }) => {
  await openStudio(page);
  await addOnWall(page, 0);
  await addOnWall(page, 1200);
  await page.getByTestId('insp-x').fill('1300');
  await page.getByTestId('insp-x').press('Enter');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '1300');
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
  // Onglet de reprise ouvert AVANT le crash (vide, autre processus), dans le même profil de navigateur.
  const again = await context.newPage();
  // Crash réel du moteur de rendu Chromium (aucun déchargement, aucun gestionnaire beforeunload exécuté).
  // (La commande CDP ne répond jamais : le processus qui devait répondre est mort ; on attend l'événement « crash ».)
  const cdp = await context.newCDPSession(page);
  const crashed = page.waitForEvent('crash');
  void cdp.send('Page.crash').catch(() => undefined);
  await crashed;
  await again.goto('/studio/');
  await expect(again.getByTestId('studio')).toBeVisible();
  await expect(mod(again, 'mod-1')).toHaveAttribute('data-x', '0');
  await expect(mod(again, 'mod-2')).toHaveAttribute('data-x', '1300');
  await expect(again.getByTestId('save-state')).toHaveAttribute('data-state', 'idle');
  await expect(again.getByTestId('save-state')).toHaveText('Brouillon chargé');
  await again.close();
});

test.describe('écran tactile (émulation Chromium, pas un appareil réel)', () => {
  test.use({ hasTouch: true });

  test('[L6-E2E-05][V7-17][V9-S10] toucher : sélection au doigt, déplacement au doigt aimanté, édition des cotes sans glisser', async ({ page }) => {
    await openStudio(page);
    await addOnWall(page, 0);
    await page.getByTestId('studio-done').click();
    await expect(page.getByTestId('studio-drawer')).toHaveAttribute('data-context', 'add');
    // Toucher le module : sélection, propriétés ouvertes.
    const c = await screenOf(page, 300, 200);
    await page.touchscreen.tap(c.x, c.y);
    await expect(page.getByTestId('studio-drawer')).toHaveAttribute('data-context', 'module');
    // Glisser au doigt (événements tactiles natifs Chromium) le long du mur : aimanté au mur, cap conservé.
    const to = await screenOf(page, 300 + 900, 200 + 8);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    await touch('touchStart', c);
    for (let i = 1; i <= 10; i++) await touch('touchMove', { x: c.x + ((to.x - c.x) * i) / 10, y: c.y + ((to.y - c.y) * i) / 10 });
    await touch('touchEnd');
    await expect(page.getByTestId('studio-message')).toHaveText('Déplacement : fait.');
    const x = Number(await mod(page, 'mod-1').getAttribute('data-x'));
    expect(x).toBeGreaterThan(700);
    await expect(mod(page, 'mod-1')).toHaveAttribute('data-y', '0');
    await expect(mod(page, 'mod-1')).toHaveAttribute('data-rot', '0');
    // Sans glisser : la cote se saisit au clavier virtuel.
    await page.getByTestId('cote-left').tap();
    await page.getByTestId('cote-left').fill('600');
    await page.getByTestId('cote-left').press('Enter');
    await expect(mod(page, 'mod-1')).toHaveAttribute('data-x', '600');
    await page.screenshot({ path: `${SHOTS}/p2-tactile.png`, fullPage: true });
  });
});

/** Cotes affichées sur le plan pour le module sélectionné : côté → valeur (mm). */
async function dimValues(page: Page): Promise<Record<string, string>> {
  return page.getByTestId('dims').evaluate((g) => Object.fromEntries([...g.querySelectorAll('[data-testid^="dim-"]')]
    .map((el) => [el.getAttribute('data-testid')!, el.getAttribute('data-value')!])));
}

async function stableDigest(page: Page): Promise<string> {
  const plan = page.getByTestId('studio-plan');
  await expect(plan).toHaveAttribute('data-scene-digest', /^sha256:/);
  return (await plan.getAttribute('data-scene-digest'))!;
}

test('[L6-E2E-06][V9-S01][V7-08] largeur saisie au clavier : annuler / rétablir, puis rechargement — cotes 2D et empreinte de scène identiques', async ({ page }) => {
  await openStudio(page);
  await addOnWall(page, 1000);
  const m = mod(page, 'mod-1');
  await m.click();
  await expect(page.getByTestId('inspector')).toBeVisible();
  const before = { dims: await dimValues(page), digest: await stableDigest(page) };
  expect(before.dims['dim-left']).toBe('1000');
  // Clavier seul : ouvrir « Dimensions », saisir 800, valider par Entrée.
  await page.getByText('Dimensions (modifier = « à valider »)').click();
  const w = page.getByTestId('insp-w');
  await w.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('800');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('studio-message')).toHaveText('Dimensions : fait.');
  await expect(page.getByTestId('dim-right')).toHaveAttribute('data-value', String(Number(before.dims['dim-right']) - 200));
  await expect(page.getByTestId('dim-left')).toHaveAttribute('data-value', '1000'); // le coin d'origine ne bouge pas
  await expect(page.getByTestId('studio-plan')).not.toHaveAttribute('data-scene-digest', before.digest);
  const after = { dims: await dimValues(page), digest: await stableDigest(page) };
  // Annuler : largeur, cotes et empreinte reviennent exactement ; rétablir : idem vers 800.
  await page.getByTestId('studio-undo').click();
  await expect(w).toHaveValue('600');
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-scene-digest', before.digest);
  expect(await dimValues(page)).toEqual(before.dims);
  await page.getByTestId('studio-redo').click();
  await expect(w).toHaveValue('800');
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-scene-digest', after.digest);
  expect(await dimValues(page)).toEqual(after.dims);
  // Rechargement : même projection 2D et même empreinte (projet relu depuis le stockage local).
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
  await page.reload();
  await expect(page.getByTestId('studio')).toBeVisible();
  await mod(page, 'mod-1').click();
  await expect(page.getByTestId('insp-w')).toHaveValue('800');
  expect(await stableDigest(page)).toBe(after.digest);
  expect(await dimValues(page)).toEqual(after.dims);
});

test('[L6-E2E-07][V9-S03][V9-S01] mur oblique (F04) : cote dos = distance analytique au mur, saisie 50 mm jamais en deçà', async ({ page }) => {
  await freshRoom(page);
  await loadFixture(page, 'F04_TRAPEZOID');
  await page.getByRole('link', { name: '4. Studio' }).click();
  await expect(page.getByTestId('studio')).toBeVisible();
  await studioAddTab(page);
  await page.getByTestId('palette-variant').selectOption('gen-base-600');
  await page.getByTestId('palette-wall').selectOption('3'); // mur 4 : de (700, 2400) à (0, 0), oblique
  await page.getByTestId('palette-offset').fill('800');
  await page.getByTestId('palette-add').click();
  await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
  const m = mod(page, 'mod-1');
  await m.click();
  const back = page.getByTestId('dim-back');
  await expect(back).toHaveAttribute('data-target', 'wall:w4');
  // Oracle indépendant : distance des deux coins arrière à la droite du mur, normale intérieure (repère du plan).
  const oracle = async (): Promise<number> => {
    const [x, y, r] = await Promise.all(['data-x', 'data-y', 'data-rot'].map(async (a) => Number(await m.getAttribute(a))));
    const t = (r! * Math.PI) / 180;
    const n = { x: 2400 / 2500, y: -700 / 2500 }; // normale intérieure du mur (700,2400)→(0,0)
    const dist = (px: number, py: number) => (px - 700) * n.x + (py - 2400) * n.y;
    return Math.min(dist(x!, y!), dist(x! + 600 * Math.cos(t), y! + 600 * Math.sin(t)));
  };
  const v0 = Number(await back.getAttribute('data-value'));
  expect(Math.abs(v0 - (await oracle()))).toBeLessThanOrEqual(0.001);
  expect(v0).toBeGreaterThanOrEqual(0); // adossé : contact, jamais derrière le mur (arrondi vers la pièce)
  expect(v0).toBeLessThan(1.5);
  await page.getByTestId('cote-back').fill('50');
  await page.getByTestId('cote-back').press('Enter');
  await expect(page.getByTestId('studio-message')).toHaveText(/^Cote : 50 mm/);
  const v1 = Number(await back.getAttribute('data-value'));
  expect(Math.abs(v1 - (await oracle()))).toBeLessThanOrEqual(0.001);
  expect(v1).toBeGreaterThanOrEqual(50);
  expect(v1).toBeLessThan(51.5);
  await page.screenshot({ path: `${SHOTS}/p2-cote-mur-oblique.png`, fullPage: true });
});
