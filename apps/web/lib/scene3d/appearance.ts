/**
 * Couche 2/3 de la vue 3D : APPARENCE. Associe une matière à chaque emplacement (`SurfaceSlot`) de la géométrie.
 * Ne lit ni n'écrit la géométrie, la nomenclature ou la W0 : changer d'apparence ne change aucune empreinte technique.
 *
 * P3a2 : fondation seulement — une apparence neutre par défaut et des états d'affichage (conflit, sélection).
 * P3b y branchera les ambiances et la personnalisation (intentions esthétiques génériques, jamais une finition de
 * marque : la finition réelle reste choisie avec le concepteur).
 */
import type { SurfaceSlot } from './geometry';
import tokens from '../tokens.json';

const c = tokens.color;
/** Jeton « #RRGGBB » → 0xRRGGBB : aucune couleur codée hors des jetons Maison vivante. */
const hex = (s: string): number => Number.parseInt(s.slice(1), 16);

export interface MaterialSpec {
  readonly id: string;
  /** Libellé lisible (jamais une référence ni une marque). */
  readonly label: string;
  /** Couleur sRGB 0xRRGGBB. */
  readonly color: number;
  readonly roughness: number;
  readonly metalness: number;
  /** Opacité (1 = opaque). */
  readonly opacity: number;
}

export interface Appearance {
  readonly id: string;
  readonly label: string;
  readonly slots: Readonly<Record<SurfaceSlot, MaterialSpec>>;
}

const m = (id: string, label: string, color: number, roughness = 0.8, opacity = 1, metalness = 0): MaterialSpec => ({ id, label, color, roughness, metalness, opacity });

/** Apparence neutre « Maison vivante » : volumes lisibles, aucune matière suggérée comme réelle. */
export const NEUTRAL_APPEARANCE: Appearance = {
  id: 'neutral-1',
  label: 'Neutre (volumes)',
  slots: {
    walls: m('neutral-walls', 'Murs', hex(c.surface), 0.95),
    floor: m('neutral-floor', 'Sol', hex(c['sand-soft']), 0.9),
    carcass: m('neutral-carcass', 'Caissons', hex(c.sand), 0.75),
    fronts: m('neutral-fronts', 'Façades', hex(c.paper), 0.6),
    worktop: m('neutral-worktop', 'Plan de travail (surface)', hex(c.line), 0.55),
    obstacle: m('neutral-obstacle', 'Élément fixe', hex(c['warning-soft']), 0.8),
    marker: m('neutral-marker', 'Ouverture à vérifier', hex(c.sage), 0.9, 0.55),
    appliance: m('neutral-appliance', 'Silhouette d’appareil', hex(c.ink), 1),
    plinth: m('neutral-plinth', 'Socle', hex(c.muted), 0.7),
    handles: m('neutral-handles', 'Poignées et gorges', hex(c.ink), 0.45),
    splashback: m('neutral-splashback', 'Crédence', hex(c['sage-soft']), 0.6),
    inox: m('neutral-inox', 'Inox (équipement)', hex(c.sand), 0.35, 1, 0.35),
    glass: m('neutral-glass', 'Verre noir (équipement)', hex(c.ink), 0.2),
  },
};

/** Fond de la vue 3D : même papier que le plan 2D. */
export const BACKGROUND_3D = hex(c.paper);

/** États d'affichage : jamais la couleur seule (contour de sélection, contour pointillé et mention « en conflit »). */
export const DISPLAY_STATES = {
  conflict: { color: hex(c.danger), fill: hex(c['danger-soft']), label: 'En conflit' },
  selection: { color: hex(c.focus), label: 'Sélection' },
  /** Joints entre meubles : arêtes des enveloppes, trait discret (lisibilité des unités, pas un statut). */
  joint: { color: hex(c.ink), opacity: 0.3, label: 'Joint de meuble' },
} as const;

/**
 * Éclairage neutre (fondation P3b) : ciel/sol hémisphérique + soleil directionnel, SANS ombres portées en P3a2.
 * Description pure ; la vue WebGL l'instancie. Direction du soleil : repère monde (m), depuis la cible.
 */
export interface LightingRig {
  readonly id: string;
  readonly hemisphere: { readonly sky: number; readonly ground: number; readonly intensity: number };
  readonly sun: { readonly direction: readonly [number, number, number]; readonly intensity: number; readonly shadows: boolean };
}
export const NEUTRAL_LIGHTING: LightingRig = {
  id: 'neutral-light-1',
  hemisphere: { sky: 0xffffff, ground: hex(c.line), intensity: 2.1 },
  sun: { direction: [4, 8, 6], intensity: 1.3, shadows: false },
};

/** Matière d'un emplacement ; une surcharge ne s'applique qu'à son emplacement (aucune autre conséquence). */
export function materialFor(app: Appearance, slot: SurfaceSlot, overrides: Readonly<Partial<Record<SurfaceSlot, MaterialSpec>>> = {}): MaterialSpec {
  return overrides[slot] ?? app.slots[slot];
}
