/**
 * Cotation extérieure (P3a1, PRD-G2-02) : chaînes de cotes hors de la pièce, parallèles à chaque mur (murs obliques
 * compris), placées sans chevauchement d'étiquettes. Une seule source pour le Studio, la W0 SVG et le PDF.
 *
 * Exactitude : les segments d'une chaîne partitionnent le mur ; la somme exacte des partiels = la longueur du mur.
 * Affichage au mm entier ; une valeur non entière est marquée « ≈ » (ou « env. » là où la police n'a pas « ≈ ») avec
 * la valeur exacte en titre, jamais ajustée en silence pour « faire juste » (R11).
 * Croisements (P3a2, gate P3a1) : deux chaînes de murs différents se croisent nécessairement près d'un angle rentrant ;
 * la ligne placée en second est interrompue au croisement, et toute ligne est interrompue sous l'étiquette d'une autre
 * chaîne (convention de dessin : une cote ne passe jamais sous un texte ni à travers une autre ligne de cote).
 * Pur, déterministe ; placement O(n log n) (tri) + O(n) attendu (grille spatiale) ; interruptions O(C² + C·S),
 * C chaînes (≤ 4 par mur) et S étiquettes.
 */
import type { Vec2 } from '@kitchenos/geometry';
import { add, dot, scale, sub, vec } from '@kitchenos/geometry';
import type { ChainRole, SegmentKind, WallAxis } from './chains';
import { wallAxes, wallChains } from './chains';
import type { Scene } from './index';

export interface ExteriorOptions {
  /** Hauteur de texte (mm de plan). */
  readonly fontMm: number;
  /** Distance mur → première chaîne (mm de plan). */
  readonly firstOffsetMm: number;
  /** Écart entre deux chaînes successives (mm de plan). */
  readonly levelStepMm: number;
  /** Préfixe d'une valeur non entière (défaut « ≈ ») ; le PDF en polices standard (sans « ≈ ») passe « env. ». */
  readonly approxPrefix?: string;
}

/** Options proportionnelles à une unité d'annotation (Studio : 14 px à l'écran ; PDF : corps en points). */
export function exteriorOptions(unitMm: number): ExteriorOptions {
  return { fontMm: unitMm * 0.8, firstOffsetMm: unitMm * 1.6, levelStepMm: unitMm * 1.5 };
}

export interface DimLabel {
  readonly text: string;
  /** Texte de titre (lecteur d'écran, infobulle) : rôle, nature et valeur exacte. */
  readonly title: string;
  readonly at: Vec2;
  /** Angle du texte (degrés, repère pièce y vers le haut), dans ]-90 ; 90] : jamais à l'envers. */
  readonly angleDeg: number;
  readonly deported: boolean;
  readonly leader: readonly [Vec2, Vec2] | null;
  /** Emprise du texte (4 sommets), utilisée pour l'anti-chevauchement. */
  readonly box: readonly Vec2[];
  readonly approx: boolean;
}

export interface PlacedDimSegment {
  readonly fromMm: number;
  readonly toMm: number;
  /** Valeur exacte (mm). */
  readonly valueMm: number;
  readonly kind: SegmentKind;
  readonly refIds: readonly string[];
  readonly p0: Vec2;
  readonly p1: Vec2;
  readonly label: DimLabel;
}

export interface PlacedChain {
  readonly wallId: string;
  readonly role: ChainRole;
  readonly level: number;
  readonly offsetMm: number;
  readonly line: readonly [Vec2, Vec2];
  /** Parties DESSINÉES de `line` : interrompue aux croisements avec une chaîne placée avant et sous les étiquettes des autres chaînes. */
  readonly strokes: readonly (readonly [Vec2, Vec2])[];
  readonly extensions: readonly (readonly [Vec2, Vec2])[];
  readonly segments: readonly PlacedDimSegment[];
  readonly totalMm: number;
  /** Somme des valeurs AFFICHÉES = longueur affichée (faux → au moins une cote « ≈ »). */
  readonly displaySumConsistent: boolean;
}

