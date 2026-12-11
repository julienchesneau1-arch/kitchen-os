/**
 * Couleurs du plan 2D (SVG), dérivées des jetons Maison vivante (lib/tokens.json) : aucune valeur codée ailleurs.
 * Le thème n'agit que sur l'affichage : la scène, son empreinte et les commandes sont inchangées.
 */
import tokens from './tokens.json';

const c = tokens.color;
export const PLAN = {
  /** Fond de la zone de plan et gomme des baies dans le trait du mur. */
  background: c.paper,
  /** Sol de la pièce : blanc chaud. */
  floor: c.surface,
  wall: c.ink,
  /** Longueur inconnue (jamais supposée). */
  unknown: c.danger,
  opening: c.sage,
  obstacleFill: c['warning-soft'],
  obstacleStroke: c.warning,
  ghostFill: c['focus-soft'],
  ghostStroke: c.focus,
  moduleBase: c['sand-soft'],
  moduleTall: c.sand,
  moduleWall: c.surface,
  moduleStroke: c.muted,
  conflictFill: c['danger-soft'],
  conflictStroke: c.danger,
  selected: c.focus,
  front: c.ink,
  label: c.ink,
  /** Cotes : argile foncée (texte AA), halo papier. */
  dimension: c['clay-text'],
  origin: c.clay,
} as const;
