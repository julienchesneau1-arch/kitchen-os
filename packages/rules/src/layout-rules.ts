/**
 * Règles d'implantation — L3 (PRD RU-02, RU-03 ; Ateliers 02–05).
 * Mêmes statuts que la pièce : PASS | FAIL | UNKNOWN | NOT_APPLICABLE ; aucune sévérité ne bloque l'exploration.
 * - Tolérance géométrique = H-12 (1 mm, validée par Julien le 2026-12-08) : absorbe l'arrondi au mm des positions.
 * - Passage : cible de CONFORT 900 mm (H-20 / D08, déclarée par Julien) — jamais présentée comme une norme PMR.
 * - Aucune correction automatique : les règles mesurent, signalent et proposent des alternatives, sans les imposer (M03-07).
 * - Un élément fixe n'est jamais retiré ni déplacé par une règle (A06).
 */
import type { Layout, Opening, PlacedModule, ProjectContent, Room } from '@kitchenos/domain';
import { valueOrNull } from '@kitchenos/domain';
import type { Catalog } from '@kitchenos/catalog';
import { findVariant, matchesVariant } from '@kitchenos/catalog';
import type { Vec2, WallFrame } from '@kitchenos/geometry';
import {
  add, clipHalfPlane, convexPenetrationMm, distance, distanceToBoundary, distanceToConvex, dot, intervalsOverlap, pointInPolygon, scale, sub, vec,
} from '@kitchenos/geometry';
import type { SceneBox } from '@kitchenos/layout';
import { buildScene, footprint, localToRoom, roomToLocal } from '@kitchenos/layout';
import type { RoomAnalysis, RuleParams } from './analyze';
import type { RuleDefinition, RuleResult, RuleStatus, Severity } from './rules';

export interface LayoutRuleContext {
  readonly room: Room;
  readonly layout: Layout;
  readonly analysis: RoomAnalysis;
  readonly params: RuleParams;
  readonly catalog: Catalog;
  /** Pré-calculs partagés (O(n)) : emprises, obstacles placés, éléments non placés. */
  readonly pre: LayoutPrecomputed;
}

export interface LayoutPrecomputed {
  readonly polygon: readonly Vec2[] | null;
  readonly modules: readonly { readonly m: PlacedModule; readonly fp: readonly Vec2[]; readonly z0: number; readonly z1: number }[];
  readonly obstacles: readonly SceneBox[];
  readonly unplacedObstacles: readonly string[];
}

export function precompute(content: Pick<ProjectContent, 'room' | 'layout'>, analysis: RoomAnalysis): LayoutPrecomputed {
  const scene = buildScene(content, analysis);
  return {
    polygon: analysis.trace.status === 'closed' ? analysis.trace.points.slice(0, -1) : null,
    modules: content.layout.modules.map((m) => ({ m, fp: footprint(m), z0: m.elevationMm, z1: m.elevationMm + m.heightMm })),
    obstacles: scene.obstacles,
    unplacedObstacles: scene.unplaced.filter((u) => u.kind === 'obstacle').map((u) => u.id),
  };
}

export interface LayoutRuleDefinition extends Omit<RuleDefinition, 'evaluate'> {
  evaluate(ctx: LayoutRuleContext): RuleResult[];
}

const res = (
  def: Pick<RuleDefinition, 'id' | 'version'>, status: RuleStatus, severity: Severity,
  subject: RuleResult['subject'], message: string,
  extra: Partial<Pick<RuleResult, 'measure' | 'evidence' | 'alternatives'>> = {},
): RuleResult => ({
  ruleId: def.id, ruleVersion: def.version, status, severity, subject, message,
  measure: extra.measure ?? null, evidence: extra.evidence ?? [], alternatives: extra.alternatives ?? [],
});

const fmt = (n: number): string => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
const mm = (value: number) => ({ value: Math.round(value * 10) / 10, unit: 'mm' as const });
const modSubject = (m: PlacedModule) => ({ kind: 'module' as const, id: m.id });
const ev = (ctx: LayoutRuleContext, m: PlacedModule) => `layout.modules[${ctx.layout.modules.indexOf(m)}]`;
const vOverlap = (a0: number, a1: number, b0: number, b1: number) => intervalsOverlap(a0, a1, b0, b1);

/**
 * Profondeur de pénétration d'un segment (coordonnées pièce) dans le rectangle local [0;w]×[0;d] d'un module :
 * max sur la partie du segment intérieure de min(x, w−x, y, d−y). Fonction concave → recherche ternaire. O(1).
 */