export interface ExteriorDimensions {
  readonly chains: readonly PlacedChain[];
  /** Étiquettes restées en chevauchement après recherche de place (attendu : 0 ; jamais masqué). */
  readonly collisions: number;
  /** Ouvertures non cotées faute de position (jamais placées à une position supposée). */
  readonly unplacedOpenings: readonly string[];
  readonly bounds: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number } | null;
}

export const ROLE_FR: Readonly<Record<ChainRole, string>> = { base: 'meubles bas', upper: 'meubles hauts', openings: 'ouvertures', total: 'longueur du mur' };
export const KIND_FR: Readonly<Record<SegmentKind, string>> = { module: 'meuble', gap: 'espace libre', overlap: 'chevauchement', opening: 'ouverture', pier: 'trumeau', total: 'total' };

/** Valeur exacte au µm (précision de la scène). */
const exact = (v: number): number => Math.round(v * 1000) / 1000;
const isInt = (v: number): boolean => Math.abs(exact(v) - Math.round(v)) < 0.0005;
const fmtInt = (v: number): string => Math.round(v).toLocaleString('fr-FR');
const fmtExact = (v: number): string => exact(v).toLocaleString('fr-FR', { maximumFractionDigits: 3 });

/** Nom de mur abrégé pour l'étiquette (le titre garde le nom complet). */
const short = (s: string): string => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

/** Largeur de texte estimée (chiffres ≈ 0,56 em, Helvetica / Source Sans). */
const textWidth = (s: string, f: number): number => s.length * 0.56 * f;

function textAngle(dir: Vec2): number {
  let a = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  if (a > 90 + 1e-9) a -= 180;
  else if (a <= -90 + 1e-9) a += 180;
  return Math.round(a * 1000) / 1000 + 0;
}

function rectBox(c: Vec2, u: Vec2, n: Vec2, hw: number, hh: number): Vec2[] {
  const du = scale(u, hw);
  const dn = scale(n, hh);
  return [sub(sub(c, du), dn), sub(add(c, du), dn), add(add(c, du), dn), add(sub(c, du), dn)];
}

/** Recouvrement strict de deux rectangles orientés (axes séparateurs). */
function boxesOverlap(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < 2; i++) {
      const e = sub(poly[i + 1]!, poly[i]!);
      const ax = vec(-e.y, e.x);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of a) { const t = dot(p, ax); a0 = Math.min(a0, t); a1 = Math.max(a1, t); }
      for (const p of b) { const t = dot(p, ax); b0 = Math.min(b0, t); b1 = Math.max(b1, t); }
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}

/** Grille spatiale des étiquettes placées : requête O(1) attendue. */
class LabelGrid {
  private readonly cells = new Map<string, (readonly Vec2[])[]>();
  constructor(private readonly size: number) {}
  private keys(box: readonly Vec2[]): string[] {
    const xs = box.map((p) => p.x);
    const ys = box.map((p) => p.y);
    const k: string[] = [];
    for (let i = Math.floor(Math.min(...xs) / this.size); i <= Math.floor(Math.max(...xs) / this.size); i++)
      for (let j = Math.floor(Math.min(...ys) / this.size); j <= Math.floor(Math.max(...ys) / this.size); j++) k.push(`${i}:${j}`);
    return k;
  }
  hits(box: readonly Vec2[]): boolean {
    for (const k of this.keys(box)) for (const b of this.cells.get(k) ?? []) if (boxesOverlap(box, b)) return true;
    return false;
  }
  add(box: readonly Vec2[]): void {
    for (const k of this.keys(box)) {
      const c = this.cells.get(k);
      if (c) c.push(box);
      else this.cells.set(k, [box]);
    }
  }
}

const MAX_ROWS = 8;

