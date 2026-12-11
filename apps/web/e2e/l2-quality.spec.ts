/**
 * Qualité L2 : accessibilité (contrôles automatisés partiels), mobile, performance du premier écran.
 * Les contrôles d'accessibilité ci-dessous sont des vérifications CIBLÉES (noms accessibles, structure, contraste
 * calculé, reflow 320 px, focus visible, cibles tactiles) : ils ne remplacent PAS un audit RGAA/WCAG humain.
 */
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SHOTS } from './helpers';

const SCREENS = ['/', '/decouverte/', '/room/', '/sources/', '/studio/', '/dossier/', '/donnees/', '/partage/', '/reprendre/', '/sandbox/outbox/'] as const;

/** Audit DOM exécuté dans la page. Renvoie la liste des écarts (vide = conforme aux contrôles ciblés). */
async function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const issues: string[] = [];
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
    };
    const name = (el: Element): string => {
      const aria = el.getAttribute('aria-label');
      if (aria) return aria.trim();
      const by = el.getAttribute('aria-labelledby');
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        const labels = Array.from(el.labels ?? []).map((l) => l.textContent ?? '').join(' ').trim();
        if (labels) return labels;
        return (el.getAttribute('title') ?? '').trim();
      }
      return (el.textContent ?? '').trim();
    };
    if (document.documentElement.lang !== 'fr') issues.push('lang ≠ fr');
    if (document.querySelectorAll('main').length !== 1) issues.push('un seul <main> attendu');
    if (document.querySelectorAll('h1').length !== 1) issues.push(`h1 : ${document.querySelectorAll('h1').length}`);
    for (const el of Array.from(document.querySelectorAll('input:not([type=hidden]), select, textarea, button, a[href]'))) {
      if (!visible(el)) continue;
      if (!name(el)) issues.push(`sans nom accessible : <${el.tagName.toLowerCase()}> ${el.outerHTML.slice(0, 80)}`);
      const ti = el.getAttribute('tabindex');
      // Seule exception : motif ARIA « onglets » (tabindex itinérant) — exactement un onglet tabulable par liste,
      // les autres atteints aux flèches (comportement vérifié par L6-E2E-02).
      const list = el.getAttribute('role') === 'tab' ? el.closest('[role=tablist]') : null;
      const roving = list !== null && list.querySelectorAll('[role=tab][tabindex="0"]').length === 1;
      if (ti !== null && Number(ti) < 0 && !roving) issues.push(`retiré du clavier : ${el.outerHTML.slice(0, 80)}`);
    }
    for (const img of Array.from(document.querySelectorAll('img'))) if (!img.hasAttribute('alt')) issues.push('image sans alt');
    // Contraste texte/fond (WCAG 1.4.3 : 4,5:1 ; 3:1 pour texte ≥ 18,66 px gras ou ≥ 24 px).
    const parse = (c: string): [number, number, number, number] | null => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const bgOf = (el: Element | null): number[] => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] >= 0.99) return c.slice(0, 3);
      }
      return [255, 255, 255];
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? '').trim() || !visible(el)) continue;
      seen.add(el);
      const st = getComputedStyle(el);
      if (el.closest('[disabled], option, .sr-only')) continue;
      const fg = parse(st.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const a = fg[3];
      const mix = [0, 1, 2].map((i) => fg[i]! * a + bg[i]! * (1 - a));
      const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x) as [number, number];
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      const size = parseFloat(st.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(st.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) issues.push(`contraste ${ratio.toFixed(2)}:1 « ${(n.textContent ?? '').trim().slice(0, 40)} »`);
    }
    return issues;
  });
}

/** Écran prêt : réseau au repos ET plus aucun état de chargement (cadre pré-rendu, contenu monté après hydratation). */
async function ready(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

const noHorizontalOverflow = () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;

/** Prépare un projet serveur avec un Passport partagé, pour auditer aussi les états « remplis ». */
async function seed(page: Page): Promise<string> {
  await page.goto('/decouverte/');
  await page.getByLabel('Motivation du projet').fill('Projet fictif pour audit');
  await page.getByLabel('Motivation du projet').blur();
  await page.getByTestId('sync-bar').getByRole('button').first().click();
  await expect(page.getByTestId('sync-message')).toContainText('révision serveur 1');
  await page.goto('/dossier/');
  await page.getByTestId('generate-passport').click();
  await expect(page.getByTestId('dossier-message')).toContainText('Passport prêt', { timeout: 30_000 });
  await page.getByLabel('E-mail du destinataire (professionnel choisi par vous)').fill('audit@example.test');
  await page.getByTestId('consent').check();
  await page.getByRole('button', { name: 'Partager avec ce destinataire' }).click();
  return page.getByTestId('share-link').inputValue();
}

test('[L2-A11Y-01][PRD-UX-02][V11-UX06] écrans L2 : noms accessibles, structure, contraste calculé, focus visible (contrôles ciblés)', async ({ page }) => {
  const shareLink = await seed(page);
  const report: Record<string, string[]> = {};
  for (const path of SCREENS) {
    await page.goto(path === '/partage/' ? shareLink : path);
    await ready(page);
    report[path] = await audit(page);
    // Focus visible au clavier sur le premier élément atteint.
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => (document.activeElement ? getComputedStyle(document.activeElement).outlineStyle : 'none'));
    if (outline === 'none') report[path]!.push('focus non visible');
  }
  mkdirSync('evidence/runs', { recursive: true });
  writeFileSync('evidence/runs/a11y-l2.json', JSON.stringify({ note: 'Contrôles automatisés ciblés — pas un audit RGAA/WCAG complet.', report }, null, 2) + '\n');
  expect(report).toEqual(Object.fromEntries(SCREENS.map((s) => [s, []])));
});

