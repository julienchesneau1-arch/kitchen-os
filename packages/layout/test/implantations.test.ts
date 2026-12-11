import { describe, expect, it } from 'vitest';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import { IMPLANTATIONS, implantationContent } from '@kitchenos/fixtures';
import type { ImplantationId } from '@kitchenos/fixtures';
import { analyzeRoom, DEFAULT_PARAMS, evaluateLayout } from '@kitchenos/rules';
import { buildScene, exteriorDimensions, exteriorOptions, planSymbols } from '../src/index';

const IDS = Object.keys(IMPLANTATIONS) as ImplantationId[];

describe('implantations de référence fictives (P3a1)', () => {
  it('[L7-IMP-01] linéaire, L, U, îlot, biais et charge : aucun conflit certain (FAIL), charge = 100 modules', () => {
    for (const id of IDS) {
      const c = implantationContent(id, (r) => analyzeRoom(r).frames);
      const fails = evaluateLayout(c, analyzeRoom(c.room), DEFAULT_PARAMS, GENERIC_CATALOG).filter((r) => r.status === 'FAIL');
      expect(fails.map((r) => `${r.ruleId}:${r.subject.id}`), id).toEqual([]);
      expect(c.layout.modules.length, id).toBeGreaterThan(5);
      expect(c.name).toMatch(/^Exemple fictif — /);
    }
    expect(implantationContent('STRESS100', (r) => analyzeRoom(r).frames).layout.modules.length).toBe(100);
  });

  it('[PRD-G2-02][PRD-G2-03][L7-IMP-02] chaque implantation : cotes extérieures exactes et sans chevauchement, symboles dans les emprises', () => {
    for (const id of IDS) {
      const c = implantationContent(id, (r) => analyzeRoom(r).frames);
      const scene = buildScene(c, analyzeRoom(c.room));
      const ext = exteriorDimensions(scene, exteriorOptions(60));
      expect(ext.collisions, id).toBe(0);
      expect(ext.chains.length, id).toBeGreaterThanOrEqual(scene.walls.length);
      for (const ch of ext.chains) {
        expect(Math.abs(ch.segments.reduce((a, s) => a + s.valueMm, 0) - ch.totalMm)).toBeLessThan(1e-6);
        // Jeu sub-millimétrique (biais, poses au mm entier) : valeur exacte affichée, jamais « ≈ 0 » muet.
        for (const s of ch.segments) expect(s.label.text, `${id} ${ch.wallId}`).not.toMatch(/(^|: )≈ 0$/);
      }
      const drawn = scene.modules.filter((m) => planSymbols(m).primitives.length > 0).length;
      if (id !== 'STRESS100') expect(drawn, id).toBeGreaterThan(0);
    }
  });
});