/** Paramètre (mm depuis p0) du croisement propre de [p0 ; p1] et [q0 ; q1] ; null si parallèles ou hors segments. */
function crossingAt(p0: Vec2, p1: Vec2, q0: Vec2, q1: Vec2): number | null {
  const r = sub(p1, p0);
  const s = sub(q1, q0);
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const w = sub(q0, p0);
  const t = (w.x * s.y - w.y * s.x) / den;
  const v = (w.x * r.y - w.y * r.x) / den;
  if (t <= 1e-9 || t >= 1 - 1e-9 || v <= 1e-9 || v >= 1 - 1e-9) return null;
  return t * Math.hypot(r.x, r.y);
}

/** Intervalle (mm depuis p0) de [p0 ; p1] contenu dans le polygone convexe `poly` (Cyrus–Beck) ; null si disjoint. */
function insideConvex(p0: Vec2, p1: Vec2, poly: readonly Vec2[]): readonly [number, number] | null {
  const d = sub(p1, p0);
  const L = Math.hypot(d.x, d.y);
  if (L <= 0) return null;
  const c = poly.reduce((acc, q) => add(acc, scale(q, 1 / poly.length)), vec(0, 0));
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const e = sub(poly[(i + 1) % poly.length]!, a);
    let n = vec(e.y, -e.x);
    if (dot(n, sub(c, a)) > 0) n = scale(n, -1); // normale sortante
    const num = dot(n, sub(a, p0));
    const den = dot(n, d);
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
    const t = num / den;
    if (den < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0 * L, t1 * L];
}

/** Parties de [p0 ; p1] hors des intervalles bloqués (mm depuis p0). */
function strokesOf(p0: Vec2, p1: Vec2, blocked: (readonly [number, number])[]): (readonly [Vec2, Vec2])[] {
  const d = sub(p1, p0);
  const L = Math.hypot(d.x, d.y);
  if (L <= 0) return [];
  const u = scale(d, 1 / L);
  const out: (readonly [Vec2, Vec2])[] = [];
  let from = 0;
  for (const [a, b] of [...blocked].sort((x, y) => x[0] - y[0])) {
    if (a > from + 1e-9) out.push([add(p0, scale(u, from)), add(p0, scale(u, Math.min(a, L)))]);
    from = Math.max(from, b);
    if (from >= L) break;
  }
  if (from < L - 1e-9) out.push([add(p0, scale(u, from)), p1]);
  return out;
}

/**
 * Place toutes les chaînes de cotes extérieures. Relevé non fermé → aucune cote (jamais de cote sur un plan
 * non traçable). Ordre de placement déterministe : murs, puis chaînes de l'intérieur vers l'extérieur.
 */
