/**
 * P3a1 — la W0 SVG et le PDF consomment la MÊME cotation extérieure et les MÊMES symboles que la couche
 * géométrique (`@kitchenos/layout`) : aucune seconde source de cotes (PRD-G2-02, PRD-G2-03).
 */
import { describe, expect, it } from 'vitest';
import { IMPLANTATIONS, implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { buildScene, exteriorDimensions, exteriorOptions, planSymbols, SYMBOL_FR } from '@kitchenos/layout';
import { buildSnapshot, chooseLayoutScale, EXTERIOR_LEGEND, planSvg, renderPassportPdf } from '../src/index';
import { pdfText } from './pdf-text';

const IDS = Object.keys(IMPLANTATIONS) as ImplantationId[];
const sceneOf = (id: ImplantationId) => {
  const c = implantationContent(id, (r) => analyzeRoom(r).frames);
  return { c, scene: buildScene(c, analyzeRoom(c.room)) };
};
const attrs = (svg: string, re: RegExp): string[] => [...svg.matchAll(re)].map((m) => m[1]!);

describe('plan W0 SVG et PDF : projection de la scène canonique (P3a1)', () => {
  it('[PRD-G2-02][L7-W0-01] W0 SVG : chaînes et valeurs identiques à exteriorDimensions, toutes dans le cadre', () => {
    for (const id of IDS) {
      const { scene } = sceneOf(id);
      const svg = planSvg(scene, 'rev-t', 'sha256:00', 't');
      const span = Math.max(...scene.walls.flatMap((w) => [w.a.x, w.b.x])) - Math.min(...scene.walls.flatMap((w) => [w.a.x, w.b.x]));
      const spanY = Math.max(...scene.walls.flatMap((w) => [w.a.y, w.b.y])) - Math.min(...scene.walls.flatMap((w) => [w.a.y, w.b.y]));
      const ext = exteriorDimensions(scene, exteriorOptions((Math.max(span, spanY, 1000) / 40) * 0.7));
      // Valeurs exactes écrites = segments de la couche géométrique, dans le même ordre.
      const written = attrs(svg, /<text data-value-mm="([^"]+)"/g).map(Number);
      const expected = ext.chains.flatMap((ch) => ch.segments.map((s) => Math.round(s.valueMm * 10) / 10));
      expect(written, id).toEqual(expected);
      expect(attrs(svg, /data-chain-role="([a-z]+)"/g), id).toEqual(ext.chains.map((ch) => ch.role));
      // Cadre : toutes les étiquettes et lignes de cote sont dans la viewBox.
      const [vx, vy, vw, vh] = attrs(svg, /viewBox="([^"]+)"/g)[0]!.split(' ').map(Number) as [number, number, number, number];
      const b = ext.bounds!;
      expect(b.minX, id).toBeGreaterThanOrEqual(vx);
      expect(b.maxX, id).toBeLessThanOrEqual(vx + vw);
      expect(-b.maxY, id).toBeGreaterThanOrEqual(vy);
      expect(-b.minY, id).toBeLessThanOrEqual(vy + vh);
      expect(svg).toContain(EXTERIOR_LEGEND.slice(0, 40));
    }
  });

  it('[PRD-G2-03][L7-W0-02] W0 SVG : un groupe symbole par module reconnu, nommé en français générique', () => {
    const allowed = new Set(Object.values(SYMBOL_FR));
    for (const id of IDS) {
      const { scene } = sceneOf(id);
      const svg = planSvg(scene, 'rev-t', 'sha256:00', 't');
      const withSymbol = scene.modules.filter((m) => planSymbols(m).primitives.length > 0).map((m) => m.id);
      expect(attrs(svg, /data-role="symbol" data-module-id="([^"]+)"/g), id).toEqual(withSymbol);
      for (const t of attrs(svg, /data-role="symbol"[^>]*><title>([^<]*)<\/title>/g)) for (const n of t.split(', ')) expect(allowed.has(n), n).toBe(true);
    }
  });

  it('[PRD-G2-02][PRD-G3-02][L7-PDF-01] PDF : échelle choisie cotes comprises, chaînes imprimées, légende de provenance', async () => {
    const box = { w: 841.89 - 80, h: 595.28 - 80 - 92 };
    for (const id of ['LIN', 'U', 'OBL'] as const) {
      const { c, scene } = sceneOf(id);
      const sc = chooseLayoutScale(scene, box);
      const k = 72 / 25.4 / sc.denominator;
      expect(sc.bbox.w * k, id).toBeLessThanOrEqual(box.w);
      expect(sc.bbox.h * k, id).toBeLessThanOrEqual(box.h);
      expect(sc.ext.collisions, id).toBe(0);
      const snapshot = await buildSnapshot({ projectId: 'proj-t', revision: 1, content: c, generatedAt: '2026-12-11T12:00:00.000Z' });
      const txt = pdfText(await renderPassportPdf(snapshot, c));
      const printed = new Set(txt);
      // Chaque étiquette de cote est imprimée telle quelle (espaces fines → espace) ; valeur non entière = « env. »,
      // jamais « ~ » ni « ≈ » (absent des polices standard, ambigu avec « − » à l'écran — gate P3a1, PRD-G3-02).
      for (const ch of sc.ext.chains) for (const s of ch.segments) {
        expect(printed.has(s.label.text.replace(/[  ]/g, ' ')), `${id} ${s.label.text}`).toBe(true);
        if (s.label.approx) expect(s.label.text, `${id} ${s.label.title}`).toMatch(/(^|: )env\. /);
      }
      expect(txt.filter((t) => /~|≈/.test(t)), id).toEqual([]);
      expect(txt.join('\n')).toContain('Cotes extérieures calculées depuis la scène');
      expect(txt.join('\n')).toContain('Les cotes du relevé font foi');
    }
    // Pièce F01 4 × 3 m avec trois chaînes : reste à l'échelle normalisée 1:25.
    const lin = chooseLayoutScale(sceneOf('LIN').scene, box);
    expect([lin.standard, lin.denominator]).toEqual([true, 25]);
  });
});
