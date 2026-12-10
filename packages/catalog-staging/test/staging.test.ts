/**
 * Staging R9 sur un CSV SYNTHETIC (aucune donnée fabricant) : provenance par champ, quarantaine, rien de publiable.
 */
import { describe, expect, it } from 'vitest';
import { importR9Candidates, parseCsv, R9_COLUMNS, stagingSummary } from '../src/index';

const H = R9_COLUMNS.join(',');
const CSV = [
  H,
  'SYN-A,S1,SYN-A-U60,exact,base_door_1,[600],720,560,SA1,"cote ""titre"" 805, dessin 770",SILVER,,UNKNOWN',
  'SYN-A,S1,SYN-A-U80,exact,base_door_2,"[800,900]",,,SA1,,SILVER,199,UNKNOWN',
  'SYN-B,std,SB,family,base_door_1,[400],,,SB1,famille,SILVER,,UNKNOWN',
  'SYN-B,std,SBX,pattern,base_door_1,[450],,,SB1,"motif\nsur deux lignes",QUARANTINE,,UNKNOWN',
  'SYN-C,C1,SYN-C-72,exact,base_door_1,[600],72x,,SC1,,GOLD,,AUTHORIZED',
  'SYN-A,S1,SYN-A-U60,exact,base_door_1,[600.5],,,SA1,,SILVER,,UNKNOWN',
  ',S1,,unknown,,,,,,,SILVER,,UNKNOWN',
  'SYN-C,C1,SYN-C-90,exact,base_door_1,[],,,SC1,,SILVER,,UNKNOWN',
].join('\r\n');

describe('staging catalogue R9 (SYNTHETIC)', () => {
  const rep = importR9Candidates(CSV, { file: 'synthetic.csv', importedAt: '2026-12-10T00:00:00.000Z' });
  const at = (row: number) => rep.candidates.find((c) => c.row === row)!;

  it('[L5-STG-01][R9-CAT07][R9-CAT10] import : provenance par champ, vide = null (jamais 0), référence de famille non commandable, rien de publiable', () => {
    expect(rep.headerOk).toBe(true);
    expect(rep.candidates).toHaveLength(8);
    expect(at(9)).toMatchObject({ status: 'SILVER', reasons: [] });
    expect(at(9).widthsMm.value).toBeNull(); // « [] » = non documenté, jamais 0
    const ok = at(2);
    expect(ok.status).toBe('SILVER');
    expect(ok.bodyHeightMm).toEqual({ value: 720, provenance: { file: 'synthetic.csv', row: 2, column: 'bodyHeightMm', declaredSource: 'SA1', importedAt: '2026-12-10T00:00:00.000Z' } });
    expect(ok.notes.value).toBe('cote "titre" 805, dessin 770');
    expect(at(4).bodyHeightMm.value).toBeNull();
    expect(at(4).referenceKind.value).toBe('family');
    expect(at(4).reference.value).toBe('SB'); // jamais complétée en « SB400 »
    for (const c of rep.candidates) expect([c.orderable, c.publishable, c.price, c.rights]).toEqual([false, false, null, 'UNKNOWN']);
  });

  it('[L5-STG-02][R9-CAT06] quarantaine motivée : prix présent (non conservé), statut source, GOLD refusé, droits affirmés, doublon, cotes invalides, champs requis', () => {
    expect(at(3)).toMatchObject({ status: 'QUARANTINE', reasons: ['price_present'], price: null });
    expect(at(3).widthsMm.value).toEqual([800, 900]);
    expect(at(5)).toMatchObject({ status: 'QUARANTINE', reasons: ['status_quarantine_in_source'] });
    expect(at(5).notes.value).toBe('motif\nsur deux lignes');
    expect(at(6).reasons).toEqual(['dimension_invalid', 'gold_not_allowed_in_staging', 'rights_claim_unverified']);
    expect(at(6).bodyHeightMm.value).toBeNull(); // « 72x » n'est pas lu comme 72
    expect(at(7).reasons).toEqual(['widths_invalid', 'duplicate_reference']);
    expect(at(8).reasons).toEqual(['required_field_missing', 'reference_kind_invalid']);
  });

  it('[L5-STG-03] en-tête incomplet → aucun import ; synthèse sans nom ni référence (comptes seulement)', () => {
    const bad = importR9Candidates('manufacturer,reference\nX,Y', { file: 'x.csv', importedAt: '2026-12-10T00:00:00.000Z' });
    expect(bad.headerOk).toBe(false);
    expect(bad.candidates).toEqual([]);
    expect(bad.missingColumns).toContain('price');
    const s = stagingSummary(rep);
    expect(s).toMatchObject({ total: 8, status: { SILVER: 3, QUARANTINE: 5 }, pricesKept: 0, publishable: 0, manufacturers: 4 });
    expect(JSON.stringify(s)).not.toMatch(/SYN-|SB|base_door/);
    expect(parseCsv('a,"b,c"\n\n"d""e",f\n')).toEqual([['a', 'b,c'], ['d"e', 'f']]);
  });
});
