/**
 * Symboles 2D fonctionnels GÉNÉRIQUES (P3a1, PRD-G2-03) : dérivés des seules étiquettes fonctionnelles du module
 * (`tags`) et de sa façade (`frontSpan`), jamais d'un nom ou d'une référence fabricant. Une étiquette inconnue ne
 * produit aucun symbole. Le libellé du module reste affiché à côté : jamais de couleur seule (CHARTE).
 *
 * Primitives en coordonnées PIÈCE (mm), toutes contenues dans l'emprise du module. Pur, O(1) par module.
 * Mêmes primitives pour le Studio, la W0 SVG et le PDF.
 */
import { COMPOSITION_ROWS } from '@kitchenos/domain';
import type { Vec2 } from '@kitchenos/geometry';
import { rigid, vec } from '@kitchenos/geometry';
import type { SceneModule } from './index';

export type PlanPrimitive =
  | { readonly kind: 'line'; readonly a: Vec2; readonly b: Vec2; readonly dashed: boolean }
  | { readonly kind: 'poly'; readonly pts: readonly Vec2[]; readonly dashed: boolean }
  | { readonly kind: 'circle'; readonly c: Vec2; readonly r: number }
  | { readonly kind: 'text'; readonly at: Vec2; readonly text: string; readonly sizeMm: number; readonly angleDeg: number };

export interface ModuleSymbol {
  readonly moduleId: string;
  /** Noms lisibles des symboles dessinés (lecteur d'écran, légende). */
  readonly names: readonly string[];
  readonly primitives: readonly PlanPrimitive[];
}

/** Étiquettes reconnues → nom du symbole. Toute autre étiquette (dont `storage`, `appliance`, `island`) : aucun symbole. */
export const SYMBOL_FR: Readonly<Record<string, string>> = Object.freeze({
  sink: 'évier',
  hob: 'plaque de cuisson',
  dishwasher: 'lave-vaisselle',
  oven: 'four',
  fridge: 'réfrigérateur',
  hood: 'hotte',
  drawers: 'tiroirs',
  corner: 'angle (partie aveugle)',
  filler: 'fileur',
});

/** Abréviations génériques françaises (aucune marque). */
const LETTER: Readonly<Record<string, string>> = { dishwasher: 'LV', oven: 'F', fridge: 'R' };

/** Angle de texte lisible (jamais à l'envers) pour une rotation de module donnée, dans ]-90 ; 90]. */
export function readableAngle(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  if (a > 90 + 1e-9) a -= 180;
  else if (a <= -90 + 1e-9) a += 180;
  return Math.round(a * 1000) / 1000 + 0;
}

/** Hachures à 45° du rectangle local [x0;x1] × [y0;y1], pas `step` (segments découpés au rectangle). */
function hatch(x0: number, y0: number, x1: number, y1: number, step: number): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  const w = x1 - x0;
  const h = y1 - y0;
  for (let c = step / 2; c < w + h; c += step) {
    // Droite x' + y' = c (repère local du rectangle), découpée à [0;w] × [0;h].
    const a = vec(Math.max(0, c - h), Math.min(h, c));
    const b = vec(Math.min(w, c), Math.max(0, c - w));
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) out.push([vec(x0 + a.x, y0 + a.y), vec(x0 + b.x, y0 + b.y)]);
  }
  return out;
}

