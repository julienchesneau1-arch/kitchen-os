/**
 * Harnais de mesure de la vue 3D (P3a2) — HORS verify. Même méthode avant (baseline) et après :
 * - instrumentation WebGL agnostique du moteur (appels de dessin, triangles, rendus vers l'écran, envois de textures),
 *   installée avant le chargement de la page ;
 * - temps jusqu'à la première image 3D (clic sur « 3D » → premier dessin), octets JS chargés pour la 3D ;
 * - orbite scriptée à la souris (~4 s), intervalles d'image p50 / p95, images rendues par seconde, tâches longues ;
 * - tas JS (CDP, après ramasse-miettes) avant 3D, après première image, après orbite ;
 * - perte puis restauration du contexte WebGL (WEBGL_lose_context) : message, reprise du rendu, projet intact.
 * Profils : 1280×720 DPR 1 sans ralentissement, ×4 et ×6 (CDP), mobile 390×844 DPR 2 ×4.
 * Environnement : Chromium headless + WebGL logiciel → émulation, NON représentatif d'un appareil physique.
 */
import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';

const LABEL = process.env['PERF_LABEL'] ?? 'run';
const PASS = process.env['PERF_PASS'] ?? 'p3a';
const OUT = `evidence/perf/${PASS}/${LABEL}`;
// Référence figée (Julien, clôture P3a2) : les 48 mesures avant / après ne sont jamais réécrites (PRD-G3-06).
const FROZEN = (JSON.parse(readFileSync('evidence/perf/REFERENCE.json', 'utf8')) as { frozenDirs: string[] }).frozenDirs;
if (FROZEN.includes(OUT)) throw new Error(`${OUT} est une référence de performance figée : choisir PERF_PASS / PERF_LABEL`);
const ONLY = process.env['PERF_ONLY']?.split(',') ?? null;
const FIXTURES: readonly ImplantationId[] = ['LIN', 'L', 'U', 'ILOT', 'OBL', 'STRESS100'];
const PROFILES = [
  { id: 'desktop', w: 1280, h: 720, dpr: 1, cpu: 1 },
  { id: 'modeste-x4', w: 1280, h: 720, dpr: 1, cpu: 4 },
  { id: 'modeste-x6', w: 1280, h: 720, dpr: 1, cpu: 6 },
  { id: 'mobile-x4', w: 390, h: 844, dpr: 2, cpu: 4 },
] as const;
const STORAGE_KEY = 'kitchenos.l1.workspace';
const VIEW_KEY = 'kitchenos.studio.view3d';

/** Instrumentation installée avant tout script de la page (aucune donnée projet lue). */
const INSTRUMENT = `(() => {
  const st = { draws: 0, tris: 0, renders: 0, tex: 0, firstDrawAt: null, mark: 0, rec: false, frames: [], longs: [] };
  window.__kosPerf = st;
  let fb = null;
  const wrap = (p) => {
    if (!p) return;
    const tri = (mode, n) => (mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
    const hit = () => { if (st.firstDrawAt === null) st.firstDrawAt = performance.now(); };
    const de = p.drawElements; p.drawElements = function (m, c, t, o) { st.draws++; st.tris += tri(m, c); hit(); return de.call(this, m, c, t, o); };
    const da = p.drawArrays; p.drawArrays = function (m, f, c) { st.draws++; st.tris += tri(m, c); hit(); return da.call(this, m, f, c); };
    if (p.drawElementsInstanced) { const f0 = p.drawElementsInstanced; p.drawElementsInstanced = function (m, c, t, o, n) { st.draws++; st.tris += tri(m, c) * n; hit(); return f0.call(this, m, c, t, o, n); }; }
    if (p.drawArraysInstanced) { const f1 = p.drawArraysInstanced; p.drawArraysInstanced = function (m, f, c, n) { st.draws++; st.tris += tri(m, c) * n; hit(); return f1.call(this, m, f, c, n); }; }
    const bf = p.bindFramebuffer; p.bindFramebuffer = function (t, b) { fb = b; return bf.call(this, t, b); };
    const cl = p.clear; p.clear = function (mask) { if (fb === null) st.renders++; return cl.call(this, mask); };
    const tx = p.texImage2D; p.texImage2D = function (...a) { st.tex++; return tx.apply(this, a); };
  };
  wrap(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
  wrap(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  let d0 = 0, r0 = 0;
  const loop = (t) => { if (st.rec) st.frames.push([t, st.draws - d0, st.renders - r0]); d0 = st.draws; r0 = st.renders; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { if (st.rec) for (const e of l.getEntries()) st.longs.push(e.duration); }).observe({ type: 'longtask' }); } catch (e) {}
})();`;

interface PerfState { draws: number; tris: number; renders: number; tex: number; firstDrawAt: number | null; mark: number; rec: boolean; frames: [number, number, number][]; longs: number[] }
const st = (page: Page) => page.evaluate(() => (window as unknown as { __kosPerf: PerfState }).__kosPerf);

