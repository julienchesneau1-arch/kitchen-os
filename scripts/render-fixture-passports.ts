/**
 * Génère les Passports PDF + JSON et les fiches de ressaisie CSV des fixtures synthétiques dans evidence/passport/.
 * Exécution : npx vitest run --config scripts/vitest.scripts.config.ts (cf. README).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { content, dossierContent, ROOM_FIXTURES, budgetAmount } from '@kitchenos/fixtures';
import { buildJsonExport, buildReentrySheet, buildSnapshot, reentryCsv, renderPassportPdf } from '@kitchenos/passport';
import { applyProposal, generateLayouts } from '@kitchenos/assist';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { it } from 'vitest';

it('render fixture passports', async () => {
  mkdirSync('evidence/passport', { recursive: true });
  for (const [id, room] of Object.entries(ROOM_FIXTURES)) {
    const short = id.split('_')[0]!;
    const c = short === 'F01' ? content(short, room, budgetAmount(short, 15000)) : content(short, room);
    const snapshot = await buildSnapshot({ projectId: `demo-${short}`, revision: 1, content: c, generatedAt: '2026-12-08T12:00:00.000Z' });
    writeFileSync(`evidence/passport/${short}.pdf`, await renderPassportPdf(snapshot, c));
    writeFileSync(`evidence/passport/${short}.json`, JSON.stringify(await buildJsonExport(snapshot, c), null, 2) + '\n');
    writeFileSync(`evidence/passport/${short}-ressaisie.csv`, reentryCsv(buildReentrySheet(snapshot, c)));
  }
  // F10 — dossier complet (découverte, souhaits, sources dont certaines retenues), révision 3 avec historique.
  const c10 = dossierContent();
  const history = [1, 2, 3].map((r) => ({ revision: r, createdAt: `2026-12-0${r}T09:00:00.000Z`, contentChecksum: `sha256:${String(r).repeat(64)}` }));
  const s10 = await buildSnapshot({ projectId: 'demo-F10', revision: 3, content: c10, generatedAt: '2026-12-08T12:00:00.000Z', history });
  writeFileSync('evidence/passport/F10.pdf', await renderPassportPdf(s10, c10));
  writeFileSync('evidence/passport/F10.json', JSON.stringify(await buildJsonExport(s10, c10), null, 2) + '\n');
  // F11 — L3 : F01 + première proposition générée (déterministe), appliquée après confirmation explicite.
  const base = content('F01', ROOM_FIXTURES.F01_RECT);
  const { proposals } = await generateLayouts(base, GENERIC_CATALOG);
  const first = proposals[0];
  if (!first) throw new Error('aucune proposition générée pour F01');
  const applied = await applyProposal(base, first, GENERIC_CATALOG, { confirmed: true, at: '2026-12-08T11:00:00.000Z' });
  if (!applied.ok) throw new Error(`application refusée : ${applied.error}`);
  const s11 = await buildSnapshot({ projectId: 'demo-F11', revision: 1, content: applied.content, generatedAt: '2026-12-08T12:00:00.000Z' });
  writeFileSync('evidence/passport/F11.pdf', await renderPassportPdf(s11, applied.content));
  writeFileSync('evidence/passport/F11.json', JSON.stringify(await buildJsonExport(s11, applied.content), null, 2) + '\n');
  writeFileSync('evidence/passport/F11-ressaisie.csv', reentryCsv(buildReentrySheet(s11, applied.content)));
});
