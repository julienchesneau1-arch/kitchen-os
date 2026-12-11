import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { content, placeModules, ROOM_FIXTURES, withLayout } from '@kitchenos/fixtures';
import type { ModuleSpec } from '@kitchenos/fixtures';
import { analyzeRoom } from '@kitchenos/rules';
import { dot, length, pointInPolygon, sub } from '@kitchenos/geometry';
import type { ProjectContent } from '@kitchenos/domain';
import { buildScene, exteriorDimensions, exteriorOptions, geometryHash, sceneDigest, wallChains } from '../src/index';
import type { Scene } from '../src/index';
import type { Vec2 } from '@kitchenos/geometry';

const OPTS = exteriorOptions(60);

function sceneWith(fixture: keyof typeof ROOM_FIXTURES, specs: readonly ModuleSpec[]): { scene: Scene; c: ProjectContent } {
  const c0 = content(fixture.slice(0, 3), ROOM_FIXTURES[fixture]);
  const a = analyzeRoom(c0.room);
  const c = withLayout(c0, placeModules(a.frames, specs));
  return { scene: buildScene(c, analyzeRoom(c.room)), c };
}

const values = (scene: Scene, wallId: string, role: string) =>
  wallChains(scene).find((ch) => ch.wallId === wallId && ch.role === role)?.segments.map((s) => [Math.round((s.toMm - s.fromMm) * 1000) / 1000, s.kind]);

/** Croisement propre de deux segments (extrémités exclues, tolérance µm). */
function properCross(p0: Vec2, p1: Vec2, q0: Vec2, q1: Vec2): boolean {
  const r = sub(p1, p0);
  const t = sub(q1, q0);
  const den = r.x * t.y - r.y * t.x;
  if (Math.abs(den) < 1e-12) return false;
  const w = sub(q0, p0);
  const a = (w.x * t.y - w.y * t.x) / den;
  const b = (w.x * r.y - w.y * r.x) / den;
  return a > 1e-6 && a < 1 - 1e-6 && b > 1e-6 && b < 1 - 1e-6;
}
/** Le segment entre-t-il dans le polygone convexe (intérieur strict) ? */
function entersConvex(p0: Vec2, p1: Vec2, poly: readonly Vec2[]): boolean {
  const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  return pointInPolygon(p0, poly) || pointInPolygon(p1, poly) || pointInPolygon(mid, poly) || poly.some((a, i) => properCross(p0, p1, a, poly[(i + 1) % poly.length]!));
}
/** Défauts de tracé entre chaînes de murs différents : traits qui se croisent, traits sous une étiquette. */
function strokeDefects(ext: ReturnType<typeof exteriorDimensions>, useLines = false): { crossings: number; underLabel: number } {
  let crossings = 0;
  let underLabel = 0;
  const st = (c: (typeof ext.chains)[number]) => (useLines ? [c.line] : c.strokes);
  ext.chains.forEach((c, i) => ext.chains.forEach((o, j) => {
    if (o.wallId === c.wallId) return;
    if (j > i) for (const a of st(c)) for (const b of st(o)) if (properCross(a[0], a[1], b[0], b[1])) crossings++;
    for (const a of st(c)) for (const sg of o.segments) if (entersConvex(a[0], a[1], sg.label.box)) underLabel++;
  }));
  return { crossings, underLabel };
}

