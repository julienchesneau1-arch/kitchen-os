/**
 * Harnais de mesure de la vue 3D (P3a2) — HORS verify. Même méthode avant (baseline) et après :
 * - instrumentation WebGL agnostique du moteur (appels de dessin, triangles, rendus vers l'écran, envois de textures),
 *   installée avant le chargement de la page ;
 * - temps jusqu'à la première image 3D (clic sur « 3D » → premier dessin), octets JS chargés pour la 3D ;
 * - orbite scriptée à la souris (~4 s), intervalles d'image p50 / p95, images rendues par seconde, tâches longues ;
 * - tas JS (CDP, après ramasse-miettes) avant 3D, après première image, après orbite ;
 * - perte puis restauration du contexte WebGL (WEBGL_lose_context) : message, reprise du rendu, projet intact.
 * Profils : 1280×720 DPR 1 sans ralentissement, ×4 et ×6 (CDP), mobile 390×844 DPR 2 ×4.
 * P3b2 : `PERF_PRESET` (point de départ de matières) et `PERF_LIGHT` (ambiance) facultatifs, appliqués au contenu seedé par
 * les commandes pures de @kitchenos/materials ; sans eux, contenu strictement identique aux passes P3a2 / P3b1. Colonnes
 * ajoutées : textures voulues / prêtes, textures GPU, temps jusqu'aux textures prêtes, octets d'images de matières, palier
 * après la 1re image et après l'orbite ; `PERF_TIER` (0, 1, 2) impose un palier pour isoler son coût ; `PERF_WARMUP_MS` ajoute
 * une orbite d'échauffement avant la mesure (régime établi après adaptation ; sans elle, méthode identique à la référence).
 * Environnement : Chromium headless + WebGL logiciel → émulation, NON représentatif d'un appareil physique.
 */
import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { applyPreset, PRESETS, setLight } from '@kitchenos/materials';
import type { ProjectContent } from '@kitchenos/domain';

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
const PRESET = process.env['PERF_PRESET'] ?? null;
const LIGHT = process.env['PERF_LIGHT'] ?? null;
// Palier imposé (`?tier3d=`) pour isoler le coût de chaque niveau ; absent = palier automatique (comportement produit).
const TIER = process.env['PERF_TIER'] ?? null;
if (TIER !== null && !['0', '1', '2'].includes(TIER)) throw new Error('PERF_TIER : 0, 1 ou 2');
// Orbite d'échauffement facultative avant la mesure (régime établi après adaptation du palier) ; 0 = méthode de la référence.
const WARMUP_MS = Number(process.env['PERF_WARMUP_MS'] ?? '0');
const STORAGE_KEY = 'kitchenos.l1.workspace';