/** Symbole d'un module de la scène (vide si aucune étiquette reconnue). */
export function planSymbols(m: SceneModule): ModuleSymbol {
  const w = m.widthMm;
  const d = m.depthMm;
  // Repère module → pièce (même transformation que `localToRoom`, sans dépendance circulaire).
  const L = (x: number, y: number): Vec2 => rigid(vec(x, y), m.rotationDeg, vec(m.xMm, m.yMm));
  const tags = new Set(m.tags);
  const prims: PlanPrimitive[] = [];
  const names: string[] = [];
  const angleDeg = readableAngle(m.rotationDeg);
  const small = Math.min(w, d);
  if (tags.has('sink')) {
    names.push(SYMBOL_FR['sink']!);
    const mx = Math.min(80, w * 0.15);
    prims.push({ kind: 'poly', pts: [L(mx, d * 0.18), L(w - mx, d * 0.18), L(w - mx, d * 0.82), L(mx, d * 0.82)], dashed: false });
    prims.push({ kind: 'circle', c: L(w / 2, d / 2), r: small * 0.045 });
  }
  if (tags.has('hob')) {
    names.push(SYMBOL_FR['hob']!);
    const r0 = small * 0.14;
    const r1 = small * 0.1;
    for (const [fx, fy, r] of [[0.3, 0.3, r0], [0.7, 0.3, r1], [0.3, 0.7, r1], [0.7, 0.7, r0]] as const) prims.push({ kind: 'circle', c: L(w * fx, d * fy), r });
  }
  if (tags.has('hood')) {
    names.push(SYMBOL_FR['hood']!);
    prims.push({ kind: 'line', a: L(0, 0), b: L(w, d), dashed: true }, { kind: 'line', a: L(w, 0), b: L(0, d), dashed: true });
  }
  for (const t of ['dishwasher', 'oven', 'fridge'] as const) {
    if (!tags.has(t)) continue;
    names.push(SYMBOL_FR[t]!);
    // Côté façade (0,72·d) : hors du centre (libellé du module) et hors de la zone des meubles hauts (≤ 350 mm du mur).
    prims.push({ kind: 'text', at: L(w / 2, d * 0.72), text: LETTER[t]!, sizeMm: Math.min(small * 0.2, 100), angleDeg });
  }
  // Composition générique choisie (D-R11-52) : elle décide du symbole ; sinon les étiquettes (état antérieur).
  const drawerRows = m.frontComposition ? COMPOSITION_ROWS[m.frontComposition].some((r) => r.kind !== 'door') : tags.has('drawers') && !tags.has('hob');
  if (drawerRows) {
    names.push(m.frontComposition ? `${SYMBOL_FR['drawers']!} (composition générique)` : SYMBOL_FR['drawers']!);
    for (const y of [d - 45, d - 90]) prims.push({ kind: 'line', a: L(w * 0.2, y), b: L(w * 0.8, y), dashed: false });
  }
  if (tags.has('corner')) {
    // Partie aveugle = complément de la partie ouvrante de la façade (donnée du module, jamais supposée).
    const { fromMm, toMm } = m.frontSpan;
    const blind: [number, number] | null = fromMm > 0 ? [0, fromMm] : toMm < w ? [toMm, w] : null;
    if (blind) {
      names.push(SYMBOL_FR['corner']!);
      prims.push({ kind: 'line', a: L(blind[0], 0), b: L(blind[1], d), dashed: false }, { kind: 'line', a: L(blind[1], 0), b: L(blind[0], d), dashed: false });
    }
  }
  if (tags.has('filler')) {
    names.push(SYMBOL_FR['filler']!);
    for (const [a, b] of hatch(0, 0, w, d, Math.max(30, small * 0.6))) prims.push({ kind: 'line', a: L(a.x, a.y), b: L(b.x, b.y), dashed: false });
  }
  return { moduleId: m.id, names, primitives: prims };
}

/**
 * Libellé d'un module sur un plan : « id · l×p » s'il tient dans l'emprise, sinon l'identifiant seul, sinon rien
 * (le module reste nommé dans la liste et le titre accessible). Largeur estimée 0,56 em ; marge 10 % de la largeur.
 */
export function moduleLabel(m: SceneModule, fontMm: number): string | null {
  const full = `${m.id} · ${m.widthMm}×${m.depthMm}`;
  if (fontMm * 1.2 > m.depthMm) return null;
  for (const t of [full, m.id]) if (t.length * 0.56 * fontMm <= m.widthMm * 0.9) return t;
  return null;
}
