import { describe, expect, it } from 'vitest';
import { contentChecksum } from '@kitchenos/domain';
import { content, dossierContent, ROOM_FIXTURES } from '@kitchenos/fixtures';
import { buildJsonExport, buildSnapshot, dossierOverview, exportFreshness, publishableContent, renderPassportPdf, verifyJsonExport } from '../src/index';
import { pdfText } from './pdf-text';

const AT = '2026-12-08T12:00:00.000Z';
const history = [1, 2].map((r) => ({ revision: r, createdAt: `2026-12-0${r}T09:00:00.000Z`, contentChecksum: `sha256:${String(r).repeat(64)}` }));

async function f10() {
  const c = dossierContent();
  const snapshot = await buildSnapshot({ projectId: 'proj-f10', revision: 2, content: c, generatedAt: AT, history });
  return { c, snapshot, pdf: await renderPassportPdf(snapshot, c) };
}

describe('Passport v2 — dossier revendeur', () => {
  it('[L2-PASS-01][PRD-DOS-01][PRD-S08][V5-U12] aperçu une page : préférences, appareils conservés/remplacés, contraintes, budget, inspirations, à confirmer, consentement', async () => {
    const { c, snapshot, pdf } = await f10();
    const txt = (await pdfText(pdf)).join('\n');
    const p1 = txt.slice(0, txt.indexOf('Synthèse'));
    for (const s of [
      'Aperçu du dossier',
      'Indispensables : Îlot central',
      'Conservés : Lave-vaisselle actuel',
      'Remplacés : Four',
      'Contraintes : Garder la fenêtre dégagée',
      'Budget déclaré : 15 000 EUR TTC',
      'meubles',
      'Inspirations : Cuisine bois clair',
      'à confirmer',
      'Consentement',
    ]) expect(p1).toContain(s);
    // L'aperçu tient sur une page : aucune page « suite », et il précède la synthèse technique.
    expect(txt).not.toContain('Aperçu du dossier (suite)');
    expect(txt.indexOf('Aperçu du dossier')).toBeLessThan(txt.indexOf('Synthèse'));
    const sections = dossierOverview(snapshot, publishableContent(c).content).map((s) => s.title);
    expect(sections).toEqual(['Projet', 'Relevé (déclaré, préliminaire)', 'Préférences', 'Appareils et contraintes', 'Budget et périmètre', 'Sources partagées', 'Consentement']);
  });

  it('[L2-PASS-02][A10][M02-12][PRD-PAR-F] le dossier préserve souhaits, arbitrages, inconnues et l’historique des révisions', async () => {
    const { pdf } = await f10();
    const txt = (await pdfText(pdf)).join('\n');
    expect(txt).toContain('Îlot plutôt que grande table si la place manque');
    expect(txt).toContain('Coin repas pour 4 [Non tranché]');
    expect(txt).toContain('Arrière-cuisine : INCONNU (le client ne sait pas)');
    expect(txt).toContain('Historique des révisions');
    expect(txt).toContain('Révision 2 — 2026-12-02T09:00:00.000Z');
    expect(txt).not.toContain('Révision 3 —'); // révisions postérieures exclues
  });

  it('[L2-PASS-03][PRD-S03][M03-13] sources : seules celles autorisées par le client sont publiées ; les autres sont comptées, jamais exposées', async () => {
    const { c, snapshot, pdf } = await f10();
    const txt = (await pdfText(pdf)).join('\n');
    expect(txt).toContain('https://example.org/inspiration/cuisine-bois-clair');
    expect(txt).not.toContain('example.org/inspiration/privee');
    expect(txt).not.toContain('Photo privée');
    expect(snapshot.withheld).toEqual({ files: 1, inspirations: 1 });
    const exp = await buildJsonExport(snapshot, c);
    const json = JSON.stringify(exp);
    expect(json).not.toContain('privee');
    expect(json).not.toContain('Photo privée');
    expect(await verifyJsonExport(exp)).toEqual({ ok: true });
    // Empreinte de révision (contenu complet) ≠ empreinte publiée (contenu filtré) ; fraîcheur suit la révision.
    expect(snapshot.revisionChecksum).toBe(await contentChecksum(c));
    expect(snapshot.contentChecksum).not.toBe(snapshot.revisionChecksum);
    expect(await exportFreshness(snapshot, { revision: 2, content: c })).toEqual({ status: 'current' });
  });

  it('[L2-PASS-04][A11][V5-U03] aucun profilage : l’instantané ne contient que des champs déclarés ou calculés listés (pas de score, pas de profil)', async () => {
    const { snapshot } = await f10();
    expect(Object.keys(snapshot).sort()).toEqual(
      ['budget', 'contentChecksum', 'counts', 'derived', 'disclaimers', 'generatedAt', 'generator', 'history', 'layout', 'projectId', 'projectName', 'results', 'revision', 'revisionChecksum', 'ruleset', 'schema', 'sourceSchemaVersion', 'technicalExportBlocked', 'unknowns', 'withheld'].sort(),
    );
    expect(JSON.stringify(snapshot)).not.toMatch(/score|profil|persona|segment/i);
    // L3 : `layout` = comptes et empreintes techniques (scène, catalogue, versions de règles), aucun attribut de personne.
    expect(Object.keys(snapshot.layout).sort()).toEqual(['catalog', 'moduleCount', 'rulesets', 'sceneDigest']);
  });

  it('[L2-PASS-05] sans source retenue : contenu publié canoniquement identique à la révision (compatibilité L1)', async () => {
    const c = content('F01', ROOM_FIXTURES.F01_RECT);
    const s = await buildSnapshot({ projectId: 'p', revision: 1, content: c, generatedAt: AT });
    expect(s.contentChecksum).toBe(s.revisionChecksum);
    expect(s.withheld).toEqual({ files: 0, inspirations: 0 });
  });
});