/** Contenu de mesure : fixture d'implantation, puis matières et ambiance seulement si demandées. */
function seeded(fx: ImplantationId): ProjectContent {
  let c = implantationContent(fx, (room) => analyzeRoom(room).frames);
  for (const [on, edit] of [[PRESET, (x: ProjectContent) => applyPreset(x, PRESET)], [LIGHT, (x: ProjectContent) => setLight(x, LIGHT)]] as const) {
    if (!on) continue;
    const r = edit(c);
    if (!r.ok) throw new Error(r.error);
    c = r.content;
  }
  return c;
}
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
      const content = seeded(fx);
      const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: `perf-${fx}`, draft: content, revisions: [] });
      await page.addInitScript(([k, v, vk]) => {
        if (!sessionStorage.getItem('perf-seeded')) { localStorage.setItem(k!, v!); localStorage.setItem(vk!, '0'); sessionStorage.setItem('perf-seeded', '1'); }
      }, [STORAGE_KEY, ws, VIEW_KEY]);
      await page.addInitScript(INSTRUMENT);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      await page.goto(TIER === null ? '/studio/' : `/studio/?tier3d=${TIER}`);
      await expect(page.getByTestId('studio')).toBeVisible();
      const gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'indisponible';
      });
      if (prof.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
      const heapBefore = await heapMb(cdp);
      let jsBytes = 0;
      let texBytes = 0;
      const onResp = async (r: import('@playwright/test').Response) => {
        if (r.url().endsWith('.js')) jsBytes += (await r.body().catch(() => Buffer.alloc(0))).length;
        else if (r.url().includes('/materials/')) texBytes += (await r.body().catch(() => Buffer.alloc(0))).length;
      };
      page.on('response', (r) => void onResp(r));
      await page.evaluate(() => { (window as unknown as { __kosPerf: PerfState }).__kosPerf.mark = performance.now(); });
      await page.getByTestId('toggle-3d').click();
      await expect(page.getByTestId('studio3d')).toHaveAttribute('data-render', /webgl|fallback/, { timeout: 120_000 });
      await page.waitForFunction(() => (window as unknown as { __kosPerf: PerfState }).__kosPerf.firstDrawAt !== null, null, { timeout: 120_000 });
      const s1 = await st(page);
      const ttff = r1(s1.firstDrawAt! - s1.mark);
      // Textures (P3b2) : chargement progressif après la première image en couleurs unies.
      const v3 = page.getByTestId('studio3d');
      let texReadyMs: number | null = null;
      // Les 5 points de départ utilisent au moins un aspect texturé : l'état « ready » ou « partial » est attendu
      // (palier 2 imposé : couleurs moyennes seulement, aucune texture → « none »).
      if (PRESET) {
        const want = TIER === '2' ? ['none'] : ['ready', 'partial'];
        await page.waitForFunction((w) => w.includes(document.querySelector('[data-testid="studio3d"]')?.getAttribute('data-textures-ready') ?? ''), want, { timeout: 120_000 });
        texReadyMs = r1((await page.evaluate(() => performance.now())) - s1.mark);
      }
      const tierFirst = await v3.getAttribute('data-tier');
      const texture = {
        state: await v3.getAttribute('data-textures-ready'), files: await v3.getAttribute('data-textures'), gpuTextures: Number(await v3.getAttribute('data-gpu-textures')),
        light: await v3.getAttribute('data-light'), looks: Number(await v3.getAttribute('data-looks')), readyMs: texReadyMs, bytes: texBytes,
      };
      await page.waitForTimeout(500);
      const heapLoaded = await heapMb(cdp);
      const paintedBefore = await painted(page);
      if (WARMUP_MS > 0) { await orbit(page, WARMUP_MS); await page.waitForTimeout(500); }
      const tierWarm = await v3.getAttribute('data-tier');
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
      const tierOrbit = await v3.getAttribute('data-tier');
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
        label: LABEL, profile: prof.id, fixture: fx, modules: content.layout.modules.length, gpu, preset: PRESET, light: LIGHT, texture,
        tier: { forced: TIER, afterFirstFrame: Number(tierFirst), afterWarmup: Number(tierWarm), afterOrbit: Number(tierOrbit) }, warmupMs: WARMUP_MS,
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

/**
 * Endurance avec bascules de matières (P3b2, une fois) : écran Matières sur U, PERF_TOGGLE_MIN minutes. Toutes les 1,5 s
 * environ, un point de départ et une ambiance changent (cycle des 5 × 3) ; courte orbite entre deux relevés. Toutes les 30 s :
 * tas JS (après ramasse-miettes), textures et géométries GPU (renderer.info), état du cache de matières.
 */
const TOGGLE_MIN = Number(process.env['PERF_TOGGLE_MIN'] ?? '0');
if (TOGGLE_MIN > 0) {
  test(`${LABEL} endurance bascules ${TOGGLE_MIN} min U`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const content = implantationContent('U', (room) => analyzeRoom(room).frames);
    const ws = JSON.stringify({ format: 'kitchenos.workspace/1', projectId: 'perf-U', draft: content, revisions: [] });
    await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('perf-seeded')) { localStorage.setItem(k!, v!); sessionStorage.setItem('perf-seeded', '1'); } }, [STORAGE_KEY, ws]);
    await page.addInitScript(INSTRUMENT);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    // Palier imposé (0 par défaut) : le relevé compare le cache à palier constant ; la descente automatique est mesurée à part.
    await page.goto(`/matieres/?verif3d=1&tier3d=${TIER ?? '0'}`);
    const v3 = page.getByTestId('studio3d');
    await expect(v3).toHaveAttribute('data-render', 'webgl', { timeout: 120_000 });
    type Gpu = { tier: number; textures: number; geometries: number; sceneGeometries: number; hidden: string[]; meshes: number; outline: boolean; light?: string; cache: { textures: number; materials: number; wanted: number; ready: number; errors: number } };
    const gpu = () => page.evaluate(() => (window as unknown as { __kosVerif3d: { state(): Gpu } }).__kosVerif3d.state());
    const settle = () => page.waitForFunction(() => ['ready', 'partial', 'none'].includes(document.querySelector('[data-testid="studio3d"]')?.getAttribute('data-textures-ready') ?? ''), null, { timeout: 120_000 });
    const lights = ['day', 'golden', 'evening'] as const;
    await page.getByTestId('mat-preset-naturelle').click();
    await settle();
    const samples: { minute: number; toggles: number; tier: number; heapMb: number; gpuTextures: number; gpuGeometries: number; sceneGeometries: number; hidden: string; meshes: number; outline: boolean; cache: Gpu['cache'] }[] = [];
    const t0 = Date.now();
    let toggles = 0;
    const sample = async () => {
      await page.getByTestId('mat-preset-naturelle').click();
      await page.getByTestId('mat-light-day').click();
      await settle();
      await page.waitForTimeout(300);
      const g = await gpu();
      samples.push({ minute: r1((Date.now() - t0) / 60_000)!, toggles, tier: g.tier, heapMb: await heapMb(cdp), gpuTextures: g.textures, gpuGeometries: g.geometries, sceneGeometries: g.sceneGeometries, hidden: g.hidden.join('+'), meshes: g.meshes, outline: g.outline, cache: g.cache });
    };
    await sample();
    while (Date.now() - t0 < TOGGLE_MIN * 60_000) {
      const w0 = Date.now();
      while (Date.now() - w0 < 30_000) {
        await page.getByTestId(`mat-preset-${PRESETS[toggles % PRESETS.length]!.id}`).click();
        await page.getByTestId(`mat-light-${lights[toggles % lights.length]!}`).click();
        toggles++;
        await orbit(page, 800);
        await page.waitForTimeout(700);
      }
      await sample();
    }
    // Fin : vue de dessus (aucun mur masqué) → toutes les géométries de la scène sont envoyées au GPU.
    await page.getByTestId('view3d-top').click();
    await page.waitForTimeout(1_000);
    const top = await gpu();
    writeFileSync(`${OUT}/endurance-bascules.json`, `${JSON.stringify({ label: LABEL, fixture: 'U', minutes: TOGGLE_MIN, note: 'relevé toujours sur le même état (naturelle, jour) pour comparer ; three ne compte une géométrie GPU qu’au premier rendu (mur masqué = envoyé au premier regard), d’où l’invariant géométries GPU <= géométries de scène, puis égalité en vue de dessus', samples, vueDessus: { gpuGeometries: top.geometries, sceneGeometries: top.sceneGeometries, hidden: top.hidden.join('+') } }, null, 2)}\n`);
    await ctx.close();
    // Critère déterministe : même état → mêmes textures GPU et même cache ; aucune géométrie GPU hors scène
    // (inégalité à chaque relevé, égalité stricte en vue de dessus) ; scène identique d'un relevé à l'autre.
    const [first, last] = [samples[0]!, samples[samples.length - 1]!];
    expect(last.gpuTextures).toBe(first.gpuTextures);
    for (const x of samples) {
      expect(x.gpuGeometries).toBeLessThanOrEqual(x.sceneGeometries);
      expect(x.sceneGeometries).toBe(first.sceneGeometries);
    }
    expect(top.hidden).toEqual([]);
    expect(top.geometries).toBe(top.sceneGeometries);
    expect(last.cache.textures).toBe(first.cache.textures);
    expect(last.cache.errors).toBe(0);
    expect(last.tier).toBe(first.tier);
  });
}
