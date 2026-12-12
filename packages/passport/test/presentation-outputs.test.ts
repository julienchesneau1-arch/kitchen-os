/**
 * P3b2b — sorties : la présentation (intentions esthétiques) figure au dossier comme INDICATIVE — projet JSON,
 * correspondance W0 « approximative », section PDF dédiée — sans rien changer au plan, à la nomenclature ni aux
 * contrôles. Projet sans présentation : PDF et correspondance identiques à P3b2a.
 */
import { describe, expect, it } from 'vitest';
import type { Presentation, ProjectContent } from '@kitchenos/domain';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { bomCsv, buildSnapshot, buildW0Dossier, renderPassportPdf } from '../src/index';
import { pdfText } from './pdf-text';

const AT = '2026-12-11T12:00:00.000Z';
function project(presentation?: Presentation): ProjectContent {
  const base = content('F01', ROOM_FIXTURES.F01_RECT);
  const c = withLayout(base, placeModules(analyzeRoom(base.room).frames, [
    { id: 'mod-1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
    { id: 'mod-2', variantId: 'gen-base-600-drawers', wall: 0, offsetMm: 600 },
  ]));
  return presentation ? { ...c, presentation } : c;
}
const PRES: Presentation = {
  version: 1, light: 'golden', active: 1,
  schemes: [
    { name: 'Variante 1', assign: [{ surface: 'fronts', scope: 'all', choice: { appearance: 'uni-sauge', finish: 'satin' } }] },
    { name: 'Chêne', assign: [
      { surface: 'walls', scope: 'all', choice: { appearance: 'enduit-clair' } },
      { surface: 'fronts', scope: 'module:mod-2', choice: { appearance: 'noyer', finish: 'matt', grain: 'horizontal' } },
      { surface: 'fronts', scope: 'all', choice: { appearance: 'chene-clair', finish: 'matt', grain: 'vertical' } },
      { surface: 'splashback', scope: 'all', choice: { appearance: 'peinture-craie' } },
    ] },
  ],
};

describe('P3b2b — intentions de matières au dossier', () => {
  it('[PRD-G5-11][PRD-G5-13] PDF : section « Intentions de matières (indicatives) » par variante, ordonnée, avec réserves ; sans présentation, aucune mention', async () => {
    const text = async (c: ProjectContent) => {
      const snapshot = await buildSnapshot({ projectId: 'proj-mat', revision: 1, content: c, generatedAt: AT });
      return pdfText(await renderPassportPdf(snapshot, c)).join(' ');
    };
    const t0 = await text(project());
    expect(t0).not.toMatch(/Intentions de matières|Aspect /);
    const t1 = await text(project(PRES));
    expect(t1).toMatch(/Intentions de matières \(indicatives\)/);
    expect(t1).toMatch(/ni matière réelle, ni produit, ni épaisseur/);
    expect(t1).toMatch(/Ambiance lumineuse de présentation : fin de journée\./);
    expect(t1).toMatch(/Chêne \(affichée\)/);
    // Ordre : surface (façades avant crédence et murs), puis portée (toute la cuisine avant le meuble).
    const i = (s: string) => t1.indexOf(s);
    expect(i('Façades — toute la cuisine : Aspect chêne clair, mat, veinage vertical.')).toBeGreaterThan(-1);
    expect(i('Façades — meuble mod-2 : Aspect noyer, mat, veinage horizontal.')).toBeGreaterThan(i('Façades — toute la cuisine'));
    expect(i('Crédence — toute la cuisine')).toBeGreaterThan(i('Façades — meuble mod-2'));
    expect(t1).toMatch(/peinture du mur : pas de crédence rapportée/i);
    expect(i('Murs — toute la cuisine')).toBeGreaterThan(i('Crédence — toute la cuisine'));
  });

  it('[PRD-G5-11][V9-S09] W0 : projet JSON porte la présentation, correspondance « approximative » ; plan SVG et nomenclature identiques avec ou sans', async () => {
    const without = project();
    const withP = project(PRES);
    const d0 = await buildW0Dossier({ projectId: 'proj-mat', revision: 1, content: without, generatedAt: AT, view3dPng: null });
    const d1 = await buildW0Dossier({ projectId: 'proj-mat', revision: 1, content: withP, generatedAt: AT, view3dPng: null });
    const fin = (d: typeof d0) => d.manifest.mapping.find((m) => m.concept === 'Finitions, matières');
    expect(fin(d0)).toMatchObject({ status: 'OMITTED', file: null });
    expect(fin(d1)).toMatchObject({ status: 'APPROXIMATE', file: 'project_json' });
    const json = (d: typeof d0) => JSON.parse(new TextDecoder().decode(d.files.find((f) => f.name.endsWith('.kitchenos.json'))!.bytes)) as { content: ProjectContent; sceneDigest: string };
    expect(json(d1).content.presentation).toEqual(PRES);
    expect(json(d0).content.presentation).toBeUndefined();
    expect(json(d1).sceneDigest).toBe(json(d0).sceneDigest);
    const frames = analyzeRoom(without.room).frames;
    expect(bomCsv(withP, 'rev', frames)).toBe(bomCsv(without, 'rev', frames));
    // Le plan ne diffère que par l'identifiant de révision qu'il porte (le contenu, présentation comprise, est empreint).
    const svg = (d: typeof d0) => new TextDecoder().decode(d.files.find((f) => f.name.endsWith('.svg'))!.bytes).split(d.manifest.revisionId).join('REV');
    expect(d1.manifest.revisionId).not.toBe(d0.manifest.revisionId);
    expect(svg(d1)).toBe(svg(d0));
  });
});
