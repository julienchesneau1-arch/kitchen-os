/**
 * P3b2a — sorties : nomenclature W0 `/2` (composition de façade, système de prise) et ligne PDF, toujours dites
 * génériques ; projet sans choix = colonnes NON_RENSEIGNEE, PDF sans ligne supplémentaire.
 */
import { describe, expect, it } from 'vitest';
import type { CompositionId, ProjectContent } from '@kitchenos/domain';
import { content, LAYOUT_FIXTURE_TIME, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { frontFromComposition } from '@kitchenos/catalog';
import { analyzeRoom } from '@kitchenos/rules';
import { BOM_COLUMNS, bomCsv, buildSnapshot, renderPassportPdf, W0_BOM_FORMAT } from '../src/index';
import { pdfText } from './pdf-text';

const AT = '2026-12-11T12:00:00.000Z';
function project(choice: { readonly comp?: CompositionId; readonly gorge?: boolean } = {}): ProjectContent {
  const base = content('F01', ROOM_FIXTURES.F01_RECT);
  const c = withLayout(base, placeModules(analyzeRoom(base.room).frames, [
    { id: 'mod-1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
    { id: 'mod-2', variantId: 'gen-base-600-drawers', wall: 0, offsetMm: 600 },
  ]));
  const modules = c.layout.modules.map((m) => (m.id === 'mod-1' && choice.comp ? { ...m, front: frontFromComposition(m, choice.comp, LAYOUT_FIXTURE_TIME) } : m));
  return { ...c, layout: { ...c.layout, modules, ...(choice.gorge ? { frontSystem: { handle: 'gorge' as const, source: 'user_generic' as const } } : {}) } };
}
const rows = (csv: string) => csv.replace(/^﻿/, '').trim().split('\r\n').map((l) => l.split(';'));

describe('P3b2a — nomenclature W0 /2 et PDF', () => {
  it('[PRD-G5-02][PRD-G5-05] nomenclature /2 : 2 colonnes ajoutées en fin de ligne ; choix = libellé « générique, à valider » ; sans choix = NON_RENSEIGNEE', () => {
    expect(W0_BOM_FORMAT).toBe('kitchenos.bom-fonctionnelle/2');
    expect(BOM_COLUMNS.slice(-3)).toEqual(['statut_dimensions', 'composition_facade', 'systeme_prise']);
    const c0 = project();
    const r0 = rows(bomCsv(c0, 'rev', analyzeRoom(c0.room).frames));
    expect(r0.every((r) => r.length === BOM_COLUMNS.length)).toBe(true);
    expect(r0.slice(1, 3).map((r) => r.slice(-2))).toEqual([['NON_RENSEIGNEE', 'NON_RENSEIGNE'], ['NON_RENSEIGNEE', 'NON_RENSEIGNE']]);
    expect(r0[3]!.slice(-2)).toEqual(['NON_APPLICABLE', 'NON_APPLICABLE']);
    const c1 = project({ comp: 'drawer3', gorge: true });
    const r1 = rows(bomCsv(c1, 'rev', analyzeRoom(c1.room).frames));
    expect(r1[1]!.slice(-2)).toEqual(['3 tiroirs (générique, à valider)', 'Gorge (générique, à valider)']);
    expect(r1[2]!.slice(-2)).toEqual(['NON_RENSEIGNEE', 'Gorge (générique, à valider)']);
    // Aucune colonne de prix ni référence attribuée.
    expect(BOM_COLUMNS.some((c) => /prix|price|sku/i.test(c))).toBe(false);
    expect(r1.slice(1).every((r) => r[BOM_COLUMNS.indexOf('reference_fabricant')] === 'NON_ATTRIBUEE')).toBe(true);
  });

  it('[PRD-G5-02] PDF : ligne module « composition générique, à valider » et système de prise avec mention gorge ; sans choix, aucune mention', async () => {
    const text = async (c: ProjectContent) => {
      const snapshot = await buildSnapshot({ projectId: 'proj-fc', revision: 1, content: c, generatedAt: AT });
      return pdfText(await renderPassportPdf(snapshot, c)).join(' ');
    };
    const t0 = await text(project());
    expect(t0).not.toMatch(/composition générique|Système de prise/);
    const t1 = await text(project({ comp: 'drawer1_pullout2', gorge: true }));
    expect(t1).toMatch(/façade 1 tiroir \+ 2 coulissants \(composition générique, à valider\)/);
    expect(t1).toMatch(/Système de prise choisi : gorge \(générique, à valider avec votre concepteur ; incidence possible sur les hauteurs/);
  });
});