export function segmentDepthInModule(m: Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg' | 'widthMm' | 'depthMm'>, a: Vec2, b: Vec2): number {
  const A = roomToLocal(m, a);
  const B = roomToLocal(m, b);
  const d = sub(B, A);
  let t0 = 0;
  let t1 = 1;
  // Liang–Barsky sur [0;w]×[0;d].
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!(clip(-d.x, A.x) && clip(d.x, m.widthMm - A.x) && clip(-d.y, A.y) && clip(d.y, m.depthMm - A.y))) return 0;
  const f = (t: number) => {
    const p = add(A, scale(d, t));
    return Math.min(p.x, m.widthMm - p.x, p.y, m.depthMm - p.y);
  };
  let lo = t0;
  let hi = t1;
  for (let i = 0; i < 80; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (f(m1) < f(m2)) lo = m1; else hi = m2;
  }
  return Math.max(0, f(t0), f(t1), f((lo + hi) / 2));
}

/** Dépassement (mm) d'un polygone convexe hors de la pièce : sommet extérieur ou mur entrant dans l'emprise. */
function outsideRoomMm(poly: readonly Vec2[], room: readonly Vec2[], asModule: Pick<PlacedModule, 'xMm' | 'yMm' | 'rotationDeg' | 'widthMm' | 'depthMm'>): number {
  let worst = 0;
  for (const v of poly) if (!pointInPolygon(v, room)) worst = Math.max(worst, distanceToBoundary(v, room));
  for (let i = 0; i < room.length; i++) worst = Math.max(worst, segmentDepthInModule(asModule, room[i]!, room[(i + 1) % room.length]!));
  return worst;
}

/* ------------------------------- R-LAY-001 : limites de la pièce ------------------------------- */

