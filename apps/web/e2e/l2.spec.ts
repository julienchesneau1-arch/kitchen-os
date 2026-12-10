/**
 * Parcours L2 réels dans Chromium contre le serveur bac à sable (API + PGlite, 127.0.0.1).
 * Toutes les adresses e-mail sont fictives (domaine réservé example.test) ; aucun e-mail n'est envoyé.
 */
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { pdfText } from '../../../packages/passport/test/pdf-text';
import { SHOTS } from './helpers';

/** PNG 1×1 portant un bloc texte (métadonnée à retirer par le serveur). Données synthétiques. */
function pngWithText(): Buffer {
  const chunk = (type: string, data: number[]) => {
    const len = data.length;
    return [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...Array.from(type, (c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
  };
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk('tEXt', Array.from('Author\0Personne Fictive', (c) => c.charCodeAt(0))),
    ...chunk('IDAT', [0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01, 0x00]),
    ...chunk('IEND', []),
  ]);
}

const wish = (p: Page) => p.getByRole('region', { name: /Liste de souhaits/ }).getByRole('button', { name: 'Ajouter', exact: true });

async function syncAndWait(page: Page, expected: RegExp): Promise<void> {
  await page.getByTestId('sync-bar').getByRole('button').first().click();
  await expect(page.getByTestId('sync-message')).toHaveText(expected);
}

/** Découverte minimale + création du projet serveur. */
async function startProject(page: Page, name = 'Projet fictif'): Promise<void> {
  await page.goto('/decouverte/');
  await page.getByLabel('Motivation du projet').fill(`${name} : plus de plan de travail`);
  await page.getByLabel('Motivation du projet').blur();
  await syncAndWait(page, /Projet créé sur le serveur bac à sable : révision serveur 1/);
}

async function uploadPng(page: Page, label: string, share: boolean): Promise<void> {
  await page.getByLabel('Légende (facultative)').fill(label);
  await page.getByTestId('file-input').setInputFiles({ name: `${label}.png`, mimeType: 'image/png', buffer: pngWithText() });
  await expect(page.getByTestId('sync-message')).toHaveText(/Synchronisé/);
  await expect(page.getByTestId('sources-message')).toContainText('métadonnées retirées');
  if (share) {
    await page.getByTestId('file-list').locator('li', { hasText: label }).getByLabel('Visible par le destinataire').check();
    await syncAndWait(page, /Synchronisé/);
  }
}

test('[L2-E2E-01][PRD-S01][PRD-S02][A01][A11][PRD-P-01] lien partenaire, découverte complète sans compte, inconnues distinctes, création serveur', async ({ page }) => {
  await page.goto('/?source=partenaire&ref=CUIS-42');
  await expect(page.getByTestId('partner-origin')).toContainText('CUIS-42');
  await expect(page).toHaveURL(/\/$/); // paramètres retirés de l'adresse
  await page.getByRole('link', { name: 'Démarrer par mes envies' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Découverte du projet');
  // A01 : la liste de souhaits précède toute mention du budget (cadre pré-rendu : attendre la fin du chargement du projet).
  await expect(page.getByRole('region', { name: 'Liste de souhaits' })).toBeVisible();
  const body = await page.locator('main').innerText();
  expect(body.indexOf('Liste de souhaits')).toBeGreaterThan(-1);
  expect(body.indexOf('Liste de souhaits')).toBeLessThan(body.indexOf('budget'));
  await page.getByLabel('Motivation du projet').fill('Cuisine trop sombre et pas assez de rangement');
  await page.getByLabel('Motivation du projet').blur();
  await page.getByLabel('Adultes').fill('2');
  await page.getByLabel('Enfants', { exact: true }).fill('1');
  await page.getByLabel('Enfants', { exact: true }).blur();
  await page.getByTestId('q-usages').getByLabel('Pâtisserie').check();
  await page.getByTestId('q-usages').getByLabel('Recevoir').check();
  await page.getByTestId('q-projectKind').getByLabel('Rénovation').check();
  await page.getByTestId('q-horizon').getByLabel('3 à 6 mois').check();
  await page.getByTestId('q-storage').getByLabel('Je ne sais pas').check();
  // Liste de souhaits : un souhait indispensable + un appareil conservé.
  await page.getByLabel('Élément').fill('Îlot central');
  await page.getByRole('region', { name: /Liste de souhaits/ }).getByRole('combobox', { name: /^Priorité/ }).first().selectOption('must_have');
  await wish(page).click();
  await page.getByLabel('Élément').fill('Lave-vaisselle actuel');
  await page.getByRole('combobox', { name: /^Type/ }).selectOption('appliance');
  await page.getByRole('combobox', { name: /^Appareil/ }).selectOption('keep');
  await wish(page).click();
  await page.getByLabel('Arbitrage déjà fait').fill('Îlot plutôt que table');
  await page.getByLabel('Arbitrage déjà fait').press('Enter');
  await expect(page.getByTestId('wishlist').locator('li')).toHaveCount(2);
  // États distincts : « Je ne sais pas » ≠ « Pas encore répondu ».
  await expect(page.getByTestId('q-storage').locator('[data-state]')).toHaveAttribute('data-state', 'client_does_not_know');
  await expect(page.getByTestId('q-backKitchen').locator('[data-state]')).toHaveAttribute('data-state', 'not_yet_asked');
  await expect(page.getByTestId('sync-state')).toHaveAttribute('data-state', 'never');
  await syncAndWait(page, /Projet créé sur le serveur bac à sable : révision serveur 1/);
  await expect(page.getByTestId('sync-state')).toHaveAttribute('data-state', 'synced');
  await page.screenshot({ path: `${SHOTS}/L2-decouverte.png`, fullPage: true });
  // Rechargement : réponses conservées, origine partenaire enregistrée côté serveur.
  await page.reload();
  await expect(page.getByLabel('Motivation du projet')).toHaveValue('Cuisine trop sombre et pas assez de rangement');
  await page.getByRole('link', { name: '5. Dossier et partage' }).click();
  await expect(page.getByText('Origine : lien partenaire (CUIS-42).')).toBeVisible();
  await expect(page.getByTestId('project-status')).toHaveAttribute('data-status', 'draft');
});

test('[L2-E2E-02][PRD-S03][PRD-SEC-06] sources : envoi, métadonnées retirées, erreurs explicites, liens d’inspiration contrôlés', async ({ page }) => {
  await page.goto('/sources/');
  await expect(page.getByTestId('files-need-server')).toBeVisible();
  await expect(page.getByTestId('file-input')).toBeDisabled();
  await startProject(page);
  await page.getByRole('link', { name: '3. Sources' }).click();
  await uploadPng(page, 'Mur évier', false);
  // Type annoncé ≠ contenu réel → refus explicite du serveur.
  await page.getByTestId('file-input').setInputFiles({ name: 'faux.png', mimeType: 'image/png', buffer: Buffer.from('ceci n’est pas une image') });
  await expect(page.getByTestId('sources-message')).toContainText('Type de fichier non accepté');
  // Trop volumineux → refus avant envoi, taille affichée.
  await page.getByTestId('file-input').setInputFiles({ name: 'gros.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x20) });
  await expect(page.getByTestId('sources-message')).toContainText('maximum');
  // Format non accepté.
  await page.getByTestId('file-input').setInputFiles({ name: 'plan.dwg', mimeType: 'application/acad', buffer: Buffer.from('x') });
  await expect(page.getByTestId('sources-message')).toContainText('formats acceptés');
  await expect(page.getByTestId('file-list').locator('li')).toHaveCount(1);
  // Lien d'inspiration : schéma dangereux refusé, https accepté ; non partagé par défaut.
  await page.getByLabel('Adresse (https://…)').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Ajouter le lien' }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Lien refusé');
  await page.getByLabel('Adresse (https://…)').fill('https://example.org/cuisine-claire');
  await page.getByLabel('Titre').fill('Cuisine claire');
  await page.getByRole('button', { name: 'Ajouter le lien' }).click();
  await expect(page.getByTestId('inspiration-list').getByLabel('Visible par le destinataire')).not.toBeChecked();
  await syncAndWait(page, /Synchronisé : révision serveur 3/);
  await page.screenshot({ path: `${SHOTS}/L2-sources.png`, fullPage: true });
});

test('[L2-E2E-03][PRD-S08][PRD-DOS-01][PRD-TR-01][PRD-TR-03][PRD-API-16][T19][V9-S16] dossier figé, aperçu, consentement, boîte d’envoi, vue destinataire, révocation', async ({ page, browser }) => {
  await startProject(page, 'Partage');
  await page.getByRole('link', { name: '3. Sources' }).click();
  await uploadPng(page, 'Photo partagée', true);
  await uploadPng(page, 'Photo privée', false);
  await page.getByRole('link', { name: '5. Dossier et partage' }).click();
  await page.getByTestId('generate-passport').click();
  await expect(page.getByTestId('dossier-message')).toContainText('Passport prêt', { timeout: 30_000 });
  await expect(page.getByTestId('project-status')).toHaveAttribute('data-status', 'ready_to_share');
  // Aperçu : le destinataire verra la photo partagée, pas la photo privée.
  await expect(page.getByTestId('preview-files')).toContainText('Photo partagée');
  await expect(page.getByTestId('preview-files')).not.toContainText('Photo privée');
  await expect(page.getByTestId('preview-private')).toContainText('Photo privée');
  // PDF propriétaire téléchargé depuis le serveur : aperçu une page présent.
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('passport-list').getByRole('button', { name: 'PDF' }).first().click()]);
  const text = (await pdfText(new Uint8Array(await (await import('node:fs/promises')).readFile((await pdf.path())!)))).join(' ');
  expect(text).toContain('Aperçu du dossier');
  // Consentement obligatoire : bouton inactif sans case cochée.
  await page.getByLabel('E-mail du destinataire (professionnel choisi par vous)').fill('concepteur@example.test');
  const shareBtn = page.getByRole('button', { name: 'Partager avec ce destinataire' });
  await expect(shareBtn).toBeDisabled();
  await page.getByTestId('consent').check();
  await shareBtn.click();
  const link = await page.getByTestId('share-link').inputValue();
  expect(link).toMatch(/\/partage\/#t=kos_s_/);
  await expect(page.getByTestId('project-status')).toHaveAttribute('data-status', 'shared');
  await page.screenshot({ path: `${SHOTS}/L2-dossier-partage.png`, fullPage: true });
  // Boîte d'envoi bac à sable : message composé, NON envoyé, lien expirant, aucune pièce jointe.
  await page.goto('/sandbox/outbox/');
  const msg = page.getByTestId('outbox').locator('li').first();
  await expect(msg).toHaveAttribute('data-delivery', 'not_sent_sandbox');
  await expect(msg).toContainText('concepteur@example.test');
  await expect(msg).toContainText('Aucune pièce jointe');
  await expect(msg).toContainText('/partage/#t=');
  // Destinataire : autre contexte (aucun stockage partagé), seul le contenu publié est visible.
  const other = await browser.newContext();
  const rp = await other.newPage();
  const shareRequests: string[] = [];
  rp.on('request', (r) => shareRequests.push(r.url()));
  await rp.goto(link);
  await expect(rp.getByTestId('shared-grant')).toContainText('révision');
  await expect(rp.getByTestId('shared-files')).toContainText('Photo partagée');
  await expect(rp.locator('main')).not.toContainText('Photo privée');
  expect(shareRequests.every((u) => !u.includes('kos_s_'))).toBe(true); // jeton jamais dans une URL de requête
  await rp.screenshot({ path: `${SHOTS}/L2-vue-destinataire.png`, fullPage: true });
  // Révocation par le client → le lien cesse immédiatement de fonctionner.
  await page.goto('/dossier/');
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('grant-list').getByRole('button', { name: 'Révoquer' }).click();
  await expect(page.getByTestId('dossier-message')).toContainText('Partage révoqué');
  await expect(page.getByTestId('grant-list').locator('li').first()).toHaveAttribute('data-status', 'revoked');
  await expect(page.getByTestId('grant-list')).toContainText('consultation (ok)');
  await rp.reload();
  await expect(rp.getByTestId('shared-error')).toHaveAttribute('data-error', 'revoked');
  await other.close();
});

test('[L2-E2E-04][PRD-SEC-03][PRD-UX-01][V7-14][V11-UX08] hors ligne : envoi en attente puis rejoué automatiquement au retour du réseau', async ({ page, context }) => {
  await startProject(page, 'Hors ligne');
  await context.setOffline(true);
  await page.getByLabel('Motivation du projet').fill('Modifié hors ligne');
  await page.getByLabel('Motivation du projet').blur();
  await syncAndWait(page, /Hors ligne : l’envoi est en attente/);
  await expect(page.getByTestId('sync-state')).toHaveAttribute('data-state', 'pending');
  await context.setOffline(false);
  await expect(page.getByTestId('sync-message')).toHaveText(/Synchronisé : révision serveur 2/, { timeout: 15_000 });
  await page.reload();
  await expect(page.getByTestId('sync-state')).toHaveAttribute('data-state', 'synced');
});

test('[L2-E2E-05][PRD-UX-01][V7-14][V9-S17] deux onglets : conflit 409 explicite, aucun écrasement, choix de l’utilisateur', async ({ page, context }) => {
  await startProject(page, 'Conflit');
  const tabB = await context.newPage();
  await tabB.goto('/decouverte/');
  await expect(tabB.getByTestId('sync-state')).toHaveAttribute('data-state', 'synced');
  // A enregistre une nouvelle révision.
  await page.getByLabel('Élément').fill('Hotte silencieuse');
  await wish(page).click();
  await syncAndWait(page, /Synchronisé : révision serveur 2/);
  // B, parti de la révision 1, tente d'enregistrer : conflit, rien d'écrasé.
  await tabB.getByLabel('Élément').fill('Évier sous fenêtre');
  await wish(tabB).click();
  await tabB.getByTestId('sync-bar').getByRole('button').first().click();
  await expect(tabB.getByTestId('conflict')).toBeVisible();
  await expect(tabB.getByTestId('conflict')).toContainText('révision 2');
  await tabB.screenshot({ path: `${SHOTS}/L2-conflit.png`, fullPage: true });
  // B choisit de reprendre la version du serveur.
  tabB.once('dialog', (d) => void d.accept());
  await tabB.getByRole('button', { name: 'Reprendre la version du serveur' }).click();
  await expect(tabB.getByTestId('sync-message')).toContainText('Version du serveur reprise (révision 2)');
  await expect(tabB.getByTestId('wishlist')).toContainText('Hotte silencieuse');
});

test('[L2-E2E-06][PRD-SEC-10][PRD-S01][V5-U11] lien de reprise sur un autre navigateur, export complet, suppression définitive', async ({ page, browser }) => {
  await startProject(page, 'Reprise');
  await page.goto('/donnees/');
  const resume = await page.getByTestId('resume-link').inputValue();
  expect(resume).toMatch(/\/reprendre\/#k=prj_/);
  // Autre appareil (contexte vierge) : reprise sans compte.
  const other = await browser.newContext();
  const op = await other.newPage();
  await op.goto(resume);
  await expect(op.getByTestId('resume-done')).toContainText('révision serveur 1');
  await expect(op).toHaveURL(/\/reprendre\/$/); // jeton retiré de la barre d'adresse
  await op.getByRole('link', { name: 'Continuer' }).click();
  await expect(op.getByLabel('Motivation du projet')).toHaveValue('Reprise : plus de plan de travail');
  await other.close();
  // Export complet.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter toutes mes données (JSON)' }).click()]);
  const exp = JSON.parse(await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8')) as { format: string; revisions: unknown[] };
  expect(exp.format).toBe('kitchenos.data-export/0.1');
  expect(exp.revisions.length).toBeGreaterThanOrEqual(1);
  // Suppression : confirmation tapée obligatoire, puis le lien de reprise ne fonctionne plus.
  const del = page.getByRole('button', { name: 'Supprimer définitivement' });
  await expect(del).toBeDisabled();
  await page.getByTestId('delete-confirm').fill('SUPPRIMER');
  await del.click();
  await expect(page.getByTestId('data-message')).toContainText('Projet supprimé du serveur');
  await expect(page.getByTestId('no-server')).toBeVisible();
  const third = await browser.newContext();
  const tp = await third.newPage();
  await tp.goto(resume);
  await expect(tp.getByTestId('resume-error')).toContainText('Lien de reprise absent ou invalide');
  await third.close();
});

test('[L2-E2E-07][PRD-P-02] client débutant : dossier partageable sans relevé de pièce', async ({ page }) => {
  await startProject(page, 'Sans relevé');
  await page.getByRole('link', { name: '5. Dossier et partage' }).click();
  await page.getByTestId('generate-passport').click();
  await expect(page.getByTestId('dossier-message')).toContainText('Passport prêt', { timeout: 30_000 });
  await expect(page.getByTestId('project-status')).toHaveAttribute('data-status', 'ready_to_share');
});