export function exteriorDimensions(scene: Scene, opts: ExteriorOptions): ExteriorDimensions {
  const unplacedOpenings = scene.unplaced.filter((u) => u.kind === 'opening').map((u) => u.id);
  const chains = wallChains(scene);
  if (!chains.length) return { chains: [], collisions: 0, unplacedOpenings, bounds: null };
  const axes = new Map<string, WallAxis>(wallAxes(scene).map((a) => [a.wallId, a]));
  const f = opts.fontMm;
  const rowStep = f * 1.3;
  const grid = new LabelGrid(Math.max(f * 6, 1));
  const placed: PlacedChain[] = [];
  let collisions = 0;
  const pts: Vec2[] = [];
  let wallId = '';
  let offset = 0;
  let level = 0;
  for (const ch of chains) {
    const ax = axes.get(ch.wallId)!;
    if (ch.wallId !== wallId) { wallId = ch.wallId; offset = opts.firstOffsetMm; level = 0; }
    const at = (s: number, d: number): Vec2 => add(add(ax.a, scale(ax.dir, s)), scale(ax.outward, d));
    const angleDeg = textAngle(ax.dir);
    const name = scene.walls[ax.wallIndex]?.label.trim() ?? '';
    const line: [Vec2, Vec2] = [at(0, offset), at(ch.lengthMm, offset)];
    const cuts = [0, ...ch.segments.map((s) => s.toMm)];
    const extensions = cuts.map((s) => [at(s, f * 0.3), at(s, offset + f * 0.4)] as const);
    let maxRow = -1;
    const segments: PlacedDimSegment[] = ch.segments.map((s) => {
      const v = s.toMm - s.fromMm;
      const approx = !isInt(v);
      // Sous le demi-millimètre, l'entier afficherait « 0 » : valeur exacte au µm, toujours marquée « ≈ ».
      const value = `${approx ? (opts.approxPrefix ?? '≈ ') : ''}${approx && Math.round(v) === 0 ? fmtExact(v) : fmtInt(v)}`;
      // Chaîne « total » : nom du mur en tête (lisible hors de la pièce, jamais masqué par les meubles).
      const text = ch.role === 'total' && name ? `${short(name)} : ${value}` : value;
      const title = `${ROLE_FR[ch.role]}${ch.role === 'total' && name ? ` ${name}` : ''} — ${KIND_FR[s.kind]}${s.refIds.length ? ` (${s.refIds.join(', ')})` : ''} : ${fmtExact(v)} mm`;
      const w = textWidth(text, f);
      const mid = (s.fromMm + s.toMm) / 2;
      const candidates: { row: number; c: Vec2 }[] = [];
      if (w + f * 0.3 <= v) candidates.push({ row: -1, c: at(mid, offset + f * 0.75) });
      for (let r = 0; r < MAX_ROWS; r++) candidates.push({ row: r, c: at(mid, offset + f * 0.75 + (r + 1) * rowStep) });
      let pick = candidates[candidates.length - 1]!;
      let box = rectBox(pick.c, ax.dir, ax.outward, w / 2 + f * 0.1, f * 0.55);
      let free = false;
      for (const cand of candidates) {
        const b = rectBox(cand.c, ax.dir, ax.outward, w / 2 + f * 0.1, f * 0.55);
        if (!grid.hits(b)) { pick = cand; box = b; free = true; break; }
      }
      if (!free) collisions++;
      grid.add(box);
      maxRow = Math.max(maxRow, pick.row);
      const deported = pick.row >= 0;
      pts.push(...box);
      return {
        fromMm: s.fromMm, toMm: s.toMm, valueMm: v, kind: s.kind, refIds: s.refIds,
        p0: at(s.fromMm, offset), p1: at(s.toMm, offset),
        label: { text, title, at: pick.c, angleDeg, deported, leader: deported ? [at(mid, offset), sub(pick.c, scale(ax.outward, f * 0.55))] as const : null, box, approx },
      };
    });
    const shown = segments.reduce((acc, s) => acc + Math.round(s.valueMm), 0);
    placed.push({
      wallId: ch.wallId, role: ch.role, level, offsetMm: offset, line, strokes: [line], extensions, segments, totalMm: ch.lengthMm,
      displaySumConsistent: shown === Math.round(ch.lengthMm),
    });
    pts.push(line[0], line[1]);
    offset += opts.levelStepMm + (maxRow + 1) * rowStep;
    level++;
  }
  // Interruptions : croisement avec une chaîne d'un autre mur placée AVANT (la première reste continue) ; passage sous
  // l'étiquette d'une chaîne d'un autre mur. Marges proportionnelles au corps du texte.
  const gap = f * 0.45;
  const withStrokes = placed.map((c, i) => {
    const blocked: (readonly [number, number])[] = [];
    placed.forEach((o, j) => {
      if (o.wallId === c.wallId) return;
      if (j < i) {
        const t = crossingAt(c.line[0], c.line[1], o.line[0], o.line[1]);
        if (t !== null) blocked.push([t - gap, t + gap]);
      }
      for (const sg of o.segments) {
        const iv = insideConvex(c.line[0], c.line[1], sg.label.box);
        if (iv) blocked.push([iv[0] - f * 0.15, iv[1] + f * 0.15]);
      }
    });
    return blocked.length ? { ...c, strokes: strokesOf(c.line[0], c.line[1], blocked) } : c;
  });
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { chains: withStrokes, collisions, unplacedOpenings, bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) } };
}