const LAY_BOUNDS: LayoutRuleDefinition = {
  id: 'R-LAY-001', version: '1.0.0', category: 'geometry',
  title: 'Le module tient dans le contour de la pièce',
  source: 'Géométrie déterministe ; tolérance H-12 (1 mm)', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.walls', 'layout.modules[].(x,y,rotation,dimensions)'],
  evaluate(ctx) {
    const { pre, params } = ctx;
    return pre.modules.map(({ m, fp }) => {
      if (pre.polygon === null) return res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : contour de pièce non fermé, limites non vérifiables.`, { evidence: [ev(ctx, m), 'room.walls'] });
      const over = outsideRoomMm(fp, pre.polygon, m);
      return over > params.layoutToleranceMm
        ? res(this, 'FAIL', 'warning', modSubject(m), `${m.label} sort du contour de la pièce de ${fmt(over)} mm (collision certaine avec un mur).`,
            { measure: mm(over), evidence: [ev(ctx, m), 'room.walls'], alternatives: ['Déplacer le module', 'Choisir une largeur inférieure', 'Vérifier les cotes du mur'] })
        : res(this, 'PASS', 'info', modSubject(m), `${m.label} dans le contour de la pièce.`, { evidence: [ev(ctx, m)] });
    });
  },
};

/* ------------------------------- R-LAY-002 : chevauchements entre modules ------------------------------- */

const LAY_OVERLAP: LayoutRuleDefinition = {
  id: 'R-LAY-002', version: '1.0.0', category: 'geometry',
  title: 'Les modules ne se chevauchent pas (plan + hauteur)',
  source: 'Géométrie déterministe (axe séparateur + intervalle vertical) ; tolérance H-12', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['layout.modules[]'],
  evaluate(ctx) {
    const tol = ctx.params.layoutToleranceMm;
    // Balayage sur l'étendue x des boîtes englobantes : O(n log n + paires candidates).
    const items = ctx.pre.modules.map((x) => ({ ...x, minX: Math.min(...x.fp.map((p) => p.x)), maxX: Math.max(...x.fp.map((p) => p.x)) }))
      .sort((a, b) => a.minX - b.minX || a.m.id.localeCompare(b.m.id));
    const out: RuleResult[] = [];
    const hit = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const a = items[i]!;
      for (let j = i + 1; j < items.length && items[j]!.minX < a.maxX - tol; j++) {
        const b = items[j]!;
        const vert = vOverlap(a.z0, a.z1, b.z0, b.z1);
        if (vert <= tol) continue;
        const pen = convexPenetrationMm(a.fp, b.fp);
        if (pen <= tol) continue;
        hit.add(a.m.id).add(b.m.id);
        out.push(res(this, 'FAIL', 'warning', modSubject(b.m), `${b.m.label} chevauche ${a.m.label} : ${fmt(pen)} mm en plan, ${fmt(vert)} mm en hauteur.`,
          { measure: mm(pen), evidence: [ev(ctx, a.m), ev(ctx, b.m)], alternatives: ['Déplacer l’un des deux modules', 'Remplacer par une variante plus étroite'] }));
      }
    }
    if (items.length > 0 && hit.size === 0) out.push(res(this, 'PASS', 'info', { kind: 'room', id: ctx.room.id }, 'Aucun chevauchement entre modules.'));
    return out;
  },
};

/* ------------------------------- R-LAY-003 : éléments fixes ------------------------------- */

const LAY_OBSTACLES: LayoutRuleDefinition = {
  id: 'R-LAY-003', version: '1.0.0', category: 'geometry',
  title: 'Aucun module dans un élément fixe connu (radiateur, poteau, chaudière…)',
  source: 'Géométrie déterministe ; un élément fixe n’est jamais déplacé ni supprimé automatiquement (Atelier 01, A06)', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.obstacles[]', 'layout.modules[]'],
  evaluate(ctx) {
    const tol = ctx.params.layoutToleranceMm;
    const out: RuleResult[] = [];
    if (ctx.pre.modules.length === 0) return out;
    const byId = new Map(ctx.room.obstacles.map((o) => [o.id, o]));
    for (const { m, fp, z0, z1 } of ctx.pre.modules) {
      for (const ob of ctx.pre.obstacles) {
        const vert = vOverlap(z0, z1, ob.zMin, ob.zMax);
        if (vert <= tol) continue;
        const pen = convexPenetrationMm(fp, ob.footprint);
        if (pen <= tol) continue;
        const mob = byId.get(ob.id)?.mobility ?? 'unknown';
        out.push(res(this, 'FAIL', 'warning', modSubject(m),
          `${m.label} entre en collision avec « ${ob.label} » (${fmt(pen)} mm en plan, ${fmt(vert)} mm en hauteur). L’élément ${mob === 'fixed' ? 'fixe ' : ''}reste en place : aucune suppression automatique.`,
          { measure: mm(pen), evidence: [ev(ctx, m), `room.obstacles[${ctx.room.obstacles.findIndex((o) => o.id === ob.id)}]`],
            alternatives: mob === 'fixed' ? ['Déplacer le module', 'Faire vérifier l’élément par le concepteur'] : ['Déplacer le module', 'Déplacer l’élément (accord explicite du client requis)'] }));
      }
    }
    if (ctx.pre.unplacedObstacles.length > 0) {
      out.push(res(this, 'UNKNOWN', 'warning', { kind: 'room', id: ctx.room.id },
        `${ctx.pre.unplacedObstacles.length} élément(s) fixe(s) sans position ou dimension connue : collision non vérifiable (${ctx.pre.unplacedObstacles.join(', ')}).`,
        { alternatives: ['Mesurer la position et les dimensions des éléments fixes'] }));
    } else if (!out.some((x) => x.status === 'FAIL')) {
      out.push(res(this, 'PASS', 'info', { kind: 'room', id: ctx.room.id }, 'Aucune collision avec un élément fixe connu.'));
    }
    return out;
  },
};

/* ------------------------------- R-LAY-004 / R-LAY-006 : baies et fenêtres ------------------------------- */

function openingConflicts(def: LayoutRuleDefinition, ctx: LayoutRuleContext, types: readonly Opening['type'][], what: string): RuleResult[] {
  const tol = ctx.params.layoutToleranceMm;
  const out: RuleResult[] = [];
  const idx = new Map(ctx.room.walls.map((w, i) => [w.id, i]));
  for (const o of ctx.room.openings.filter((x) => types.includes(x.type))) {
    const f = ctx.analysis.frames[idx.get(o.wallId) ?? -1];
    const off = valueOrNull(o.offsetMm);
    const w = valueOrNull(o.widthMm);
    if (!f || off === null || w === null) {
      if (ctx.pre.modules.length) out.push(res(def, 'UNKNOWN', 'warning', { kind: 'opening', id: o.id }, `${what} ${o.id} : position inconnue, obstruction non vérifiable.`));
      continue;
    }
    const sill = valueOrNull(o.sillHeightMm);
    const h = valueOrNull(o.heightMm);
    for (const { m, fp, z0, z1 } of ctx.pre.modules) {
      const dWall = Math.min(...fp.map((p) => dot(sub(p, f.start), f.inward)));
      if (dWall > tol) continue;
      const us = fp.map((p) => dot(sub(p, f.start), f.dir));
      const along = intervalsOverlap(Math.min(...us), Math.max(...us), off, off + w);
      if (along <= tol) continue;
      if (sill === null || h === null) {
        out.push(res(def, 'UNKNOWN', 'warning', modSubject(m), `${m.label} contre ${what} ${o.id} : allège ou hauteur inconnue, conflit non vérifiable.`, { evidence: [ev(ctx, m)] }));
        continue;
      }
      const vert = vOverlap(z0, z1, sill, sill + h);
      if (vert > tol) {
        out.push(res(def, 'FAIL', 'warning', modSubject(m), `${m.label} obstrue ${what} ${o.id} sur ${fmt(along)} mm (hauteur en conflit : ${fmt(vert)} mm).`,
          { measure: mm(along), evidence: [ev(ctx, m), `room.openings[${ctx.room.openings.indexOf(o)}]`], alternatives: ['Déplacer le module', 'Choisir un module bas sous l’allège', 'Choisir un autre mur'] }));
      }
    }
  }
  return out;
}

const LAY_DOORWAY: LayoutRuleDefinition = {
  id: 'R-LAY-004', version: '1.0.0', category: 'geometry',
  title: 'Aucun module dans une baie de porte ou de passage',
  source: 'Géométrie déterministe ; tolérance H-12', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.openings[]', 'layout.modules[]'],
  evaluate(ctx) {
    const out = openingConflicts(this, ctx, ['door', 'french_window', 'passage'], 'la baie');
    if (ctx.pre.modules.length && out.length === 0) out.push(res(this, 'PASS', 'info', { kind: 'room', id: ctx.room.id }, 'Aucune baie de porte ou de passage obstruée.'));
    return out;
  },
};

const LAY_WINDOW: LayoutRuleDefinition = {
  id: 'R-LAY-006', version: '1.0.0', category: 'geometry',
  title: 'Aucun module devant une fenêtre à hauteur de vitrage',
  source: 'Géométrie déterministe ; aucune règle d’ancrage (l’évier n’est jamais imposé sous la fenêtre, Atelier 02 M02-07)', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.openings[].sillHeightMm', 'room.openings[].heightMm', 'layout.modules[]'],
  evaluate(ctx) {
    const out = openingConflicts(this, ctx, ['window'], 'la fenêtre');
    if (ctx.pre.modules.length && out.length === 0) out.push(res(this, 'PASS', 'info', { kind: 'room', id: ctx.room.id }, 'Aucune fenêtre masquée par un module.'));
    return out;
  },
};

/* ------------------------------- R-LAY-005 : débattement des portes ------------------------------- */

/** Pénétration d'un polygone convexe dans un quart de disque (charnière h, rayon r, directions u et n). O(n). */
export function quarterDiscIntrusion(poly: readonly Vec2[], h: Vec2, u: Vec2, n: Vec2, r: number): number {
  const q = clipHalfPlane(clipHalfPlane(poly, h, u), h, n);
  if (q.length === 0) return 0;
  return Math.max(0, r - distanceToConvex(h, q));
}

const LAY_DOOR_SWING: LayoutRuleDefinition = {
  id: 'R-LAY-005', version: '1.0.0', category: 'geometry',
  title: 'Le débattement d’un vantail vers la pièce ne heurte aucun module',
  source: 'Géométrie déterministe : quart de disque de rayon = largeur de baie (1 vantail, charnière déclarée)', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.openings[].swing', 'room.openings[].widthMm', 'room.openings[].offsetMm'],
  evaluate(ctx) {
    const tol = ctx.params.layoutToleranceMm;
    const out: RuleResult[] = [];
    if (ctx.pre.modules.length === 0) return out;
    const idx = new Map(ctx.room.walls.map((w, i) => [w.id, i]));
    for (const o of ctx.room.openings) {
      const sw = valueOrNull(o.swing);
      if (sw !== null && sw.side !== 'into_room') continue;
      const f: WallFrame | null = ctx.analysis.frames[idx.get(o.wallId) ?? -1] ?? null;
      const off = valueOrNull(o.offsetMm);
      const w = valueOrNull(o.widthMm);
      const subject = { kind: 'opening' as const, id: o.id };
      if (sw === null || sw.hinge === 'na' || !f || off === null || w === null) {
        out.push(res(this, 'UNKNOWN', 'warning', subject, `Ouverture ${o.id} : sens, charnière, position ou largeur inconnu(e) — débattement non vérifiable.`,
          { alternatives: ['Renseigner le sens d’ouverture et le côté de la charnière'] }));
        continue;
      }
      const h = sw.hinge === 'wall_start' ? add(f.start, scale(f.dir, off)) : add(f.start, scale(f.dir, off + w));
      const u = sw.hinge === 'wall_start' ? f.dir : scale(f.dir, -1);
      const sill = valueOrNull(o.sillHeightMm);
      const oh = valueOrNull(o.heightMm);
      let conflicts = 0;
      for (const { m, fp, z0, z1 } of ctx.pre.modules) {
        const intr = quarterDiscIntrusion(fp, h, u, f.inward, w);
        if (intr <= tol) continue;
        if (sill === null || oh === null) {
          conflicts++;
          out.push(res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} dans l’aire de débattement de ${o.id} : hauteurs inconnues, conflit non vérifiable.`, { evidence: [ev(ctx, m)] }));
          continue;
        }
        if (vOverlap(z0, z1, sill, sill + oh) <= tol) continue;
        conflicts++;
        out.push(res(this, 'FAIL', 'warning', modSubject(m), `Le vantail de ${o.id} heurte ${m.label} à l’ouverture (${fmt(intr)} mm dans l’aire de débattement).`,
          { measure: mm(intr), evidence: [ev(ctx, m), `room.openings[${ctx.room.openings.indexOf(o)}]`],
            alternatives: ['Déplacer le module hors de l’aire de débattement', 'Faire vérifier un changement de sens d’ouverture par le concepteur'] }));
      }
      if (conflicts === 0) out.push(res(this, 'PASS', 'info', subject, `Débattement de ${o.id} libre de tout module.`));
    }
    return out;
  },
};

