/**
 * 20 aspects génériques (≤ 20, D-R11-58) : couleurs « uni » de la charte Maison vivante, textures CC0 Poly Haven
 * dérivées (registre `docs/ASSETS_REGISTER.csv`). Rugosité par finition : hypothèse d'affichage H-47.
 */
import type { PresentationSurface, SurfaceFinish } from '@kitchenos/domain';
import { TEXTURE_SETS } from './textures.generated';
import type { Aspect, AspectFamily, AspectTexture } from './types';

const CABINET: readonly PresentationSurface[] = ['fronts', 'carcass', 'plinth'];
const ALL_FINISHES: readonly SurfaceFinish[] = ['matt', 'satin', 'gloss'];

/** Produit sRGB par composante (multiplicateur de diffuse), O(1). */
export function multiplyHex(a: string, b: string): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const c = [0, 1, 2].map((i) => Math.round((p(a, i) * p(b, i)) / 255));
  return '#' + c.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}

function uni(id: string, name: string, color: string, surfaces: readonly PresentationSurface[] = CABINET): Aspect {
  return { id, label: `Aspect uni ${name}`, family: 'uni', surfaces, finishes: ALL_FINISHES, defaultFinish: 'matt', grain: false, color, tint: '#FFFFFF', metalness: 0, texture: null };
}

interface TexturedSpec {
  readonly id: string;
  readonly label: string;
  readonly family: AspectFamily;
  readonly surfaces: readonly PresentationSurface[];
  readonly finishes: readonly SurfaceFinish[];
  readonly grain?: boolean;
  readonly texture: AspectTexture;
  readonly tint?: string;
  /** Couleur imposée quand la diffuse n'est pas utilisée (relief seul). */
  readonly color?: string;
  readonly note?: Aspect['note'];
}
function textured(s: TexturedSpec): Aspect {
  const set = TEXTURE_SETS[s.texture.set];
  if (!set) throw new Error(`jeu de textures inconnu : ${s.texture.set}`);
  const tint = s.tint ?? '#FFFFFF';
  const color = s.texture.maps.includes('diff') ? multiplyHex(set.meanColor, tint) : (s.color ?? '#FFFFFF');
  const base: Aspect = { id: s.id, label: s.label, family: s.family, surfaces: s.surfaces, finishes: s.finishes, defaultFinish: s.finishes[0] as SurfaceFinish, grain: s.grain ?? false, color, tint, metalness: 0, texture: s.texture };
  return s.note ? { ...base, note: s.note } : base;
}
function metal(id: string, name: string, color: string, finish: SurfaceFinish, surfaces: readonly PresentationSurface[]): Aspect {
  return { id, label: `Aspect ${name}`, family: 'metal', surfaces, finishes: [finish], defaultFinish: finish, grain: false, color, tint: '#FFFFFF', metalness: 0.85, texture: null };
}

const WOOD_SURFACES: readonly PresentationSurface[] = ['fronts', 'carcass', 'plinth', 'worktop'];
const PAINTED_SPLASHBACK = { splashback: 'Peinture du mur : pas de crédence rapportée' } as const;

