/**
 * Générateur DÉTERMINISTE de propositions d'implantation (PRD PAR-D, A13 « parcours assisté »).
 * Aucun modèle de langage : mêmes entrées → mêmes propositions, octet pour octet.
 *
 * Méthode « générer puis contrôler » : chaque module candidat est soumis aux règles d'implantation ; il est refusé
 * s'il ajoute un conflit certain (FAIL). Les inconnues (UNKNOWN) restent affichées, jamais masquées.
 * Les éléments fixes, ouvertures et cotes ne sont jamais modifiés (A06). Les propositions refusées ne reviennent pas (M02-03).
 */
import type { PlacedModule, ProjectContent } from '@kitchenos/domain';
import { valueOrNull } from '@kitchenos/domain';
import type { Catalog, CatalogVariant } from '@kitchenos/catalog';
import { moduleFromVariant, variantById } from '@kitchenos/catalog';
import type { WallFrame } from '@kitchenos/geometry';
import { dot, sub } from '@kitchenos/geometry';
import { headingDeg, placeOnWall } from '@kitchenos/layout';
import type { RoomAnalysis, RuleParams } from '@kitchenos/rules';
import { analyzeRoom, DEFAULT_PARAMS, evaluateLayout } from '@kitchenos/rules';
import type { LayoutProposal, ProposedModule, Statement, Strategy } from './protocol';
import { PROPOSAL_FORMAT, proposalSignature } from './protocol';

/**
 * Règles dont un FAIL rend un candidat inacceptable : conflits certains + passage sous la cible de confort
 * (le générateur ne PROPOSE pas ce que les règles signaleraient ; l'utilisateur reste libre en saisie manuelle).
 */
export const CONFLICT_RULES: ReadonlySet<string> = new Set(['R-LAY-001', 'R-LAY-002', 'R-LAY-003', 'R-LAY-004', 'R-LAY-005', 'R-LAY-006', 'R-LAY-007', 'R-LAY-008', 'R-LAY-011']);
const STEP_MM = 50;
const STORAGE_FILL = ['gen-base-600', 'gen-base-450', 'gen-base-400', 'gen-base-300'];
const STRATEGIES_ALL: readonly Strategy[] = ['linear', 'l_shape', 'parallel'];

export interface Needs {
  readonly sink: boolean;
  readonly dishwasher: boolean;
  readonly hob: boolean;
  readonly fridge: boolean;
  readonly oven: boolean;
}

export const DEFAULT_NEEDS: Needs = Object.freeze({ sink: true, dishwasher: true, hob: true, fridge: true, oven: false });

export interface GenerationResult {
  readonly proposals: readonly LayoutProposal[];
  /** Stratégies non proposées, avec le motif (affiché, jamais masqué). */
  readonly skipped: readonly { readonly strategy: Strategy; readonly reason: Statement }[];
}

interface Span { readonly wallIndex: number; readonly a: number; readonly b: number }

const wallCite = (content: ProjectContent, i: number) => {
  const w = content.room.walls[i]!;
  return [
    { path: `room.walls[${i}].label`, value: w.label },
    { path: `room.walls[${i}].lengthMm.value`, value: valueOrNull(w.lengthMm) },
  ];
};

/** Intervalles libres pour des meubles au sol : baies de porte/passage et éléments fixes bas exclus. O(k log k) par mur. */
export function freeSpans(content: ProjectContent, analysis: RoomAnalysis): { spans: Span[]; excluded: { wallIndex: number; reason: Statement }[] } {
  const spans: Span[] = [];
  const excluded: { wallIndex: number; reason: Statement }[] = [];
  content.room.walls.forEach((w, i) => {
    const f = analysis.frames[i];
    const L = valueOrNull(w.lengthMm);
    if (!f || L === null) return;
    const blocked: [number, number][] = [];
    let unknownRef: Statement | null = null;
    content.room.openings.forEach((o, k) => {
      if (o.wallId !== w.id) return;
      const off = valueOrNull(o.offsetMm);
      const ow = valueOrNull(o.widthMm);
      if (off === null || ow === null) {
        unknownRef ??= { text: `${w.label} écarté : ouverture ${o.id} sans position ou largeur connue.`, citations: [{ path: `room.walls[${i}].label`, value: w.label }, { path: `room.openings[${k}].id`, value: o.id }] };
        return;
      }
      if (o.type !== 'window') blocked.push([off, off + ow]);
    });
    content.room.obstacles.forEach((ob, k) => {
      if (ob.placement.wallId !== w.id) return;
      const off = valueOrNull(ob.placement.offsetMm);
      const ow = valueOrNull(ob.widthMm);
      if (off === null || ow === null) {
        unknownRef ??= { text: `${w.label} écarté : élément fixe « ${ob.label} » sans position ou largeur connue.`, citations: [{ path: `room.walls[${i}].label`, value: w.label }, { path: `room.obstacles[${k}].label`, value: ob.label }] };
        return;
      }
      blocked.push([off, off + ow]);
    });
    if (unknownRef) {
      excluded.push({ wallIndex: i, reason: unknownRef });
      return;
    }
    blocked.sort((x, y) => x[0] - y[0]);
    let cur = 0;
    for (const [s, e] of blocked) {
      if (s > cur) spans.push({ wallIndex: i, a: cur, b: Math.min(s, L) });
      cur = Math.max(cur, e);
    }
    if (cur < L) spans.push({ wallIndex: i, a: cur, b: L });
  });
  return { spans: spans.filter((s) => s.b - s.a >= 300), excluded };
}