/* ------------------------------- R-LAY-007 : ouverture des façades ------------------------------- */

const LAY_FRONT: LayoutRuleDefinition = {
  id: 'R-LAY-007', version: '1.0.0', category: 'geometry',
  title: 'La façade peut s’ouvrir entièrement (débattement connu)',
  source: 'Géométrie déterministe ; débattement = donnée de variante (à valider, CAT-01) ; inconnu → jamais PASS (Atelier 03, M03-05)', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['layout.modules[].front'],
  evaluate(ctx) {
    const tol = ctx.params.layoutToleranceMm;
    const out: RuleResult[] = [];
    for (const { m, z0, z1 } of ctx.pre.modules) {
      if (m.front.kind === 'none' || m.front.kind === 'open') continue;
      const c = valueOrNull(m.front.clearanceMm);
      if (c === null) {
        out.push(res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : débattement de façade inconnu — ouverture non vérifiable (aucun faux PASS).`,
          { evidence: [`${ev(ctx, m)}.front.clearanceMm`], alternatives: ['Renseigner le débattement de l’appareil choisi'] }));
        continue;
      }
      const zonePose = frontZonePose(m, c);
      const zone = footprint(zonePose);
      let worst = 0;
      let against = '';
      for (const o of ctx.pre.modules) {
        if (o.m.id === m.id || vOverlap(z0, z1, o.z0, o.z1) <= tol) continue;
        const p = convexPenetrationMm(zone, o.fp);
        if (p > worst) { worst = p; against = o.m.label; }
      }
      for (const ob of ctx.pre.obstacles) {
        if (vOverlap(z0, z1, ob.zMin, ob.zMax) <= tol) continue;
        const p = convexPenetrationMm(zone, ob.footprint);
        if (p > worst) { worst = p; against = ob.label; }
      }
      if (ctx.pre.polygon) {
        const wall = outsideRoomMm(zone, ctx.pre.polygon, zonePose);
        if (wall > worst) { worst = wall; against = 'le mur'; }
      }
      out.push(worst > tol
        ? res(this, 'FAIL', 'warning', modSubject(m), `${m.label} : la façade ne s’ouvre pas entièrement (bute sur ${against}, ${fmt(worst)} mm).`,
            { measure: mm(worst), evidence: [ev(ctx, m)], alternatives: ['Déplacer le module ou l’objet en vis-à-vis', 'Choisir une autre variante'] })
        : res(this, 'PASS', 'info', modSubject(m), `${m.label} : façade dégagée sur ${c} mm (débattement de variante, à valider).`, { evidence: [ev(ctx, m)] }));
    }
    return out;
  },
};

/** Pose de la zone balayée devant la partie ouvrante : [spanFrom ; spanTo] × [d ; d + débattement] en repère module. */
export function frontZonePose(m: PlacedModule, clearanceMm: number): { xMm: number; yMm: number; rotationDeg: number; widthMm: number; depthMm: number } {
  const o = localToRoom(m, vec(m.front.spanFromMm, m.depthMm));
  return { xMm: o.x, yMm: o.y, rotationDeg: m.rotationDeg, widthMm: m.front.spanToMm - m.front.spanFromMm, depthMm: clearanceMm };
}

/* ------------------------------- R-LAY-008 : passage de confort ------------------------------- */

const LAY_PASSAGE: LayoutRuleDefinition = {
  id: 'R-LAY-008', version: '1.0.0', category: 'technical',
  title: 'Passage devant les façades ≥ cible de confort (900 mm, déclarée — pas une norme PMR)',
  source: 'Cible de confort 900 mm déclarée par Julien (H-20 / D08, 2026-12-08). Jamais présentée comme une conformité d’accessibilité (PMR).',
  sourceStatus: 'DECLARED_OWNER',
  requiredData: ['layout.modules[]', 'layout.worktopOverhangMm', 'room.walls', 'room.obstacles[]'],
  evaluate(ctx) {
    const tol = ctx.params.layoutToleranceMm;
    const target = ctx.params.passageComfortTargetMm;
    const out: RuleResult[] = [];
    const overhang = valueOrNull(ctx.layout.worktopOverhangMm);
    const floor = ctx.pre.modules.filter((x) => x.z0 <= tol && ['base', 'tall', 'island'].includes(x.m.family) && x.m.front.kind !== 'none');
    for (const me of floor) {
      const m = me.m;
      if (ctx.pre.polygon === null) {
        out.push(res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : contour non fermé, passage non mesurable (aucune validation inventée).`));
        continue;
      }
      const x0 = m.front.spanFromMm + tol;
      const x1 = m.front.spanToMm - tol;
      const d = m.depthMm;
      const band = (poly: readonly Vec2[]): number | null => {
        let q = poly.map((p) => roomToLocal(m, p));
        q = clipHalfPlane(q, vec(x0, 0), vec(1, 0));
        q = clipHalfPlane(q, vec(x1, 0), vec(-1, 0));
        q = clipHalfPlane(q, vec(0, d - tol), vec(0, 1));
        return q.length ? Math.max(0, Math.min(...q.map((p) => p.y)) - d) : null;
      };
      let best = Infinity;
      let nearest: { kind: 'wall' | 'module' | 'obstacle'; facing: boolean; label: string } | null = null;
      const consider = (dist: number | null, n: typeof nearest) => { if (dist !== null && dist < best) { best = dist; nearest = n; } };
      const poly = ctx.pre.polygon;
      for (let i = 0; i < poly.length; i++) consider(band([poly[i]!, poly[(i + 1) % poly.length]!]), { kind: 'wall', facing: false, label: 'le mur' });
      for (const o of ctx.pre.modules) {
        if (o.m.id === m.id || o.z0 > tol) continue;
        // Vis-à-vis : orientation opposée (±0,01°) → le débord de SON plan réduit aussi le passage.
        const facing = o.m.hasWorktop && Math.abs((((o.m.rotationDeg - m.rotationDeg) % 360) + 360) % 360 - 180) <= 0.01;
        consider(band(o.fp), { kind: 'module', facing, label: o.m.label });
      }
      let elevated = 0;
      for (const ob of ctx.pre.obstacles) {
        const dist = band(ob.footprint);
        if (ob.zMin <= tol) consider(dist, { kind: 'obstacle', facing: false, label: ob.label });
        else if (dist !== null) elevated++;
      }
      const n = nearest as { kind: 'wall' | 'module' | 'obstacle'; facing: boolean; label: string } | null;
      if (n === null || !Number.isFinite(best)) {
        out.push(res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : aucun vis-à-vis mesurable devant la façade.`));
        continue;
      }
      const deduct = overhang === null ? null : (m.hasWorktop ? overhang : 0) + (n.facing ? overhang : 0);
      const clear = deduct === null ? best : best - deduct;
      const evidence = [ev(ctx, m), 'layout.worktopOverhangMm'];
      const label = `cible de confort ${target} mm (déclarée, H-20) — ce n’est pas une norme d’accessibilité PMR`;
      if (clear < target - tol) {
        out.push(res(this, 'FAIL', 'warning', modSubject(m),
          `Passage devant ${m.label} : ${fmt(clear)} mm jusqu’à ${n.label}${deduct === null ? ' (entre façades, débord du plan inconnu : passage réel encore plus faible)' : ''}, sous la ${label}.`,
          { measure: mm(clear), evidence, alternatives: ['Réduire la profondeur ou déplacer l’îlot / le module en vis-à-vis', 'Accepter un passage plus étroit (décision du client)'] }));
      } else if (deduct === null) {
        out.push(res(this, 'UNKNOWN', 'warning', modSubject(m),
          `Passage devant ${m.label} : ${fmt(best)} mm entre façades, mais débord du plan de travail inconnu — passage non certifié (${label}).`,
          { measure: mm(best), evidence, alternatives: ['Renseigner le débord du plan de travail'] }));
      } else if (elevated > 0 || ctx.pre.unplacedObstacles.length > 0) {
        out.push(res(this, 'UNKNOWN', 'warning', modSubject(m),
          `Passage devant ${m.label} : ${fmt(clear)} mm au sol, mais ${elevated + ctx.pre.unplacedObstacles.length} élément(s) en hauteur ou non positionné(s) à vérifier.`,
          { measure: mm(clear), evidence }));
      } else {
        out.push(res(this, 'PASS', 'info', modSubject(m), `Passage devant ${m.label} : ${fmt(clear)} mm ≥ ${label}.`, { measure: mm(clear), evidence }));
      }
    }
    return out;
  },
};

/* ------------------------------- R-LAY-009 : références catalogue ------------------------------- */

const LAY_CATALOG: LayoutRuleDefinition = {
  id: 'R-LAY-009', version: '1.0.0', category: 'completeness',
  title: 'Référence de variante présente dans le catalogue générique (jamais inventée)',
  source: 'PRD T11, Atelier 05 (M05-08, M05-09), CAT-01', sourceStatus: 'DECLARED_PRD',
  requiredData: ['layout.modules[].catalogRef'],
  evaluate(ctx) {
    return ctx.pre.modules.map(({ m }) => {
      if (m.catalogRef === null) {
        return m.state === 'existing'
          ? res(this, 'NOT_APPLICABLE', 'info', modSubject(m), `${m.label} : élément existant conservé, sans référence catalogue.`)
          : res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : sans référence catalogue — correspondance à établir par un humain.`, { alternatives: ['Choisir une variante du catalogue', 'Faire établir la référence par le magasin'] });
      }
      const v = findVariant(ctx.catalog, m.catalogRef);
      if (v === null) {
        return res(this, 'UNKNOWN', 'warning', modSubject(m),
          `${m.label} : variante « ${m.catalogRef.variantId} » (${m.catalogRef.catalogId}@${m.catalogRef.catalogVersion}) hors corpus — mapping humain requis, aucune référence inventée.`,
          { evidence: [`${ev(ctx, m)}.catalogRef`], alternatives: ['Choisir une variante existante', 'Faire établir la correspondance par le magasin'] });
      }
      if (!matchesVariant(m, v)) {
        return res(this, 'UNKNOWN', 'warning', modSubject(m), `${m.label} : dimensions modifiées par rapport à la variante ${v.variantId} — à faire valider.`, { evidence: [ev(ctx, m)] });
      }
      return v.status === 'validated'
        ? res(this, 'PASS', 'info', modSubject(m), `${m.label} : variante ${v.variantId} (dimensions validées).`)
        : res(this, 'UNKNOWN', 'info', modSubject(m), `${m.label} : variante ${v.variantId} trouvée ; dimensions génériques non encore validées (CAT-01).`);
    });
  },
};

