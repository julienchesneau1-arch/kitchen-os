/**
 * Couche 3/3 de la vue 3D : DÉCOR indicatif (Living Engine, P3c). Hors projet technique : jamais dans la scène
 * canonique, le `geometryHash`, la nomenclature, le Passport ni l'export W0.
 *
 * P3a2 : contrat seulement (aucun objet généré). Un décor se pose sur des surfaces d'accueil libres de la géométrie
 * (lecture seule) ; il peut être ajouté, retiré ou modifié sans changer l'implantation ni son empreinte.
 */
import type { Vec3 } from './geometry';

export type DecorIntensity = 'none' | 'light' | 'lived';

export interface DecorInstance {
  readonly id: string;
  /** Recette générique (ex. « bol », « plante ») : jamais un produit, une marque ni un prix. */
  readonly recipe: string;
  /** Élément d'accueil de la géométrie (lecture seule) : module, îlot, étagère. */
  readonly hostId: string;
  /** Position (mm, repère pièce) et cap (degrés). */
  readonly position: Vec3;
  readonly headingDeg: number;
  /** Boîte englobante locale (mm), pour le contrôle de collision du décor. */
  readonly size: Vec3;
}

export interface DecorLayer {
  readonly format: 'kitchenos.decor/1';
  readonly intensity: DecorIntensity;
  /** Graine déterministe (même graine → même décor). */
  readonly seed: number;
  readonly instances: readonly DecorInstance[];
}

/** Aucun décor (défaut P3a2). */
export const EMPTY_DECOR: DecorLayer = { format: 'kitchenos.decor/1', intensity: 'none', seed: 0, instances: [] };

/**
 * Libellé obligatoire dès qu'un décor est affiché. Le décor n'est jamais exporté : la W0 et le Passport ne prennent
 * pas de couche de décor en entrée (aucun paramètre ne la transporte).
 */
export const DECOR_LABEL = 'Décor indicatif, hors projet technique';
