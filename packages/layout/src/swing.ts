/**
 * Débattement d'un vantail de porte ou de fenêtre de la PIÈCE (P1 : `SwingSpec` saisi au relevé — côté et charnière).
 * Source unique (P3a2, gate P3a1) : la règle R-LAY-005 (contrôle) et les symboles de plan (Studio, W0 SVG, PDF)
 * appellent la même fonction ; aucune seconde mécanique.
 *
 * Les portes de MEUBLES n'ont pas de côté de charnière dans le modèle : R-LAY-007 teste les deux côtés par prudence
 * et aucun plan ne dessine leur sens (rien n'est inventé).
 */
import type { Vec2 } from '@kitchenos/geometry';
import { add, length, scale, sub } from '@kitchenos/geometry';
import type { SwingSpec } from '@kitchenos/domain';
import type { Scene, SceneOpening } from './index';
import { wallAxes } from './chains';

/** Quart de disque balayé : charnière `h`, direction vantail fermé `u`, direction d'ouverture `n`, rayon `r` (mm). */
export interface SwingQuarter {
  readonly h: Vec2;
  readonly u: Vec2;
  readonly n: Vec2;
  readonly r: number;
}

/**
 * Vantail unique, charnière déclarée. `start` + `dir` (unitaire) = repère du mur, `offsetMm` = début de baie,
 * `normal` = côté d'ouverture (unitaire). Mêmes opérations, dans le même ordre, que R-LAY-005 avant extraction.
 */
export function swingQuarter(start: Vec2, dir: Vec2, normal: Vec2, offsetMm: number, widthMm: number, hinge: 'wall_start' | 'wall_end'): SwingQuarter {
  const h = hinge === 'wall_start' ? add(start, scale(dir, offsetMm)) : add(start, scale(dir, offsetMm + widthMm));
  const u = hinge === 'wall_start' ? dir : scale(dir, -1);
  return { h, u, n: normal, r: widthMm };
}

export interface OpeningSwingSymbol {
  readonly openingId: string;
  readonly side: SwingSpec['side'];
  /** Fenêtre (allège) : tracé pointillé ; porte ou porte-fenêtre : trait plein. */
  readonly dashed: boolean;
  /** Vantail ouvert à 90° : charnière → extrémité. */
  readonly leaf: readonly [Vec2, Vec2];
  /** Arc du débattement (polyligne, extrémité fermée → extrémité ouverte). */
  readonly arc: readonly Vec2[];
  /** Titre lisible (jamais de couleur seule). */
  readonly title: string;
}

const ARC_STEPS = 12;
const SIDE_FR: Readonly<Record<'into_room' | 'out_of_room', string>> = { into_room: 'vers la pièce', out_of_room: 'vers l’extérieur' };

/**
 * Symboles de débattement des ouvertures de la scène. Seulement si le sens est CONNU, avec charnière, ouvrant vers
 * la pièce ou vers l'extérieur, et le relevé fermé (côté intérieur défini) ; sinon aucun arc (coulissant, baie libre,
 * sens ou charnière inconnus). O(murs + ouvertures).
 */
export function openingSwingSymbols(scene: Scene): OpeningSwingSymbol[] {
  if (scene.traceStatus !== 'closed') return [];
  const axes = new Map(wallAxes(scene).map((a) => [a.wallId, a]));
  const out: OpeningSwingSymbol[] = [];
  for (const o of scene.openings) out.push(...symbolFor(o, axes.get(o.wallId)?.outward ?? null));
  return out;
}

function symbolFor(o: SceneOpening, outward: Vec2 | null): OpeningSwingSymbol[] {
  const sw = o.swing;
  if (!sw || !outward || sw.hinge === 'na' || (sw.side !== 'into_room' && sw.side !== 'out_of_room')) return [];
  const d = sub(o.b, o.a);
  const w = length(d);
  if (w <= 0) return [];
  const dir = scale(d, 1 / w);
  const normal = sw.side === 'into_room' ? scale(outward, -1) : outward;
  const q = swingQuarter(o.a, dir, normal, 0, w, sw.hinge);
  const arc: Vec2[] = [];
  for (let i = 0; i <= ARC_STEPS; i++) {
    const t = (i / ARC_STEPS) * (Math.PI / 2);
    arc.push(add(q.h, add(scale(q.u, q.r * Math.cos(t)), scale(q.n, q.r * Math.sin(t)))));
  }
  const kind = o.type === 'window' ? 'fenêtre' : o.type === 'french_window' ? 'porte-fenêtre' : 'porte';
  const hingeFr = sw.hinge === 'wall_start' ? 'charnière côté début du mur' : 'charnière côté fin du mur';
  return [{
    openingId: o.id, side: sw.side, dashed: o.type === 'window', leaf: [q.h, add(q.h, scale(q.n, q.r))], arc,
    title: `${o.id} : ${kind}, ouverture ${SIDE_FR[sw.side]}, ${hingeFr} (relevé)`,
  }];
}
