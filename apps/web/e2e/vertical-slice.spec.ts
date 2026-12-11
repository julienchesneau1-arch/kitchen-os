/**
 * Tranche verticale R11 (Masterbrief « première preuve ») dans Chromium réel, données SYNTHÉTIQUES :
 * pièce → ouvertures → meuble générique → glisser aimanté → conflit puis correction → 2D/3D même scène →
 * annuler/rétablir → rechargement → dossier W0 dont les fichiers portent la même révision.
 * Aucun réseau hors 127.0.0.1, aucune donnée fabricant, aucun prix.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { verifyW0Zip, zipRead } from '../../../packages/passport/src/index';
import { freshRoom, SHOTS, studioAddTab, studioProjectTab } from './helpers';

const mod = (page: Page, id: string) => page.getByTestId(`module-${id}`);

/** Point écran d'un point de la pièce (mm), via la matrice courante du plan (zoom réel). */
async function screenOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.getByTestId('studio-plan').evaluate((svg, p) => {
    const ctm = (svg as SVGSVGElement).getScreenCTM()!;
    const q = new DOMPoint(p.x, -p.y).matrixTransform(ctm);
    return { x: q.x, y: q.y };
  }, { x, y });
}

async function addOpening(page: Page, type: 'door' | 'window', wall: string, id: string, v: { offset: number; width: number; height: number; sill: number }) {
  const sec = page.locator('section', { has: page.getByRole('heading', { name: 'Portes et fenêtres' }) });
  // Les deux premiers sélecteurs de la section sont ceux de l'ajout (les lignes d'ouverture suivent).
  await sec.locator('select').nth(0).selectOption(type);
  await sec.locator('select').nth(1).selectOption({ label: wall });
  await sec.getByRole('button', { name: 'Ajouter' }).click();
  await expect(page.getByTestId(`opening-row-${id}`)).toBeVisible();
  await page.getByTestId(`${id}-offset`).fill(String(v.offset));
  await page.getByTestId(`${id}-width`).fill(String(v.width));
  await page.getByTestId(`${id}-height`).fill(String(v.height));
  await page.getByTestId(`${id}-sill`).fill(String(v.sill));
}