/* ------------------------------- R-LAY-010 : évier et réseaux ------------------------------- */

const LAY_SINK: LayoutRuleDefinition = {
  id: 'R-LAY-010', version: '1.0.0', category: 'technical',
  title: 'Évier : position des arrivées d’eau et évacuation connue (aucun seuil de distance inventé)',
  source: 'Atelier 02 (M02-05 : évier déplacé) ; aucun seuil technique sourcé → distance affichée, non évaluée', sourceStatus: 'DECLARED_PRD',
  requiredData: ['room.utilities[]', 'layout.modules[].tags'],
  evaluate(ctx) {
    const out: RuleResult[] = [];
    const idx = new Map(ctx.room.walls.map((w, i) => [w.id, i]));
    for (const { m } of ctx.pre.modules.filter((x) => x.m.tags.includes('sink'))) {
      const centre = localToRoom(m, vec(m.widthMm / 2, m.depthMm / 2));
      const parts: string[] = [];
      let unknownCount = 0;
      for (const k of ['water_supply', 'drain'] as const) {
        const u = ctx.room.utilities.find((x) => x.kind === k && x.location.kind === 'known');
        const loc = u ? valueOrNull(u.location) : null;
        const f = loc ? ctx.analysis.frames[idx.get(loc.wallId) ?? -1] : null;
        if (!loc || !f) { unknownCount++; continue; }
        const p = add(f.start, scale(f.dir, loc.offsetMm));
        parts.push(`${k === 'water_supply' ? 'arrivée d’eau' : 'évacuation'} à ${fmt(distance(p, centre))} mm (déclaratif)`);
      }
      out.push(unknownCount > 0
        ? res(this, 'UNKNOWN', 'info', modSubject(m), `${m.label} : position ${unknownCount === 2 ? 'des réseaux' : 'd’un réseau'} inconnue — déplacement de l’évier non vérifiable techniquement.`,
            { alternatives: ['Localiser l’arrivée d’eau et l’évacuation', 'Faire valider par le concepteur ou le plombier'] })
        : res(this, 'PASS', 'info', modSubject(m), `${m.label} : ${parts.join(' ; ')}. Distance non évaluée (aucun seuil sourcé).`));
    }
    return out;
  },
};

