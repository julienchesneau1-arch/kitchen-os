import { describe, expect, it } from 'vitest';
import type { ProjectContent } from '@kitchenos/domain';
import { budgetAmount, content, ROOM_FIXTURES } from '@kitchenos/fixtures';
import {
  buildReentrySheet,
  buildSnapshot,
  csvField,
  REENTRY_COLUMNS,
  REENTRY_FORMAT,
  reentryCsv,
  renderPassportPdf,
  rowCells,
} from '../src/index';
import { pdfText } from './pdf-text';

const AT = '2026-12-08T12:00:00.000Z';

async function sheetOf(c: ProjectContent, revision = 2) {
  const snapshot = await buildSnapshot({ projectId: 'proj-demo', revision, content: c, generatedAt: AT });
  return { snapshot, sheet: buildReentrySheet(snapshot, c) };
}

/** Lignes de données du CSV (après l'en-tête de colonnes), découpées naïvement : valable pour les fixtures. */
function dataRows(csv: string): string[][] {
  const lines = csv.replace(/^﻿/, '').split('\r\n');
  const h = lines.indexOf(REENTRY_COLUMNS.join(';'));
  return lines.slice(h + 1).filter(Boolean).map((l) => l.split(';'));
}

describe('Fiche de ressaisie — contenu', () => {
  it('[L1-RS-01] ordre de saisie : pièce, murs dans l’ordre du relevé, puis ouvertures triées par mur et position', async () => {
    const { sheet } = await sheetOf(content('F01', ROOM_FIXTURES.F01_RECT, budgetAmount('F01', 15000)));
    expect(sheet.rows.map((r) => `${r.section}:${r.ref}`)).toEqual([
      'room:room-F01', 'wall:w1', 'wall:w2', 'wall:w3', 'wall:w4', 'opening:win1', 'opening:door1',
    ]);
    expect(sheet.rows.map((r) => r.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const cells = sheet.rows.map(rowCells);
    expect(cells[1]!.slice(5, 11)).toEqual(['', '4000', '', '', '', '90']);
    // Fenêtre du mur 1 : 1500 depuis le début, 1200 de large, 1150 de haut, allège 1050.
    expect(cells[5]!.slice(2, 9)).toEqual(['Mur 1', 'win1', 'Fenêtre', '1500', '1200', '1150', '1050']);
    expect(cells[5]![11]).toBe('vers la pièce, charnière côté fin du mur');
    expect(sheet.warnings).toEqual([]);
  });

  it('[L1-RS-02] tri total des ouvertures (F06) : mur 1 par position, puis mur 2, puis mur 3', async () => {
    const { sheet } = await sheetOf(content('F06', ROOM_FIXTURES.F06_OPENINGS));
    expect(sheet.rows.filter((r) => r.section === 'opening').map((r) => r.ref)).toEqual(['swingU', 'sillU', 'out1', 'ovl1', 'ovl2']);
  });

  it('[L1-RS-03] inconnu ≠ 0 : cote, sens et allège inconnus rendus « INCONNU », motif en remarque', async () => {
    const f06 = await sheetOf(content('F06', ROOM_FIXTURES.F06_OPENINGS));
    const swingU = rowCells(f06.sheet.rows.find((r) => r.ref === 'swingU')!);
    const sillU = rowCells(f06.sheet.rows.find((r) => r.ref === 'sillU')!);
    expect(swingU[11]).toBe('INCONNU');
    expect(sillU[8]).toBe('INCONNU');
    expect(sillU[12]).toContain('INCONNU : non mesuré');

    const f09 = await sheetOf(content('F09', ROOM_FIXTURES.F09_INCOMPLETE));
    const w2 = rowCells(f09.sheet.rows.find((r) => r.ref === 'w2')!);
    const ceiling = rowCells(f09.sheet.rows.find((r) => r.section === 'room')!);
    expect(w2[6]).toBe('INCONNU');
    expect(ceiling[7]).toBe('INCONNU');
    expect([...w2, ...ceiling]).not.toContain('0');
  });

  it('[L1-RS-04] aucun ajustement silencieux : relevé non fermé (F03) et tracé incomplet (F09) signalés en tête', async () => {
    const f03 = await sheetOf(content('F03', ROOM_FIXTURES.F03_L_GAP));
    expect(f03.sheet.warnings[0]).toBe(
      'Relevé non fermé : écart de 150 mm entre la fin du dernier mur et le début du premier. Ne pas ressaisir sans vérification sur place.',
    );
    // Les cotes saisies restent celles du relevé (3200), pas une valeur « corrigée ».
    expect(rowCells(f03.sheet.rows.find((r) => r.ref === 'w6')!)[6]).toBe('3200');
    const f09 = await sheetOf(content('F09', ROOM_FIXTURES.F09_INCOMPLETE));
    expect(f09.sheet.warnings.join('\n')).toMatch(/tracé interrompu par une cote ou un angle inconnu/);
    // F09 : 2 inconnues dans le relevé (mur 2, plafond) ; le budget inconnu n'est pas compté ici.
    expect(f09.sheet.warnings).toContain('2 valeur(s) inconnue(s) : marquées INCONNU, à relever sur place.');
    const f08 = await sheetOf(content('F08', ROOM_FIXTURES.F08_TECH));
    expect(f08.sheet.warnings.join('\n')).not.toMatch(/inconnue/);
  });

  it('[L1-RS-05] angle non entier : affichage arrondi déclaré, valeur saisie conservée en remarque', async () => {
    const { sheet } = await sheetOf(content('F04', ROOM_FIXTURES.F04_TRAPEZOID));
    const w3 = sheet.rows.find((r) => r.ref === 'w3')!;
    const angle = (w3.endAngleDeg as { t: 'num'; v: number }).v;
    expect(Number.isInteger(angle)).toBe(false);
    const cells = rowCells(w3);
    expect(cells[10]).toBe('106,26');
    expect(cells[12]).toBe(`Angle : affichage arrondi (saisi : ${String(angle).replace('.', ',')})`);
  });

  it('[L1-RS-06][V9-S13] éléments fixes, dénivelé et contrôles en échec reportés sur la ligne concernée (F08, F06)', async () => {
    const f08 = await sheetOf(content('F08', ROOM_FIXTURES.F08_TECH));
    expect(f08.sheet.rows.map((r) => r.section)).toEqual([
      'room', 'wall', 'wall', 'wall', 'wall', 'opening', 'obstacle', 'obstacle', 'level_change',
    ]);
    const rad = rowCells(f08.sheet.rows.find((r) => r.ref === 'rad1')!);
    expect(rad.slice(4, 10)).toEqual(['Radiateur', '1600', '1000', '600', '150', '100']);
    const f06 = await sheetOf(content('F06', ROOM_FIXTURES.F06_OPENINGS));
    expect(rowCells(f06.sheet.rows.find((r) => r.ref === 'out1')!)[12]).toBe('À corriger : L’ouverture tient dans son mur (R-OPEN-001)');
  });
});

describe('Fiche de ressaisie — CSV', () => {
  it('[L1-RS-07] CSV : BOM UTF-8, séparateur « ; », CRLF, révision et empreinte en tête', async () => {
    const { snapshot, sheet } = await sheetOf(content('F01', ROOM_FIXTURES.F01_RECT));
    const csv = reentryCsv(sheet);
    expect(csv.startsWith('﻿# Format;kitchenos.reentry-sheet/0.2\r\n')).toBe(true);
    expect(csv).toContain(`\r\n# Révision;2\r\n# Empreinte du contenu;${snapshot.contentChecksum}\r\n`);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.replace(/\r\n/g, '')).not.toMatch(/\n/);
    expect(dataRows(csv)).toHaveLength(sheet.rows.length);
    expect(sheet.format).toBe(REENTRY_FORMAT);
  });

  it('[L1-RS-08] déterminisme : mêmes entrées → même CSV, octet pour octet', async () => {
    const c = content('F08', ROOM_FIXTURES.F08_TECH);
    const a = reentryCsv((await sheetOf(c)).sheet);
    const b = reentryCsv((await sheetOf(structuredClone(c))).sheet);
    expect(a).toBe(b);
  });

  it('[L1-RS-09] textes saisis neutralisés (formules tableur) et guillemets échappés', async () => {
    expect(csvField('=HYPERLINK("http://x")', true)).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvField('+33', true)).toBe("'+33");
    expect(csvField('-20', false)).toBe('-20');
    expect(csvField('a;b', false)).toBe('"a;b"');
    const base = content('F01', ROOM_FIXTURES.F01_RECT);
    const evil: ProjectContent = {
      ...base,
      name: '@SUM(A1)',
      room: { ...base.room, walls: base.room.walls.map((w, i) => (i === 0 ? { ...w, label: '=1+1' } : w)) },
    };
    const csv = reentryCsv((await sheetOf(evil)).sheet);
    expect(csv).toContain("# Projet;'@SUM(A1)\r\n");
    expect(csv).toContain(";'=1+1;w1;");
    expect(csv).not.toMatch(/;=1\+1;/);
  });

  it('[L1-RS-10] format neutre : aucun nom de logiciel tiers, aucun prix', async () => {
    for (const [id, room] of Object.entries(ROOM_FIXTURES)) {
      const csv = reentryCsv((await sheetOf(content(id.split('_')[0]!, room))).sheet);
      expect(csv).not.toMatch(/winner|compusoft|cyncly/i);
      expect(csv).not.toMatch(/\bprix\b|EUR|€/);
    }
  });
});

describe('Fiche de ressaisie — PDF', () => {
  it('[L1-RS-11] le Passport PDF contient la fiche de ressaisie avec les cotes saisies et les inconnus', async () => {
    const c = content('F06', ROOM_FIXTURES.F06_OPENINGS);
    const snapshot = await buildSnapshot({ projectId: 'proj-demo', revision: 2, content: c, generatedAt: AT });
    const txt = pdfText(await renderPassportPdf(snapshot, c)).join('\n');
    expect(txt).toContain('Fiche de ressaisie');
    expect(txt).toContain('Relevé rangé dans un ordre de saisie générique');
    expect(txt).toContain('swingU');
    expect(txt).toContain('INCONNU');
    expect(txt).not.toMatch(/winner/i);
  });
});