test('[L4-E2E-01][V9-S06][V9-S07][V9-S08][V9-S14][V10-C09][V7-08][V6-T05][V5-U07] tranche verticale : pièce → meuble → aimantation → conflit/correction → 2D/3D → annuler → rechargement → W0 même révision', async ({ page }) => {
  // 1. Pièce synthétique 4200 × 3200, une porte (mur 3) et une fenêtre (mur 1).
  await freshRoom(page);
  for (const [i, v] of [4200, 3200, 4200, 3200].entries()) await page.getByTestId(`wall-length-${i + 1}`).fill(String(v));
  await addOpening(page, 'window', 'Mur 1', 'fenetre1', { offset: 2400, width: 1200, height: 1150, sill: 1050 });
  await addOpening(page, 'door', 'Mur 3', 'porte1', { offset: 300, width: 900, height: 2040, sill: 0 });
  await page.getByRole('link', { name: '4. Studio' }).click();
  await expect(page.getByTestId('studio')).toBeVisible();

  // 2. Deux meubles génériques 600 contre le mur 1.
  for (const off of [0, 1500]) {
    await studioAddTab(page);
    await page.getByTestId('palette-variant').selectOption('gen-base-600');
    await page.getByTestId('palette-wall').selectOption('0');
    await page.getByTestId('palette-offset').fill(String(off));
    await page.getByTestId('palette-add').click();
    await expect(page.getByTestId('studio-message')).toHaveText('Ajout : fait.');
  }
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '1500');

  // 3. Glisser mod-2 vers mod-1 : aimanté au voisin (x = 600 exactement), dos au mur, cap conservé.
  const from = await screenOf(page, 1500 + 300, 300);
  const to = await screenOf(page, 600 + 300 + 30, 300 + 12);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-snap', 'neighbour:module:mod-1:right');
  await expect(page.getByTestId('snap-target')).toContainText('contre le module voisin');
  await page.mouse.up();
  await expect(page.getByTestId('studio-message')).toHaveText('Déplacement : fait.');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '600');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-y', '0');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-rot', '0');
  await expect(mod(page, 'mod-1')).not.toHaveAttribute('data-status', 'FAIL');
  // Aimantation désactivée : même geste, position libre (non aimantée).
  await page.getByTestId('snap-toggle').uncheck();
  const a = await screenOf(page, 600 + 300, 300);
  const b = await screenOf(page, 600 + 300 + 30, 300 + 12);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-snap', '');
  await page.mouse.up();
  await expect(mod(page, 'mod-2')).not.toHaveAttribute('data-x', '600');
  // Annuler ce geste (un geste = une entrée) : retour exact à la pose aimantée.
  await page.getByTestId('studio-undo').click();
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '600');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-y', '0');
  await page.getByTestId('snap-toggle').check();

  // 4. Conflit (saisie exacte, jamais aimantée) puis correction par annuler, rétablir, puis saisie.
  await mod(page, 'mod-2').focus();
  await page.getByTestId('insp-x').fill('300');
  await page.getByTestId('insp-x').press('Enter');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '300');
  await expect(mod(page, 'mod-1')).toHaveAttribute('data-status', 'FAIL');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-status', 'FAIL');
  await page.screenshot({ path: `${SHOTS}/r11-vs-conflit.png`, fullPage: true });
  await mod(page, 'mod-2').focus();
  await page.keyboard.press('Control+z');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '600');
  await expect(mod(page, 'mod-1')).not.toHaveAttribute('data-status', 'FAIL');
  await page.keyboard.press('Control+Shift+z');
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-status', 'FAIL');
  await page.getByTestId('insp-x').fill('600');
  await page.getByTestId('insp-x').press('Enter');
  await expect(mod(page, 'mod-2')).not.toHaveAttribute('data-status', 'FAIL');
  await expect(page.getByTestId('studio-redo')).toBeDisabled(); // nouvelle branche : futur effacé

  // 5. 2D et 3D : même scène (empreinte), boîtes 3D sur les emprises 2D.
  await page.getByTestId('toggle-3d').click();
  const v3 = page.getByTestId('studio3d');
  await expect(v3).toHaveAttribute('data-render', /^(webgl|fallback)$/, { timeout: 20_000 });
  const render = (await v3.getAttribute('data-render'))!;
  await expect.poll(async () => (await v3.getAttribute('data-scene-digest')) === (await page.getByTestId('studio-plan').getAttribute('data-scene-digest'))).toBe(true);
  const digest = (await page.getByTestId('studio-plan').getAttribute('data-scene-digest'))!;
  const meshes = JSON.parse((await v3.getAttribute('data-meshes'))!) as { id: string; x: number; z: number }[];
  expect(meshes.map((m) => [m.id, Math.round(m.x * 1000), Math.round(-m.z * 1000)])).toEqual([['mod-1', 300, 300], ['mod-2', 900, 300]]);
  // Annuler/rétablir : la 3D suit (même empreinte que la 2D à chaque état).
  await page.getByTestId('studio-undo').click();
  await expect.poll(async () => (await v3.getAttribute('data-scene-digest')) === (await page.getByTestId('studio-plan').getAttribute('data-scene-digest')) && (await v3.getAttribute('data-scene-digest')) !== digest).toBe(true);
  await page.getByTestId('studio-redo').click();
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-scene-digest', digest);
  await expect(v3).toHaveAttribute('data-scene-digest', digest);
  await page.screenshot({ path: `${SHOTS}/r11-vs-2d3d-${render}.png`, fullPage: true });

  // 6. Rechargement : implantation conservée (brouillon local), même scène.
  await page.reload();
  await expect(mod(page, 'mod-2')).toHaveAttribute('data-x', '600');
  await expect(page.getByTestId('studio-plan')).toHaveAttribute('data-scene-digest', digest);
  await expect(page.getByTestId('studio3d')).toHaveAttribute('data-render', render, { timeout: 20_000 });
  await expect(page.getByTestId('studio3d')).toHaveAttribute('data-scene-digest', digest);

  // 7. Dossier W0 (onglet « Projet » du panneau) : la révision est enregistrée puis chaque fichier porte la même révision et la même scène.
  await studioProjectTab(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-w0').click()]);
  await expect(page.getByTestId('studio-message')).toContainText('Dossier W0 exporté pour la révision');
  const zip = new Uint8Array(readFileSync((await dl.path())!));
  expect(dl.suggestedFilename()).toMatch(/^kitchenos-w0-[\w-]+-r1\.zip$/);
  const v = await verifyW0Zip(zip);
  expect(v.ok, v.ok ? '' : v.errors.join(' · ')).toBe(true);
  if (!v.ok) return;
  const m = v.manifest;
  expect(m.revisionId).toMatch(/@r1#[0-9a-f]{12}$/);
  expect(m.sceneDigest).toBe(digest);
  expect(m.kind).toBe('implantation');
  expect(m.compatibility.winner).toBe('NON_COMPATIBLE');
  const roles = m.files.map((f) => f.role);
  if (render === 'webgl') expect(roles).toEqual(['pdf', 'plan_svg', 'view_3d_png', 'bom_csv', 'project_json']);
  else {
    expect(roles).toEqual(['pdf', 'plan_svg', 'bom_csv', 'project_json']);
    expect(m.omitted.find((o) => o.role === 'view_3d_png')?.reason).toMatch(/WebGL/);
  }
  await expect(page.getByTestId('studio-message')).toContainText(m.revisionId);
  const project = JSON.parse(new TextDecoder().decode(zipRead(zip).find((e) => e.name.endsWith('.kitchenos.json'))!.bytes)) as { content: { layout: { modules: { id: string; xMm: number; yMm: number }[] }; room: { openings: { id: string }[] } } };
  expect(project.content.layout.modules.map((x) => [x.id, x.xMm, x.yMm])).toEqual([['mod-1', 0, 0], ['mod-2', 600, 0]]);
  expect(project.content.room.openings.map((o) => o.id).sort()).toEqual(['fenetre1', 'porte1']);
  // Ré-export sans modification : même révision (aucune révision fantôme).
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-w0').click()]);
  const v2 = await verifyW0Zip(new Uint8Array(readFileSync((await dl2.path())!)));
  expect(v2.ok && v2.manifest.revisionId).toBe(m.revisionId);
  await expect(page.getByTestId('studio-history')).toContainText('révision locale enregistrée : 1');

  mkdirSync('evidence/runs', { recursive: true });
  writeFileSync('evidence/runs/w0-vertical-slice-manifest.json', `${JSON.stringify({ render, zipBytes: zip.length, manifest: m }, null, 2)}\n`);
  writeFileSync('evidence/runs/w0-vertical-slice.zip', zip);
});