const LINEAR: ModuleSpec[] = [
  { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
  { id: 's1', variantId: 'gen-sink-800', wall: 0, offsetMm: 600 },
  { id: 'd1', variantId: 'gen-dishwasher-600', wall: 0, offsetMm: 1400 },
  { id: 'h1', variantId: 'gen-wall-600', wall: 0, offsetMm: 0 },
];

describe('scene/2 et empreinte géométrique (P3a1)', () => {
  it('[L7-GEO-01] étiquettes et façade recopiées telles quelles ; geometryHash insensible aux libellés, sensible au millimètre', async () => {
    const { scene, c } = sceneWith('F01_RECT', LINEAR);
    expect(scene.format).toBe('kitchenos.scene/2');
    const s1 = scene.modules.find((m) => m.id === 's1')!;
    const src = c.layout.modules.find((m) => m.id === 's1')!;
    expect(s1.tags).toEqual(src.tags);
    expect(s1.frontKind).toBe(src.front.kind);
    expect(s1.frontSpan).toEqual({ fromMm: src.front.spanFromMm, toMm: src.front.spanToMm });
    expect(scene.openings.find((o) => o.id === 'win1')!.swing).toEqual({ side: 'into_room', hinge: 'wall_end' });
    const f06 = sceneWith('F06_OPENINGS', []).scene;
    expect(f06.openings.find((o) => o.id === 'swingU')!.swing).toBeNull(); // inconnu → null, jamais inventé
    const g = await geometryHash(scene);
    const relabelled: Scene = { ...scene, modules: scene.modules.map((m) => ({ ...m, label: `${m.label} (renommé)`, tags: [], state: 'existing' as const })) };
    expect(await geometryHash(relabelled)).toBe(g);
    expect(await sceneDigest(relabelled)).not.toBe(await sceneDigest(scene));
    const moved = buildScene(withLayout(c, c.layout.modules.map((m) => (m.id === 'b1' ? { ...m, xMm: m.xMm + 1 } : m))), analyzeRoom(c.room));
    expect(await geometryHash(moved)).not.toBe(g);
  });
});

describe('chaînes par mur (PRD-G2-02)', () => {
  it('[PRD-G2-02][L7-DIM-01] linéaire F01 : bas, hauts, ouvertures, total ; partition exacte du mur', () => {
    const { scene } = sceneWith('F01_RECT', LINEAR);
    expect(values(scene, 'w1', 'base')).toEqual([[600, 'module'], [800, 'module'], [600, 'module'], [2000, 'gap']]);
    expect(values(scene, 'w1', 'upper')).toEqual([[600, 'module'], [3400, 'gap']]);
    expect(values(scene, 'w1', 'openings')).toEqual([[1500, 'pier'], [1200, 'opening'], [1300, 'pier']]);
    expect(values(scene, 'w1', 'total')).toEqual([[4000, 'total']]);
    // Mur sans module ni ouverture : la longueur seule.
    expect(wallChains(scene).filter((ch) => ch.wallId === 'w2').map((ch) => ch.role)).toEqual(['total']);
    // Ordre de l'intérieur vers l'extérieur.
    expect(wallChains(scene).filter((ch) => ch.wallId === 'w1').map((ch) => ch.role)).toEqual(['base', 'upper', 'openings', 'total']);
  });

  it('[PRD-G2-02][L7-DIM-02] retour d\'angle : un meuble du mur suivant, posé contre l\'angle, est coté sur les deux murs', () => {
    const { scene } = sceneWith('F01_RECT', [{ id: 'c1', variantId: 'gen-base-600', wall: 1, offsetMm: 0 }]);
    expect(values(scene, 'w1', 'base')).toEqual([[3400, 'gap'], [600, 'module']]);
    expect(values(scene, 'w2', 'base')).toEqual([[600, 'module'], [2400, 'gap']]);
  });

  it('[PRD-G2-02][L7-DIM-03] ouvertures qui se chevauchent : chevauchement signalé avec ses deux ouvertures, jamais masqué', () => {
    const { scene } = sceneWith('F06_OPENINGS', []);
    const ch = wallChains(scene).find((x) => x.wallId === 'w3' && x.role === 'openings')!;
    expect(ch.segments.map((s) => [s.toMm - s.fromMm, s.kind])).toEqual([[500, 'pier'], [700, 'opening'], [300, 'overlap'], [300, 'opening'], [2200, 'pier']]);
    expect(ch.segments[2]!.refIds).toEqual(['ovl1', 'ovl2']);
  });

  it('[PRD-G2-02][L7-DIM-04] relevé non fermé ou auto-intersectant : aucune cote (jamais sur un plan non traçable)', () => {
    for (const id of ['F09_INCOMPLETE', 'F05_BOWTIE'] as const) {
      const { scene } = sceneWith(id, []);
      if (scene.traceStatus === 'closed') continue;
      expect(wallChains(scene)).toEqual([]);
      expect(exteriorDimensions(scene, OPTS).chains).toEqual([]);
    }
  });
});

describe('placement des cotes extérieures (PRD-G2-02)', () => {
  it('[PRD-G2-02][L7-DIM-05] mur oblique F04 : chaîne parallèle au mur, hors de la pièce, valeurs non entières marquées « ≈ »', () => {
    const { scene } = sceneWith('F04_TRAPEZOID', [{ id: 'o1', variantId: 'gen-base-600', wall: 3, offsetMm: 400 }]);
    const ext = exteriorDimensions(scene, OPTS);
    expect(ext.collisions).toBe(0);
    const room = scene.walls.map((w) => w.a);
    const w4 = scene.walls[3]!;
    const dir = sub(w4.b, w4.a);
    const L = length(dir);
    const chains = ext.chains.filter((c) => c.wallId === w4.id);
    expect(chains.map((c) => c.role)).toEqual(['base', 'total']);
    for (const ch of chains) {
      const d = sub(ch.line[1], ch.line[0]);
      expect(Math.abs(dot(d, dir) / (length(d) * L))).toBeCloseTo(1, 9);
      for (const s of ch.segments) expect(pointInPolygon(s.label.at, room)).toBe(false);
      const sum = ch.segments.reduce((acc, s) => acc + s.valueMm, 0);
      expect(Math.abs(sum - ch.totalMm)).toBeLessThan(1e-6);
      for (const s of ch.segments) {
        const integral = Math.abs(s.valueMm - Math.round(s.valueMm)) < 0.0005;
        expect(s.label.approx).toBe(!integral);
        expect(s.label.text.includes('≈ ')).toBe(!integral);
        expect(s.label.title).toMatch(/ mm$/);
      }
    }
    // Mur biais (700,2400)→(0,0) : 2 500 mm exacts (triangle 7-24-25) → valeur entière, non marquée.
    const total = chains.find((c) => c.role === 'total')!.segments[0]!;
    expect(total.valueMm).toBeCloseTo(2500, 9);
    expect(total.label.approx).toBe(false);
    // Nom du mur en tête de la chaîne « total » (hors de la pièce, jamais masqué par un meuble).
    expect(total.label.text).toBe(`${w4.label} : ${(2500).toLocaleString('fr-FR')}`);
    // Le module est posé au mm entier dans le repère de la pièce : sa projection sur le biais ne l'est pas → « ≈ ».
    expect(chains.find((c) => c.role === 'base')!.segments.some((s) => s.label.approx)).toBe(true);
  });

  it('[PRD-G2-02][L7-DIM-06] étiquette trop courte pour son segment : déportée avec ligne de rappel, sans chevauchement', () => {
    const { scene } = sceneWith('F01_RECT', [
      { id: 'b1', variantId: 'gen-base-600', wall: 0, offsetMm: 0 },
      { id: 'f1', variantId: 'gen-filler-50', wall: 0, offsetMm: 600 },
      { id: 'b2', variantId: 'gen-base-600', wall: 0, offsetMm: 650 },
    ]);
    const ext = exteriorDimensions(scene, OPTS);
    const base = ext.chains.find((c) => c.wallId === 'w1' && c.role === 'base')!;
    const filler = base.segments.find((s) => s.refIds.includes('f1'))!;
    expect(filler.valueMm).toBe(50);
    expect(filler.label.deported).toBe(true);
    expect(filler.label.leader).not.toBeNull();
    expect(base.segments.find((s) => s.refIds.includes('b1'))!.label.deported).toBe(false);
    expect(ext.collisions).toBe(0);
    // La chaîne suivante (ouvertures) est repoussée au-delà de la rangée déportée.
    const next = ext.chains.find((c) => c.wallId === 'w1' && c.level === base.level + 1)!;
    expect(next.offsetMm).toBeGreaterThan(base.offsetMm + OPTS.levelStepMm);
  });

  it('[PRD-G2-02][L7-DIM-07] propriété (fast-check) : implantations aléatoires sur F01, F02 (L) et F04 (biais) — partition exacte, aucune étiquette en chevauchement, étiquettes hors de la pièce', () => {
    const variants = ['gen-base-300', 'gen-base-450', 'gen-base-600', 'gen-sink-800', 'gen-wall-600', 'gen-tall-600', 'gen-filler-50'] as const;
    const fixtures = ['F01_RECT', 'F02_L', 'F04_TRAPEZOID'] as const;
    fc.assert(
      fc.property(
        fc.constantFrom(...fixtures),
        fc.array(fc.record({ v: fc.constantFrom(...variants), wall: fc.nat(5), off: fc.integer({ min: 0, max: 3200 }) }), { maxLength: 14 }),
        (fx, raw) => {
          const c0 = content(fx.slice(0, 3), ROOM_FIXTURES[fx]);
          const a = analyzeRoom(c0.room);
          const specs: ModuleSpec[] = raw
            .map((r, i) => ({ id: `m${i}`, variantId: r.v, wall: r.wall % a.frames.length, offsetMm: r.off }))
            .filter((s) => a.frames[s.wall] && s.offsetMm + 800 <= a.frames[s.wall]!.lengthMm);
          const c = withLayout(c0, placeModules(a.frames, specs));
          const scene = buildScene(c, analyzeRoom(c.room));
          const ext = exteriorDimensions(scene, OPTS);
          expect(ext.collisions).toBe(0);
          const room = scene.walls.map((w) => w.a);
          for (const ch of ext.chains) {
            expect(ch.segments[0]!.fromMm).toBe(0);
            expect(ch.segments[ch.segments.length - 1]!.toMm).toBe(ch.totalMm);
            for (let i = 1; i < ch.segments.length; i++) expect(ch.segments[i]!.fromMm).toBe(ch.segments[i - 1]!.toMm);
            const sum = ch.segments.reduce((acc, s) => acc + s.valueMm, 0);
            expect(Math.abs(sum - ch.totalMm)).toBeLessThan(1e-6);
            if (ch.segments.every((s) => !s.label.approx)) expect(ch.displaySumConsistent).toBe(true);
            for (const s of ch.segments) expect(pointInPolygon(s.label.at, room)).toBe(false);
          }
        },
      ),
      { numRuns: 120, seed: 1112 },
    );
  });
  it('[PRD-G3-03][L7-DIM-08] angle rentrant (L) : aucune cote ne croise une cote d\'un autre mur ni ne passe sous son étiquette ; traits = parties de la ligne', () => {
    const specs: ModuleSpec[] = [
      { id: 'a1', variantId: 'gen-base-600', wall: 1, offsetMm: 0 },
      { id: 'a2', variantId: 'gen-base-600', wall: 2, offsetMm: 0 },
      { id: 'a3', variantId: 'gen-base-600', wall: 2, offsetMm: 1300 },
      { id: 'a4', variantId: 'gen-wall-600', wall: 2, offsetMm: 600 },
      { id: 'a5', variantId: 'gen-base-600', wall: 3, offsetMm: 600 },
    ];
    const { scene } = sceneWith('F02_L', specs);
    const ext = exteriorDimensions(scene, OPTS);
    // Le cas est réel : les lignes brutes se croisent à l'angle rentrant (sinon le test ne prouverait rien).
    expect(strokeDefects(ext, true).crossings).toBeGreaterThan(0);
    expect(strokeDefects(ext)).toEqual({ crossings: 0, underLabel: 0 });
    for (const ch of ext.chains) {
      const d = sub(ch.line[1], ch.line[0]);
      const L = length(d);
      for (const [a, b] of ch.strokes) for (const p of [a, b]) {
        const v = sub(p, ch.line[0]);
        expect(Math.abs(v.x * d.y - v.y * d.x) / L).toBeLessThan(1e-6); // colinéaire
        const t = dot(v, d) / (L * L);
        expect(t).toBeGreaterThanOrEqual(-1e-9);
        expect(t).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
    // Rectangle F01 : aucun croisement à éviter, chaque chaîne reste d'un seul trait.
    const rect = exteriorDimensions(sceneWith('F01_RECT', LINEAR).scene, OPTS);
    expect(rect.chains.every((c) => c.strokes.length === 1 && c.strokes[0] === c.line)).toBe(true);
  });

  it('[PRD-G3-03][L7-DIM-09] propriété (fast-check) : implantations aléatoires F02 (L) et F04 — zéro croisement inter-murs, zéro trait sous étiquette', () => {
    const variants = ['gen-base-300', 'gen-base-600', 'gen-sink-800', 'gen-wall-600', 'gen-tall-600', 'gen-filler-50'] as const;
    fc.assert(
      fc.property(
        fc.constantFrom('F02_L' as const, 'F04_TRAPEZOID' as const, 'F01_RECT' as const),
        fc.array(fc.record({ v: fc.constantFrom(...variants), wall: fc.nat(5), off: fc.integer({ min: 0, max: 3200 }) }), { maxLength: 12 }),
        (fx, raw) => {
          const c0 = content(fx.slice(0, 3), ROOM_FIXTURES[fx]);
          const a = analyzeRoom(c0.room);
          const specs: ModuleSpec[] = raw
            .map((r, i) => ({ id: `m${i}`, variantId: r.v, wall: r.wall % a.frames.length, offsetMm: r.off }))
            .filter((x) => a.frames[x.wall] && x.offsetMm + 800 <= a.frames[x.wall]!.lengthMm);
          const c = withLayout(c0, placeModules(a.frames, specs));
          const ext = exteriorDimensions(buildScene(c, analyzeRoom(c.room)), OPTS);
          expect(strokeDefects(ext)).toEqual({ crossings: 0, underLabel: 0 });
        },
      ),
      { numRuns: 80, seed: 1211 },
    );
  });

  it('[PRD-G3-02][L7-DIM-10] préfixe des cotes non entières paramétrable : « env. » pour le PDF, aucun « ≈ » résiduel', () => {
    const { scene } = sceneWith('F04_TRAPEZOID', [{ id: 'o1', variantId: 'gen-base-600', wall: 3, offsetMm: 400 }]);
    const ext = exteriorDimensions(scene, { ...OPTS, approxPrefix: 'env. ' });
    const labels = ext.chains.flatMap((c) => c.segments.map((s) => s.label));
    expect(labels.some((l) => l.approx)).toBe(true);
    for (const l of labels) {
      expect(l.text.includes('≈')).toBe(false);
      expect(/(^|: )env\. /.test(l.text)).toBe(l.approx);
    }
    // Défaut inchangé pour l'écran et la W0 (« ≈ » + valeur exacte en titre).
    expect(exteriorDimensions(scene, OPTS).chains.flatMap((c) => c.segments).some((s) => s.label.text.includes('≈ '))).toBe(true);
  });
});