class Builder {
  readonly placed: ProposedModule[] = [];
  private modules: PlacedModule[] = [];
  private fails = 0;
  constructor(
    private readonly content: ProjectContent,
    private readonly analysis: RoomAnalysis,
    private readonly params: RuleParams,
    private readonly catalog: Catalog,
  ) {}

  private conflictCount(mods: readonly PlacedModule[]): number {
    const res = evaluateLayout({ room: this.content.room, layout: { ...this.content.layout, modules: [...this.content.layout.modules, ...mods] } }, this.analysis, this.params, this.catalog);
    return res.filter((r) => r.status === 'FAIL' && CONFLICT_RULES.has(r.ruleId)).length;
  }

  /** Tente de poser la variante sur le mur à l'abscisse donnée ; refuse tout conflit certain supplémentaire. */
  tryPlace(variant: CatalogVariant, wallIndex: number, offsetMm: number): boolean {
    const f = this.analysis.frames[wallIndex] as WallFrame;
    const pose = placeOnWall(f, offsetMm, 0, variant.widthMm);
    const m = moduleFromVariant({ catalog: this.catalog, variant, id: `cand-${this.placed.length}`, at: '1970-01-01T00:00:00.000Z', placement: pose });
    const next = [...this.modules, m];
    const c = this.conflictCount(next);
    if (c > this.fails) return false;
    this.fails = c;
    this.modules = next;
    this.placed.push({ variantId: variant.variantId, wallId: this.content.room.walls[wallIndex]!.id, offsetMm });
    return true;
  }

  has(tag: string): boolean {
    return this.placed.some((p) => variantById(this.catalog, p.variantId)?.tags.includes(tag));
  }
}

/** Remplit [a ; b] dans le sens du mur (dir = +1) ou à rebours depuis b (dir = −1). Renvoie la position atteinte. */
function fillRun(bld: Builder, catalog: Catalog, wallIndex: number, a: number, b: number, dir: 1 | -1, wanted: readonly string[]): number {
  let cur = dir === 1 ? a : b;
  const room = () => (dir === 1 ? b - cur : cur - a);
  const place = (v: CatalogVariant): boolean => {
    for (let shift = 0; shift + v.widthMm <= room(); shift += STEP_MM) {
      const off = dir === 1 ? cur + shift : cur - shift - v.widthMm;
      if (bld.tryPlace(v, wallIndex, off)) {
        cur = dir === 1 ? off + v.widthMm : off;
        return true;
      }
    }
    return false;
  };
  for (const id of wanted) {
    const v = variantById(catalog, id);
    if (v && v.widthMm <= room()) place(v);
  }
  for (const id of STORAGE_FILL) {
    const v = variantById(catalog, id);
    if (!v) continue;
    let guard = 0;
    while (v.widthMm <= room() && guard++ < 40) {
      const off = dir === 1 ? cur : cur - v.widthMm;
      if (!bld.tryPlace(v, wallIndex, off)) break;
      cur = dir === 1 ? off + v.widthMm : off;
    }
  }
  const filler = variantById(catalog, 'gen-filler-50');
  if (filler && filler.widthMm <= room()) {
    const off = dir === 1 ? cur : cur - filler.widthMm;
    if (bld.tryPlace(filler, wallIndex, off)) cur = dir === 1 ? off + filler.widthMm : off;
  }
  return cur;
}

const functional = (needs: Needs, part: 'wet' | 'cook'): string[] =>
  part === 'wet'
    ? [...(needs.sink ? ['gen-sink-800'] : []), ...(needs.dishwasher ? ['gen-dishwasher-600'] : [])]
    : [...(needs.hob ? ['gen-hob-base-600'] : []), ...(needs.oven ? ['gen-tall-oven-600'] : [])];

/**
 * Ordre physique d'une ligne : besoins avant, plan de préparation (tiroirs) au milieu SEULEMENT s'il reste la place
 * après tous les besoins, besoins après. Un besoin n'est jamais évincé par un rangement optionnel.
 */
