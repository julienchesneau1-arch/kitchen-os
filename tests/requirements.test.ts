/** Registre des exigences : structure stricte, sinon la matrice générée serait fausse (motifs tronqués, doublons). */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const DISPOSITIONS = new Set(['', 'NOT_RUN', 'BLOCKED', 'NOT_APPLICABLE', 'PARTIAL']);

describe('registre des exigences', () => {
  it('[L2-TRACE-01] 8 champs par ligne, identifiants uniques, lot renseigné, disposition connue et motivée', () => {
    const [header, ...rows] = readFileSync('docs/requirements.csv', 'utf8').trimEnd().split('\n');
    expect(header).toBe('id;source;lot;exigence;statut_exigence;proprietaire;disposition_sans_test;motif');
    const ids = new Set<string>();
    const bad: string[] = [];
    for (const [i, row] of rows.entries()) {
      const f = row.split(';');
      if (f.length !== 8) { bad.push(`ligne ${i + 2} : ${f.length} champs (« ; » dans un texte ?)`); continue; }
      const [id, , lot, exigence, , , disposition, motif] = f as [string, string, string, string, string, string, string, string];
      if (ids.has(id)) bad.push(`${id} : doublon`);
      ids.add(id);
      if (!/^(G0|L\d+(\+|\/L\d+)?|P[0-7]\+?)$/.test(lot)) bad.push(`${id} : lot « ${lot} »`);
      if (!exigence.trim()) bad.push(`${id} : exigence vide`);
      if (!DISPOSITIONS.has(disposition)) bad.push(`${id} : disposition « ${disposition} »`);
      if (disposition && !motif.trim()) bad.push(`${id} : disposition sans motif`);
    }
    expect(bad).toEqual([]);
  });
});