test('[L2-A11Y-02][PRD-UX-02][V7-17][V11-UX06] zoom / reflow : aucun débordement horizontal à 320 px CSS (équivalent 400 %)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of SCREENS) {
    await page.goto(path);
    await ready(page);
    expect(await page.evaluate(noHorizontalOverflow), path).toBe(true);
  }
});

test('[L2-A11Y-03][PRD-UX-02][V7-17] découverte entièrement au clavier : réponses, souhait ajouté, enregistrement', async ({ page }) => {
  await page.goto('/decouverte/');
  await page.getByLabel('Motivation du projet').focus();
  await page.keyboard.type('Clavier uniquement');
  await page.keyboard.press('Tab'); // quitte le champ → enregistrement local
  await page.getByLabel('Élément').focus();
  await page.keyboard.type('Plan de travail profond');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('wishlist')).toContainText('Plan de travail profond');
  await page.getByTestId('q-horizon').getByLabel('Moins de 3 mois').focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('q-horizon').locator('[data-state]')).toHaveAttribute('data-state', 'known');
  await page.getByTestId('sync-bar').getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sync-message')).toContainText('révision serveur 1');
});

test.describe('mobile', () => {
  const { defaultBrowserType: _ignored, ...pixel7 } = devices['Pixel 7'];
  test.use(pixel7);

  test('[L2-MOB-01][PRD-UX-03][T28] mobile : découverte, photo, inspiration, suivi du partage — sans débordement, cibles ≥ 24 px', async ({ page }) => {
    const shareLink = await seed(page);
    for (const path of ['/', '/decouverte/', '/sources/', '/dossier/', '/donnees/', '/room/']) {
      await page.goto(path);
      await ready(page);
      expect(await page.evaluate(noHorizontalOverflow), path).toBe(true);
      // WCAG 2.5.8 : case/bouton radio → la cible effective est le <label> qui l'enveloppe ;
      // exception « en ligne » : un lien inséré dans une phrase (parent avec d'autres textes) n'est pas mesuré.
      const small = await page.evaluate(() => Array.from(document.querySelectorAll('button, a[href], input[type=checkbox], input[type=radio], select'))
        .filter((el) => {
          if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return true;
          const parentText = (el.parentElement?.textContent ?? '').trim();
          return parentText === (el.textContent ?? '').trim();
        })
        .map((el) => {
          const target = (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) ? (el.closest('label') ?? el) : el;
          return { el, r: target.getBoundingClientRect() };
        })
        .filter(({ el, r }) => !el.closest('.sr-only') && r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24))
        .map(({ el, r }) => `${el.tagName.toLowerCase()} ${Math.round(r.width)}×${Math.round(r.height)} ${(el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 30)}`));
      expect(small, `${path} : cibles < 24 px (WCAG 2.5.8)`).toEqual([]);
    }
    // Photo depuis le mobile + inspiration.
    await page.goto('/sources/');
    await page.getByTestId('file-input').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) });
    await expect(page.getByTestId('sources-message')).not.toBeEmpty();
    await page.getByLabel('Adresse (https://…)').fill('https://example.org/idee');
    await page.getByRole('button', { name: 'Ajouter le lien' }).click();
    await expect(page.getByTestId('inspiration-list')).toContainText('example.org/idee');
    await page.screenshot({ path: `${SHOTS}/L2-sources-mobile.png`, fullPage: true });
    // Suivi : vue destinataire lisible sur mobile.
    await page.goto(shareLink);
    await expect(page.getByTestId('shared-grant')).toBeVisible();
    expect(await page.evaluate(noHorizontalOverflow)).toBe(true);
    await page.screenshot({ path: `${SHOTS}/L2-destinataire-mobile.png`, fullPage: true });
  });
});

test('[L2-PERF-01][PRD-PERF-02] premier écran p75 sur réseau de test documenté (Slow 4G + CPU ×4), 10 chargements à froid par écran', async ({ browser }) => {
  // Réseau de test : profil « Slow 4G » de Lighthouse — RTT 150 ms, 1,6 Mbit/s descendant, 750 kbit/s montant ; CPU ralenti ×4.
  test.setTimeout(600_000);
  const NET = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
  const runs = 10;
  const results: Record<string, { fcp: number[]; lcp: number[] }> = {};
  for (const path of ['/', '/decouverte/', '/room/']) {
    results[path] = { fcp: [], lcp: [] };
    for (let i = 0; i < runs; i++) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', NET);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        (window as unknown as { __lcp: number }).__lcp = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as unknown as { __lcp: number }).__lcp = e.startTime; })
          .observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await page.goto(path, { waitUntil: 'load' });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => ({
        fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
        lcp: (window as unknown as { __lcp: number }).__lcp,
      }));
      results[path]!.fcp.push(m.fcp);
      results[path]!.lcp.push(m.lcp);
      await ctx.close();
    }
  }
  const p75 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.ceil(0.75 * s.length) - 1]!; };
  const summary = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { fcpP75Ms: Math.round(p75(v.fcp)), lcpP75Ms: Math.round(p75(v.lcp)), samples: v }]));
  writeFileSync('evidence/runs/perf-l2.json', JSON.stringify({
    note: 'Conteneur cloud headless — PAS le matériel de référence. Réseau émulé (CDP), serveur local 127.0.0.1, cache vide à chaque chargement.',
    network: { profile: 'Slow 4G (Lighthouse)', rttMs: 150, downKbps: 1638, upKbps: 750, cpuSlowdown: 4 },
    thresholdMs: 2500,
    metric: 'LCP (premier écran affiché) ; FCP indiqué pour information',
    summary,
  }, null, 2) + '\n');
  for (const [path, s] of Object.entries(summary)) expect(s.lcpP75Ms, `${path} LCP p75`).toBeLessThan(2500);
});
