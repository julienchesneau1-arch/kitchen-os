/**
 * Qualité adaptative de la vue 3D, en calcul pur : paliers et règle de descente.
 *
 * - Palier 0 « Haute » : densité de pixels de l'écran, plafonnée à 2 ;
 * - Palier 1 « Standard » : densité 1 ;
 * - Palier 2 « Économe » : densité 0,75.
 * Ombres portées et normales de texture : palier 0 seulement (P3b2b, `TEXTURE_LEVELS`).
 *
 * Descente d'un palier si le 95e centile des intervalles d'image dépasse 33 ms sur une fenêtre de 60 images
 * consécutives (au moins 4 images lentes sur 60 : un à-coup isolé ne suffit pas), mesurée uniquement pendant une interaction ou une transition (boucle continue). Jamais de remontée
 * automatique pendant la session : la qualité ne varie pas en cours de geste. Les pauses de plus de 500 ms (onglet
 * masqué, ramasse-miettes) ne sont pas des images et sont écartées.
 */
export type QualityTier = 0 | 1 | 2;

export const TIERS: Readonly<Record<QualityTier, { readonly label: string; readonly pixelRatioCap: number | null; readonly pixelRatio: number | null }>> = {
  0: { label: 'Haute', pixelRatioCap: 2, pixelRatio: null },
  1: { label: 'Standard', pixelRatioCap: null, pixelRatio: 1 },
  2: { label: 'Économe', pixelRatioCap: null, pixelRatio: 0.75 },
};

export const FRAME_WINDOW = 60;
export const FRAME_BUDGET_MS = 33;
const PAUSE_MS = 500;
/**
 * Intervalles écartés après un changement de palier et pendant le chargement des textures (P3b2b) : compilation des
 * matières et envoi des textures au GPU sont des coûts ponctuels qui ne décrivent pas la fluidité de la scène. Sans cette
 * pause, la reconstruction au palier 1 faisait descendre à tort au palier 2 (mesure `diag-avant`, PERF_P3).
 */
export const SETTLE_FRAMES = 30;

export function pixelRatioFor(tier: QualityTier, devicePixelRatio: number): number {
  const t = TIERS[tier];
  return t.pixelRatio ?? Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, t.pixelRatioCap ?? 1);
}

export function p95(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
}

/** Fenêtre glissante d'intervalles d'image ; `push` renvoie le palier à appliquer (inchangé ou un cran plus bas). */
export class FrameMonitor {
  private xs: number[] = [];
  private skip = 0;
  constructor(public tier: QualityTier = 0) {}
  /** Écarte au moins les `n` prochains intervalles et repart d'une fenêtre vide (transition en cours). */
  settle(n: number = SETTLE_FRAMES): void {
    this.skip = Math.max(this.skip, n);
    this.xs = [];
  }
  push(intervalMs: number): QualityTier {
    if (!(intervalMs > 0) || intervalMs > PAUSE_MS) return this.tier;
    if (this.skip > 0) { this.skip--; return this.tier; }
    this.xs.push(intervalMs);
    if (this.xs.length > FRAME_WINDOW) this.xs.shift();
    if (this.xs.length === FRAME_WINDOW && this.tier < 2 && (p95(this.xs) ?? 0) > FRAME_BUDGET_MS) {
      this.tier = (this.tier + 1) as QualityTier;
      // Nouvelle mesure complète au nouveau palier avant toute autre décision.
      this.xs = [];
    }
    return this.tier;
  }
}

/** Palier imposé par l'URL (`?tier3d=0|1|2`, recette et mesures) ; null sinon. */
export function forcedTier(search: string): QualityTier | null {
  const v = new URLSearchParams(search).get('tier3d');
  return v === '0' || v === '1' || v === '2' ? (Number(v) as QualityTier) : null;
}

/** Capacités lues une fois au démarrage (aucune empreinte envoyée : lecture locale seulement). */
export interface DeviceCaps {
  readonly maxTextureSize: number;
  readonly hardwareConcurrency: number | null;
  /** Go, API non standard (Chromium) ; null si absente. */
  readonly deviceMemory: number | null;
  /** Pointeur grossier (tactile) comme pointeur principal. */
  readonly coarsePointer: boolean;
}

/**
 * Palier de départ (hypothèse d'affichage H-49, à revoir sur appareils physiques — PRD-G2-04 BLOCKED) :
 * palier 1 si l'appareil annonce une faible capacité (textures < 4096 px, ≤ 2 cœurs, ≤ 2 Go, ou tactile avec ≤ 4 Go) ;
 * sinon palier 0. La descente p95 reste active ; un palier imposé par l'URL l'emporte toujours.
 */
export function initialTier(c: DeviceCaps): QualityTier {
  const low = c.maxTextureSize < 4096 || (c.hardwareConcurrency !== null && c.hardwareConcurrency <= 2) || (c.deviceMemory !== null && c.deviceMemory <= 2)
    || (c.coarsePointer && c.deviceMemory !== null && c.deviceMemory <= 4);
  return low ? 1 : 0;
}

/**
 * Textures par palier (D-R11-57, JPEG) : 0 = 1024 diffuse + normale + rugosité ; 1 = 512 diffuse + rugosité ;
 * 2 = couleurs moyennes, aucune texture. Ombres portées : palier 0 seulement.
 */
export const TEXTURE_LEVELS: Readonly<Record<QualityTier, { readonly size: 1024 | 512 | null; readonly normals: boolean; readonly shadows: boolean }>> = {
  0: { size: 1024, normals: true, shadows: true },
  1: { size: 512, normals: false, shadows: false },
  2: { size: null, normals: false, shadows: false },
};