/* ------------------------------- R-LAY-011 : hauteur sous plafond ------------------------------- */

const LAY_CEILING: LayoutRuleDefinition = {
  id: 'R-LAY-011', version: '1.0.0', category: 'geometry',
  title: 'Haut du module ≤ hauteur sous plafond',
  source: 'Géométrie déterministe', sourceStatus: 'DETERMINISTIC_GEOMETRY',
  requiredData: ['room.ceilingHeightMm', 'layout.modules[].(elevation,height)'],
  evaluate(ctx) {
    const ceil = valueOrNull(ctx.room.ceilingHeightMm);
    return ctx.pre.modules.map(({ m, z1 }) => {
      if (ceil === null) return res(this, 'UNKNOWN', 'info', modSubject(m), `${m.label} : hauteur sous plafond inconnue, haut du module (${z1} mm) non vérifiable.`);
      return z1 <= ceil + ctx.params.layoutToleranceMm
        ? res(this, 'PASS', 'info', modSubject(m), `${m.label} : haut ${z1} mm ≤ plafond ${ceil} mm.`)
        : res(this, 'FAIL', 'warning', modSubject(m), `${m.label} : haut ${z1} mm > plafond ${ceil} mm.`, { measure: mm(z1 - ceil), alternatives: ['Choisir une variante moins haute', 'Vérifier la hauteur sous plafond'] });
    });
  },
};

