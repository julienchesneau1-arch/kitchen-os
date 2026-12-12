/**
 * Bibliothèque d'ASPECTS génériques (P3b2b, D-R11-54) : intentions esthétiques nommées par leur apparence,
 * jamais une matière réelle, un produit, une épaisseur, un usage ni une marque (contrat Surface Engine R4).
 */
import type { PresentationSurface, SurfaceFinish } from '@kitchenos/domain';

export type TextureMap = 'diff' | 'nor_gl' | 'rough';
export interface TextureLevel {
  readonly url: string;
  readonly bytes: number;
}
/** Jeu de textures CC0 dérivé (registre `docs/ASSETS_REGISTER.csv`) ; 1024 = palier 0, 512 = palier 1. */
export interface TextureSet {
  readonly meanColor: string;
  readonly roughMean: number | null;
  readonly diff?: Readonly<Partial<Record<1024 | 512, TextureLevel>>>;
  readonly nor_gl?: Readonly<Partial<Record<1024 | 512, TextureLevel>>>;
  readonly rough?: Readonly<Partial<Record<1024 | 512, TextureLevel>>>;
}

export type AspectFamily = 'uni' | 'bois' | 'mineral' | 'metal' | 'sol' | 'mur';

export interface AspectTexture {
  /** Clé de `TEXTURE_SETS`. */
  readonly set: string;
  /** Cartes utilisées : sans `diff`, la couleur vient de l'aspect et la texture ne donne que le relief et la rugosité. */
  readonly maps: readonly TextureMap[];
  /** Échelle physique : la texture couvre `tileMm` × `tileMm`. */
  readonly tileMm: number;
  /** `source` = dimension publiée par la source ; `convention` = convention d'affichage (H-47), jamais une mesure. */
  readonly tileSource: 'source' | 'convention';
}

export interface Aspect {
  readonly id: string;
  /** Libellé d'interface : « Aspect … », sans jargon ni marque. */
  readonly label: string;
  readonly family: AspectFamily;
  readonly surfaces: readonly PresentationSurface[];
  readonly finishes: readonly SurfaceFinish[];
  readonly defaultFinish: SurfaceFinish;
  /** Veinage orientable (bois) ; sinon `grain` est ignoré. */
  readonly grain: boolean;
  /** Couleur d'échantillon et de palier 2 (moyenne sRGB de la texture quand elle existe). */
  readonly color: string;
  /** Multiplicateur appliqué à la diffuse (ex. assombrir un bois) ; blanc = texture telle quelle. */
  readonly tint: string;
  readonly metalness: number;
  readonly texture: AspectTexture | null;
  /** Précision affichée avec l'aspect (ex. crédence peinte = pas de crédence rapportée). */
  readonly note?: Partial<Record<PresentationSurface, string>>;
}
