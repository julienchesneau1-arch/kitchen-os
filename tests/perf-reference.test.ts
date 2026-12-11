/**
 * Référence de performance 3D (Julien, clôture P3a2) : les 48 mesures avant / après de P3a2 sont la base de comparaison de
 * toutes les passes 3D suivantes. Elles sont figées : empreintes sha256 dans `evidence/perf/REFERENCE.json`, refus d'écriture
 * dans le harnais. Mesures d'émulation (Chromium headless + SwiftShader) : aucune valeur n'est acquise sur appareil réel.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
interface Reference { pass: string; environment: string; frozenDirs: string[]; sha256: Record<string, string> }
const ref = JSON.parse(readFileSync(join(ROOT, 'evidence/perf/REFERENCE.json'), 'utf8')) as Reference;
const PROFILES = ['desktop', 'modeste-x4', 'modeste-x6', 'mobile-x4'];
const FIXTURES = ['LIN', 'L', 'U', 'ILOT', 'OBL', 'STRESS100'];

describe('référence de performance 3D figée (P3a2)', () => {
  it('[PRD-G3-06] 48 mesures avant / après intactes (sha256), grille complète 4 profils × 6 implantations, environnement étiqueté', () => {
    expect(ref.environment).toMatch(/SwiftShader/);
    expect(ref.frozenDirs).toEqual(['evidence/perf/p3a/baseline', 'evidence/perf/p3a/apres']);
    for (const [path, sum] of Object.entries(ref.sha256)) {
      expect(createHash('sha256').update(readFileSync(join(ROOT, path))).digest('hex'), path).toBe(sum);
    }
    let cells = 0;
    for (const dir of ref.frozenDirs) {
      const rows = JSON.parse(readFileSync(join(ROOT, dir, 'results.json'), 'utf8')) as
        { profile: string; fixture: string; drawCallsPerRender: number | null; contextLoss: { projectUnchanged: boolean } }[];
      expect(new Set(rows.map((r) => `${r.profile}:${r.fixture}`))).toEqual(new Set(PROFILES.flatMap((p) => FIXTURES.map((f) => `${p}:${f}`))));
      for (const r of rows) {
        expect(r.drawCallsPerRender, `${dir} ${r.profile} ${r.fixture}`).not.toBeNull();
        expect(r.contextLoss.projectUnchanged).toBe(true);
      }
      cells += rows.length;
    }
    expect(cells).toBe(48);
  });
});