const q = (xs: readonly number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]!;
};
const r1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

async function heapMb(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return r1((metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576)!;
}

/**
 * Part de pixels de l'image AFFICHÉE du canevas (capture d'écran de l'élément) qui diffèrent de la couleur du coin.
 * Capture d'écran plutôt que lecture du tampon WebGL : sans `preserveDrawingBuffer`, le tampon est vide entre deux rendus.
 */
async function painted(page: Page): Promise<number | null> {
  const el = page.getByTestId('studio3d-canvas');
  if (!(await el.count())) return null;
  const png = (await el.screenshot({ timeout: 10_000 }).catch(() => null))?.toString('base64') ?? null;
  if (!png) return null;
  return page.evaluate((b64) => new Promise<number>((res) => {
    const img = new Image();
    img.onload = () => {
      const k = document.createElement('canvas');
      k.width = 160; k.height = Math.max(1, Math.round((160 * img.height) / img.width));
      const g = k.getContext('2d')!;
      g.drawImage(img, 0, 0, k.width, k.height);
      const d = g.getImageData(0, 0, k.width, k.height).data;
      const [r, gg, b] = [d[0]!, d[1]!, d[2]!];
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - r) + Math.abs(d[i + 1]! - gg) + Math.abs(d[i + 2]! - b) > 24) n++;
      res(Math.round((n / (d.length / 4)) * 1000) / 1000);
    };
    img.onerror = () => res(-1);
    img.src = `data:image/png;base64,${b64}`;
  }), png);
}