function runOrder(catalog: Catalog, before: readonly string[], after: readonly string[], spaceMm: number): string[] {
  const w = (ids: readonly string[]) => ids.reduce((acc, id) => acc + (variantById(catalog, id)?.widthMm ?? 0), 0);
  const prep = 'gen-base-600-drawers';
  return w(before) + w(after) + w([prep]) <= spaceMm ? [...before, prep, ...after] : [...before, ...after];
}

async function finish(strategy: Strategy, title: string, bld: Builder, reasons: Statement[], constraints: Statement[]): Promise<LayoutProposal> {
  const modules = bld.placed.map((p) => ({ ...p }));
  return { format: PROPOSAL_FORMAT, strategy, title, modules, reasons, constraints, signature: await proposalSignature(strategy, modules) };
}

const COMMON_CONSTRAINTS = (content: ProjectContent): Statement[] => {
  const out: Statement[] = [
    { text: 'Aucun élément fixe, aucune ouverture et aucune cote de la pièce n’est modifié : seuls des modules génériques sont ajoutés.', citations: [] },
    { text: 'Meubles hauts et hotte non proposés : au choix du client dans la palette.', citations: [] },
    { text: 'Dimensions des variantes génériques à valider ; aucun prix ni aucune référence fabricant.', citations: [] },
  ];
  content.room.openings.forEach((o, k) => {
    if (o.type === 'window') out.push({ text: `Fenêtre ${o.id} : aucun ancrage imposé (l’évier n’est pas placé d’office dessous).`, citations: [{ path: `room.openings[${k}].id`, value: o.id }] });
  });
  return out;
};

/**
 * Jusqu'à trois propositions (linéaire, en L, parallèle). O(S × n × R) avec S positions essayées, n modules, R règles.
 */