export const LAYOUT_RULESET = Object.freeze({
  id: 'kitchenos-layout',
  version: '0.1.0-L3',
  rules: [LAY_BOUNDS, LAY_OVERLAP, LAY_OBSTACLES, LAY_DOORWAY, LAY_DOOR_SWING, LAY_WINDOW, LAY_FRONT, LAY_PASSAGE, LAY_CATALOG, LAY_SINK, LAY_CEILING] as readonly LayoutRuleDefinition[],
});

export function evaluateLayout(content: Pick<ProjectContent, 'room' | 'layout'>, analysis: RoomAnalysis, params: RuleParams, catalog: Catalog): RuleResult[] {
  const ctx: LayoutRuleContext = { room: content.room, layout: content.layout, analysis, params, catalog, pre: precompute(content, analysis) };
  return LAYOUT_RULESET.rules.flatMap((d) => d.evaluate(ctx));
}

/** Utilitaire de test/affichage : modules en conflit certain (FAIL de collision/limites). */
export function collidingModuleIds(results: readonly RuleResult[]): Set<string> {
  const ids = new Set<string>();
  for (const x of results) if (x.status === 'FAIL' && x.subject.kind === 'module' && ['R-LAY-001', 'R-LAY-002', 'R-LAY-003', 'R-LAY-004', 'R-LAY-005', 'R-LAY-006'].includes(x.ruleId)) ids.add(x.subject.id);
  return ids;
}

export const _test = { outsideRoomMm };