async function orbit(page: Page, ms: number): Promise<void> {
  const box = (await page.getByTestId('studio3d-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const R = Math.min(box.width, box.height) * 0.3;
  await page.mouse.move(cx + R, cy);
  await page.mouse.down();
  const t0 = Date.now();
  for (let i = 1; Date.now() - t0 < ms; i++) {
    const a = (i / 600) * Math.PI * 2;
    // Aucune attente : le débit d'entrée (≈ 2 à 4 ms par évènement) dépasse la cadence d'affichage, le rendu borne.
    await page.mouse.move(cx + R * Math.cos(a), cy + R * 0.5 * Math.sin(a));
  }
  await page.mouse.up();
}

const results: Record<string, unknown>[] = [];
mkdirSync(OUT, { recursive: true });

test.describe.configure({ mode: 'serial' });

for (const prof of PROFILES) {
  for (const fx of FIXTURES) {
    if (ONLY && !ONLY.includes(`${prof.id}:${fx}`) && !ONLY.includes(fx) && !ONLY.includes(prof.id)) continue;
    test(`${LABEL} ${prof.id} ${fx}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: prof.w, height: prof.h }, deviceScaleFactor: prof.dpr });
      const page = await ctx.newPage();
      const content = implantationContent(fx, (room) => analyzeRoom(room).frames);
      const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: `perf-${fx}`, draft: content, revisions: [] });
      await page.addInitScript(([k, v, vk]) => {
        if (!sessionStorage.getItem('perf-seeded')) { localStorage.setItem(k!, v!); localStorage.setItem(vk!, '0'); sessionStorage.setItem('perf-seeded', '1'); }
      }, [STORAGE_KEY, ws, VIEW_KEY]);
      await page.addInitScript(INSTRUMENT);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      await page.goto('/studio/');
      await expect(page.getByTestId('studio')).toBeVisible();
      const gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'indisponible';
      });
      if (prof.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
      const heapBefore = await heapMb(cdp);
      let jsBytes = 0;
      const onResp = async (r: import('@playwright/test').Response) => {
        if (r.url().endsWith('.js')) jsBytes += (await r.body().catch(() => Buffer.alloc(0))).length;
      };
      page.on('response', (r) => void onResp(r));
      await page.evaluate(() => { (window as unknown as { __kosPerf: PerfState }).__kosPerf.mark = performance.now(); });
      await page.getByTestId('toggle-3d').click();
      await expect(page.getByTestId('studio3d')).toHaveAttribute('data-render', /webgl|fallback/, { timeout: 120_000 });
      await page.waitForFunction(() => (window as unknown as { __kosPerf: PerfState }).__kosPerf.firstDrawAt !== null, null, { timeout: 120_000 });
      const s1 = await st(page);
      const ttff = r1(s1.firstDrawAt! - s1.mark);
      await page.waitForTimeout(500);
      const heapLoaded = await heapMb(cdp);
      const paintedBefore = await painted(page);
      // Orbite scriptée.
      const a = await st(page);
      await page.evaluate(() => { const p = (window as unknown as { __kosPerf: PerfState }).__kosPerf; p.frames = []; p.longs = []; p.rec = true; });
      await orbit(page, 4000);
      await page.evaluate(() => { (window as unknown as { __kosPerf: PerfState }).__kosPerf.rec = false; });
      const b = await st(page);
      const fr = b.frames;
      const dur = fr.length > 1 ? (fr[fr.length - 1]![0] - fr[0]![0]) / 1000 : 0;
      const intervals = fr.slice(1).map((f, i) => f[0] - fr[i]![0]);
      const rendered = fr.filter((f) => f[2] > 0).length;
      const renders = b.renders - a.renders;
      const heapOrbit = await heapMb(cdp);
      // Perte puis restauration du contexte.
      const digest0 = await page.getByTestId('studio3d').getAttribute('data-scene-digest');
      const stored0 = await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);
      const lost = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="studio3d-canvas"]') as HTMLCanvasElement | null;
        const gl = (c?.getContext('webgl2') ?? c?.getContext('webgl')) as WebGLRenderingContext | null;
        const ext = gl?.getExtension('WEBGL_lose_context') ?? null;
        (window as unknown as { __kosLose: unknown }).__kosLose = ext;
        if (!ext) return false;
        ext.loseContext();
        return true;
      });
      await page.waitForTimeout(800);
      const msgDuringLoss = (await page.getByTestId('studio3d').innerText()).match(/interrompue|perdu|indisponible/i)?.[0] ?? null;
      const drawsBeforeRestore = (await st(page)).draws;
      await page.evaluate(() => { const e = (window as unknown as { __kosLose: { restoreContext(): void } | null }).__kosLose; e?.restoreContext(); });
      await page.waitForTimeout(1500);
      await orbit(page, 600).catch(() => undefined);
      await page.waitForTimeout(500);
      const drawsAfterRestore = (await st(page)).draws - drawsBeforeRestore;
      const paintedAfter = await painted(page);
      const digest1 = await page.getByTestId('studio3d').getAttribute('data-scene-digest');
      const stored1 = await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);
      const row = {
        label: LABEL, profile: prof.id, fixture: fx, modules: content.layout.modules.length, gpu,
        ttffMs: ttff, js3dBytes: jsBytes, drawCallsPerRender: renders ? Math.round((b.draws - a.draws) / renders) : null,
        trianglesPerRender: renders ? Math.round((b.tris - a.tris) / renders) : null, textureUploads: b.tex,
        orbit: { seconds: r1(dur), rafFrames: fr.length, renderedFramesPerSec: dur ? r1(rendered / dur) : null, frameP50Ms: r1(q(intervals, 0.5)), frameP95Ms: r1(q(intervals, 0.95)), longTasks: b.longs.length, longTaskMsTotal: Math.round(b.longs.reduce((x, y) => x + y, 0)) },
        heapMb: { before3d: heapBefore, after3d: heapLoaded, afterOrbit: heapOrbit },
        contextLoss: { supported: lost, messageDuringLoss: msgDuringLoss, drawsAfterRestore, paintedBefore, paintedAfter, sceneDigestUnchanged: digest0 === digest1, projectUnchanged: stored0 === stored1 },
      };
      results.push(row);
      writeFileSync(`${OUT}/results.json`, `${JSON.stringify(results, null, 2)}\n`);
      await ctx.close();
      expect(row.contextLoss.projectUnchanged).toBe(true);
    });
  }
}

/** Endurance (une fois) : PERF_ENDURANCE_MIN minutes d'orbite sur U, tas JS relevé toutes les 30 s. */
const ENDURANCE = Number(process.env['PERF_ENDURANCE_MIN'] ?? '0');
if (ENDURANCE > 0) {
  test(`${LABEL} endurance ${ENDURANCE} min U`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const content = implantationContent('U', (room) => analyzeRoom(room).frames);
    const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: 'perf-U', draft: content, revisions: [] });
    await page.addInitScript(([k, v, vk]) => { if (!sessionStorage.getItem('perf-seeded')) { localStorage.setItem(k!, v!); localStorage.setItem(vk!, '1'); sessionStorage.setItem('perf-seeded', '1'); } }, [STORAGE_KEY, ws, VIEW_KEY]);
    await page.addInitScript(INSTRUMENT);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto('/studio/');
    await expect(page.getByTestId('studio3d')).toHaveAttribute('data-render', 'webgl', { timeout: 120_000 });
    const samples: { minute: number; heapMb: number; draws: number }[] = [];
    const t0 = Date.now();
    while (Date.now() - t0 < ENDURANCE * 60_000) {
      await orbit(page, 30_000);
      samples.push({ minute: r1((Date.now() - t0) / 60_000)!, heapMb: await heapMb(cdp), draws: (await st(page)).draws });
    }
    writeFileSync(`${OUT}/endurance.json`, `${JSON.stringify({ label: LABEL, fixture: 'U', minutes: ENDURANCE, samples }, null, 2)}\n`);
    await ctx.close();
  });
}