export async function generateLayouts(
  content: ProjectContent,
  catalog: Catalog,
  opts: { readonly needs?: Needs; readonly params?: RuleParams } = {},
): Promise<GenerationResult> {
  const needs = opts.needs ?? DEFAULT_NEEDS;
  const params = opts.params ?? DEFAULT_PARAMS;
  const analysis = analyzeRoom(content.room, params);
  const skipped: { strategy: Strategy; reason: Statement }[] = [];
  if (analysis.trace.status !== 'closed') {
    const reason = { text: 'Relevé non fermé ou incomplet : aucune implantation proposée (aucune position supposée).', citations: [] };
    return { proposals: [], skipped: STRATEGIES_ALL.map((strategy) => ({ strategy, reason })) };
  }
  const { spans, excluded } = freeSpans(content, analysis);
  const constraintsBase = [...COMMON_CONSTRAINTS(content), ...excluded.map((e) => e.reason)];
  const out: LayoutProposal[] = [];
  const refused = new Set(content.layout.refusedProposals);
  const fridge = needs.fridge ? ['gen-tall-fridge-600'] : [];

  /* Linéaire : plus long intervalle libre. */
  const longest = [...spans].sort((x, y) => (y.b - y.a) - (x.b - x.a) || x.wallIndex - y.wallIndex || x.a - y.a)[0];
  if (longest) {
    const bld = new Builder(content, analysis, params, catalog);
    fillRun(bld, catalog, longest.wallIndex, longest.a, longest.b, 1, runOrder(catalog, [...fridge, ...functional(needs, 'wet')], functional(needs, 'cook'), longest.b - longest.a));
    out.push(await finish('linear', 'Implantation linéaire', bld,
      [{ text: `Linéaire libre le plus long sur ${content.room.walls[longest.wallIndex]!.label} (mur de ${valueOrNull(content.room.walls[longest.wallIndex]!.lengthMm)} mm), hors baies de porte et éléments fixes.`, citations: wallCite(content, longest.wallIndex) }],
      constraintsBase));
  } else skipped.push({ strategy: 'linear', reason: { text: 'Aucun linéaire libre exploitable.', citations: [] } });

  /* En L : deux murs consécutifs à angle intérieur de 90°, libres jusqu'à l'angle. */
  const n = content.room.walls.length;
  let lDone = false;
  const lCandidates: { i: number; j: number; len: number }[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (valueOrNull(content.room.walls[i]!.interiorAngleDeg) !== 90) continue;
    const Li = valueOrNull(content.room.walls[i]!.lengthMm)!;
    const si = spans.find((s) => s.wallIndex === i && s.b === Li);
    const sj = spans.find((s) => s.wallIndex === j && s.a === 0);
    if (si && sj) lCandidates.push({ i, j, len: (si.b - si.a) + (sj.b - sj.a) });
  }
  lCandidates.sort((x, y) => y.len - x.len || x.i - y.i);
  for (const c of lCandidates) {
    const si = spans.find((s) => s.wallIndex === c.i && s.b === valueOrNull(content.room.walls[c.i]!.lengthMm))!;
    const sj = spans.find((s) => s.wallIndex === c.j && s.a === 0)!;
    const corner = variantById(catalog, 'gen-base-corner-900-end');
    if (!corner || si.b - si.a < corner.widthMm || sj.b - sj.a < corner.depthMm + 600) continue;
    const bld = new Builder(content, analysis, params, catalog);
    if (!bld.tryPlace(corner, c.i, si.b - corner.widthMm)) continue;
    fillRun(bld, catalog, c.i, si.a, si.b - corner.widthMm, -1, functional(needs, 'wet'));
    fillRun(bld, catalog, c.j, corner.depthMm, sj.b, 1, runOrder(catalog, functional(needs, 'cook'), fridge, sj.b - corner.depthMm));
    out.push(await finish('l_shape', 'Implantation en L', bld,
      [{ text: `Angle de 90° entre ${content.room.walls[c.i]!.label} et ${content.room.walls[c.j]!.label}, libres jusqu’à l’angle.`,
         citations: [...wallCite(content, c.i).slice(0, 1), { path: `room.walls[${c.i}].interiorAngleDeg.value`, value: 90 }, ...wallCite(content, c.j).slice(0, 1)] }],
      [...constraintsBase, { text: 'Meuble d’angle : partie aveugle derrière la ligne perpendiculaire (dimension générique à valider).', citations: [] }]));
    lDone = true;
    break;
  }
  if (!lDone) skipped.push({ strategy: 'l_shape', reason: { text: 'Aucun angle de 90° mesuré avec deux murs libres jusqu’à l’angle.', citations: [] } });

  /* Parallèle : deux murs opposés et face à face ; passage central ≥ cible de confort. */
  let pDone = false;
  const pairs: { i: number; j: number; gap: number; overlap: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const fi = analysis.frames[i]!;
      const fj = analysis.frames[j]!;
      // Face à face : caps opposés (écart normalisé de ±180°, à 0,01° près).
      if (Math.abs(Math.abs(((headingDeg(fi.dir) - headingDeg(fj.dir) + 540) % 360) - 180) - 180) > 0.01) continue;
      const gap = dot(sub(fj.start, fi.start), fi.inward);
      if (gap <= 0) continue;
      const u = (p: typeof fi.start) => dot(sub(p, fi.start), fi.dir);
      const overlap = Math.min(fi.lengthMm, Math.max(u(fj.start), u(fj.end))) - Math.max(0, Math.min(u(fj.start), u(fj.end)));
      if (overlap > 0) pairs.push({ i, j, gap, overlap });
    }
  }
  pairs.sort((x, y) => y.overlap - x.overlap || x.i - y.i);
  for (const pr of pairs) {
    const depth = 600;
    if (pr.gap - 2 * depth < params.passageComfortTargetMm) continue;
    const si = spans.filter((s) => s.wallIndex === pr.i).sort((x, y) => (y.b - y.a) - (x.b - x.a))[0];
    const sj = spans.filter((s) => s.wallIndex === pr.j).sort((x, y) => (y.b - y.a) - (x.b - x.a))[0];
    if (!si || !sj) continue;
    const bld = new Builder(content, analysis, params, catalog);
    fillRun(bld, catalog, pr.i, si.a, si.b, 1, functional(needs, 'wet'));
    fillRun(bld, catalog, pr.j, sj.a, sj.b, 1, [...functional(needs, 'cook'), ...fridge]);
    out.push(await finish('parallel', 'Implantation parallèle', bld,
      [{ text: `${content.room.walls[pr.i]!.label} et ${content.room.walls[pr.j]!.label} sont face à face : une ligne de chaque côté, passage central contrôlé par les règles.`,
         citations: [...wallCite(content, pr.i).slice(0, 1), ...wallCite(content, pr.j).slice(0, 1)] }],
      constraintsBase));
    pDone = true;
    break;
  }
  if (!pDone) skipped.push({ strategy: 'parallel', reason: { text: 'Aucune paire de murs face à face assez éloignés pour deux lignes et la cible de confort de passage.', citations: [] } });

  const proposals = out.filter((p) => p.modules.length > 0 && !refused.has(p.signature));
  for (const p of out) if (refused.has(p.signature)) skipped.push({ strategy: p.strategy, reason: { text: 'Proposition déjà refusée par le client : non reproposée.', citations: [] } });
  return { proposals, skipped };
}


/** Couverture fonctionnelle d'une proposition (corpus CAT-02). */
export function coveredNeeds(p: LayoutProposal, catalog: Catalog, needs: Needs): { readonly covered: boolean; readonly missing: readonly string[] } {
  const tags = new Set(p.modules.flatMap((m) => variantById(catalog, m.variantId)?.tags ?? []));
  const missing = (['sink', 'dishwasher', 'hob', 'fridge', 'oven'] as const).filter((k) => needs[k] && !tags.has(k));
  return { covered: missing.length === 0, missing };
}