export const ASPECTS: readonly Aspect[] = [
  uni('uni-craie', 'craie', '#EFEBE3', [...CABINET, 'worktop']),
  uni('uni-sable', 'sable', '#D8C9B0'),
  uni('uni-sauge', 'sauge', '#A9B5A0'),
  uni('uni-argile', 'argile', '#B9826A'),
  uni('uni-encre', 'encre', '#2F3438', [...CABINET, 'worktop']),
  textured({ id: 'chene-clair', label: 'Aspect chêne clair', family: 'bois', surfaces: WOOD_SURFACES, finishes: ['matt', 'satin'], grain: true,
    texture: { set: 'oak_veneer_01', maps: ['diff', 'nor_gl', 'rough'], tileMm: 600, tileSource: 'convention' } }),
  textured({ id: 'chene-naturel', label: 'Aspect chêne naturel', family: 'bois', surfaces: WOOD_SURFACES, finishes: ['matt', 'satin'], grain: true,
    texture: { set: 'white_oak_veneer', maps: ['diff', 'nor_gl', 'rough'], tileMm: 500, tileSource: 'source' } }),
  textured({ id: 'noyer', label: 'Aspect noyer', family: 'bois', surfaces: WOOD_SURFACES, finishes: ['matt', 'satin'], grain: true, tint: '#9C8070',
    texture: { set: 'walnut_veneer', maps: ['diff', 'nor_gl', 'rough'], tileMm: 600, tileSource: 'convention' } }),
  textured({ id: 'marbre-blanc', label: 'Aspect marbre blanc', family: 'mineral', surfaces: ['worktop', 'splashback'], finishes: ['satin', 'gloss'],
    texture: { set: 'white_marble', maps: ['diff', 'rough'], tileMm: 1200, tileSource: 'convention' } }),
  textured({ id: 'beton', label: 'Aspect béton', family: 'mineral', surfaces: ['worktop', 'splashback', 'floor', 'walls'], finishes: ['matt', 'satin'], color: '#A9A69F',
    texture: { set: 'rough_concrete', maps: ['nor_gl', 'rough'], tileMm: 1500, tileSource: 'convention' } }),
  metal('inox-brosse', 'inox brossé', '#B9BCBD', 'satin', ['handles', 'plinth']),
  metal('noir-mat', 'noir mat', '#2A2C2E', 'matt', ['handles', 'plinth']),
  metal('laiton-brosse', 'laiton brossé', '#B08D57', 'satin', ['handles']),
  textured({ id: 'parquet-chene', label: 'Aspect parquet chêne', family: 'sol', surfaces: ['floor'], finishes: ['matt', 'satin'],
    texture: { set: 'herringbone_parquet', maps: ['diff', 'nor_gl', 'rough'], tileMm: 1200, tileSource: 'convention' } }),
  textured({ id: 'pierre-claire', label: 'Aspect pierre claire', family: 'sol', surfaces: ['floor'], finishes: ['matt'],
    texture: { set: 'floor_tiles_04', maps: ['diff', 'nor_gl', 'rough'], tileMm: 4000, tileSource: 'source' } }),
  textured({ id: 'terre-cuite', label: 'Aspect terre cuite', family: 'sol', surfaces: ['floor', 'splashback'], finishes: ['matt'],
    texture: { set: 'floor_tiles_08', maps: ['diff', 'nor_gl', 'rough'], tileMm: 1500, tileSource: 'source' } }),
  textured({ id: 'carreau-anthracite', label: 'Aspect carreau anthracite', family: 'sol', surfaces: ['floor', 'splashback'], finishes: ['matt', 'satin'],
    texture: { set: 'granite_tile', maps: ['diff', 'nor_gl', 'rough'], tileMm: 2000, tileSource: 'convention' } }),
  textured({ id: 'enduit-clair', label: 'Aspect enduit clair', family: 'mur', surfaces: ['walls'], finishes: ['matt'], color: '#E6DED2',
    texture: { set: 'beige_wall_001', maps: ['nor_gl', 'rough'], tileMm: 2000, tileSource: 'convention' } }),
  { ...uni('peinture-craie', 'craie', '#F2EFE9', ['walls', 'splashback']), label: 'Aspect peinture craie', family: 'mur', finishes: ['matt', 'satin'], note: PAINTED_SPLASHBACK },
  { ...uni('peinture-sauge', 'sauge', '#C9D0C0', ['walls', 'splashback']), label: 'Aspect peinture sauge', family: 'mur', finishes: ['matt', 'satin'], note: PAINTED_SPLASHBACK },
];

const BY_ID: ReadonlyMap<string, Aspect> = new Map(ASPECTS.map((a) => [a.id, a]));
export function aspectById(id: string): Aspect | undefined {
  return BY_ID.get(id);
}
export function aspectsFor(surface: PresentationSurface): readonly Aspect[] {
  return ASPECTS.filter((a) => a.surfaces.includes(surface));
}

/** Rugosité d'affichage par finition (H-47) : intention visuelle, jamais une mesure de brillance. */
export const FINISH_ROUGHNESS: Readonly<Record<SurfaceFinish, number>> = { matt: 0.85, satin: 0.5, gloss: 0.15 };
export const FINISH_LABELS: Readonly<Record<SurfaceFinish, string>> = { matt: 'mat', satin: 'satiné', gloss: 'brillant' };

/**
 * Facteur de rugosité du matériau : la carte de rugosité est normalisée par sa moyenne pour que la rugosité moyenne
 * rendue égale celle de la finition (three multiplie le facteur par la carte). Sans carte : la finition telle quelle.
 */
export function roughnessFactor(a: Aspect, finish: SurfaceFinish, withMap: boolean): number {
  const target = FINISH_ROUGHNESS[finish];
  if (!withMap || !a.texture || !a.texture.maps.includes('rough')) return target;
  const mean = TEXTURE_SETS[a.texture.set]?.roughMean;
  return mean && mean > 0 ? Math.round((target / mean) * 1000) / 1000 : target;
}
