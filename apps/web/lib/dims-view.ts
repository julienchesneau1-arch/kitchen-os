/**
 * Présentation des cotes du Studio (P2, V9-S01) : format, cible et direction lisibles sur le plan.
 * Aucune valeur n'est arrondie à l'avantage de l'utilisateur : une cote affichée n'annonce jamais plus d'espace
 * libre que la valeur calculée (arrondi vers le bas au dixième de mm). La valeur exacte reste dans `data-value`.
 * Les côtés sont désignés par leur rôle (dos, façade, côté) et leur direction SUR LE PLAN, jamais par « gauche /
 * droite » du meuble, dont la convention diffère entre le plan (coin arrière gauche) et le métier (vu de face).
 */
import type { Vec2 } from '@kitchenos/geometry';
import type { Clearance, DimSide, DimTarget, Scene } from '@kitchenos/layout';

/** Cote affichée (mm) : entier si exacte, sinon un dixième arrondi vers le bas ; séparateurs français. */
export function fmtDim(d: number): string {
  const t = Math.floor(d * 10 + 1e-6) / 10;
  return t.toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(t) ? 0 : 1, maximumFractionDigits: 1 });
}

/** Nom lisible de la cible d'une cote : libellé du mur, du module (avec identifiant) ou de l'élément fixe. */
export function targetLabel(scene: Scene, t: DimTarget): string {
  if (t.kind === 'wall') return scene.walls.find((w) => w.id === t.id)?.label ?? t.id;
  if (t.kind === 'module') {
    const m = scene.modules.find((x) => x.id === t.id);
    return m ? `${m.label} (${m.id})` : t.id;
  }
  return scene.obstacles.find((o) => o.id === t.id)?.label ?? t.id;
}

const DIRS = ['vers la droite du plan', 'vers le haut-droite du plan', 'vers le haut du plan', 'vers le haut-gauche du plan',
  'vers la gauche du plan', 'vers le bas-gauche du plan', 'vers le bas du plan', 'vers le bas-droite du plan'] as const;

/** Direction lisible (8 secteurs de 45°) d'un vecteur du repère pièce, tel qu'il apparaît sur le plan (y vers le haut). */
export function planDirFr(d: Vec2): string {
  const a = (Math.atan2(d.y, d.x) * 180) / Math.PI;
  return DIRS[((Math.round(a / 45) % 8) + 8) % 8]!;
}

/** Angle de rotation (degrés, sens horaire écran) d'une flèche pointant vers +x pour suivre `d` sur le plan SVG. */
export const arrowDeg = (d: Vec2): number => Math.round((-Math.atan2(d.y, d.x) * 180) / Math.PI * 100) / 100 + 0;

export const SIDE_ROLE: Record<DimSide, string> = { left: 'Côté', right: 'Côté', back: 'Dos', front: 'Façade' };

/** Libellé accessible complet d'une cote. */
export function clearanceLabel(scene: Scene, c: Clearance): string {
  return `${SIDE_ROLE[c.side]} ${planDirFr(c.dir)} jusqu’à ${targetLabel(scene, c.target)}`;
}

/** Message après édition : la cote obtenue est dite quand elle diffère de la cote demandée (jamais un faux « fait »). */
export function clearanceDone(requestedMm: number, obtainedMm: number): string {
  if (Math.abs(obtainedMm - requestedMm) < 0.0005) return `Cote : ${fmtDim(requestedMm)} mm, fait.`;
  return `Cote : ${fmtDim(requestedMm)} mm demandés, ${fmtDim(obtainedMm)} mm obtenus (position au mm entier, sans aller plus près de la cible que demandé).`;
}
