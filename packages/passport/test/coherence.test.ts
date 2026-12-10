import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import type { ProjectContent } from '@kitchenos/domain';
import { applyProposal, generateLayouts } from '@kitchenos/assist';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { content, layoutCorpus, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { buildScene, sceneDigest, wallAttachment } from '@kitchenos/layout';
import { analyzeRoom } from '@kitchenos/rules';
import { buildJsonExport, buildReentrySheet, buildSnapshot, reentryCsv, renderPassportPdf } from '../src/index';

const AT = '2026-12-08T12:00:00.000Z';

/** Corpus gelé : fixtures F01–F08 traçables + 20 cas du corpus CAT-02, chacun avec sa première proposition appliquée. */
async function frozenCorpus(): Promise<{ id: string; c: ProjectContent }[]> {
  const rooms = [
    ...(['F01_RECT', 'F02_L', 'F04_TRAPEZOID', 'F06_OPENINGS', 'F08_TECH'] as const).map((k) => ({ id: k.slice(0, 3), room: ROOM_FIXTURES[k] })),
    ...layoutCorpus().map((x) => ({ id: x.id, room: x.room })),
  ];
  const out: { id: string; c: ProjectContent }[] = [];
  for (const r of rooms) {
    const base = content(r.id, r.room);
    const p = (await generateLayouts(base, GENERIC_CATALOG)).proposals[0];
    if (!p) throw new Error(`aucune proposition pour ${r.id}`);
    const a = await applyProposal(base, p, GENERIC_CATALOG, { confirmed: true, at: '2026-12-08T11:00:00.000Z' });
    if (!a.ok) throw new Error(`${r.id} : ${a.error}`);
    out.push({ id: r.id, c: a.content });
  }
  return out;
}

describe('cohérence des attributs critiques (PERF-04)', () => {
  it('[L3-COH-01][PRD-PERF-04][M02-10][V6-T05][V7-08][V9-S08] 100 % de cohérence modèle ↔ scène ↔ export JSON ↔ fiche CSV ↔ PDF sur corpus gelé', async () => {
    const corpus = await frozenCorpus();
    expect(corpus.length).toBe(25);
    let modulesChecked = 0;
    for (const { id, c } of corpus) {
      const analysis = analyzeRoom(c.room);
      const digest = await sceneDigest(buildScene(c, { frames: analysis.frames, trace: analysis.trace }));
      const snapshot = await buildSnapshot({ projectId: `coh-${id}`, revision: 1, content: c, generatedAt: AT });
      // Scène : même empreinte que celle de l'instantané (donc que la 2D et la 3D, qui lisent la même scène).
      expect(snapshot.layout.sceneDigest, id).toBe(digest);
      expect(snapshot.layout.moduleCount, id).toBe(c.layout.modules.length);
      // Export JSON : modules identiques à l'octet (canonique) au modèle.
      const json = await buildJsonExport(snapshot, c);
      expect(JSON.stringify(json.content.layout.modules), id).toBe(JSON.stringify(c.layout.modules));
      // Fiche de ressaisie : une ligne par module, cotes et abscisse identiques.
      const sheet = buildReentrySheet(snapshot, c);
      const rows = sheet.rows.filter((r) => r.section === 'module');
      expect(rows.map((r) => r.ref), id).toEqual(c.layout.modules.map((m) => m.id));
      for (const m of c.layout.modules) {
        const r = rows.find((x) => x.ref === m.id)!;
        expect([r.lengthOrWidthMm, r.heightMm, r.sillOrElevationMm, r.depthMm], `${id}/${m.id}`).toEqual(
          [m.widthMm, m.heightMm, m.elevationMm, m.depthMm].map((v) => ({ t: 'num', v })));
        const att = wallAttachment(m, analysis.frames);
        expect(r.fromWallStartMm, `${id}/${m.id}`).toEqual(att ? { t: 'num', v: att.offsetMm } : { t: 'na' });
        expect(r.notes[0], `${id}/${m.id}`).toContain(`x=${m.xMm} y=${m.yMm} mm`);
        modulesChecked++;
      }
      expect(reentryCsv(sheet).split('\n').filter((l) => l.includes(';Module;')).length, id).toBe(c.layout.modules.length);
      // PDF : l'empreinte de scène est inscrite dans les métadonnées.
      const pdf = await PDFDocument.load(await renderPassportPdf(snapshot, c), { updateMetadata: false });
      expect(pdf.getKeywords() ?? '', id).toContain(`scene:${digest}`);
    }
    expect(modulesChecked).toBeGreaterThan(100);
  });
});
