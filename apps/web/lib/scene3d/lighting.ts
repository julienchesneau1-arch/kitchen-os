/**
 * Ambiances lumineuses prédéfinies (P3b2b, PRD-G5-10) : descripteurs PURS, repère pièce (mm, z haut), sans three.
 * Jour, fin de journée, soir : intentions d'éclairage pour se projeter, jamais une étude d'éclairement.
 *
 * Soleil : entre par la première fenêtre connue (normale du mur vers l'intérieur) ; sans fenêtre, azimut par défaut
 * (hypothèse d'affichage H-48). Soir : au plus 2 points chauds au plafond, seulement si la hauteur sous plafond est connue.
 */
import type { LightMood } from '@kitchenos/domain';
import type { Scene } from '@kitchenos/layout';
import { LIGHT_LABELS } from '@kitchenos/materials';

export interface PointLightSpec {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly color: number;
  readonly intensity: number;
  readonly distanceMm: number;
}
export interface MoodLighting {
  readonly mood: LightMood;
  readonly label: string;
  readonly background: number;
  /** Éclairage d'ambiance image (RoomEnvironment) : intensité. */
  readonly environment: number;
  readonly hemisphere: { readonly sky: number; readonly ground: number; readonly intensity: number };
  readonly sun: { readonly color: number; readonly intensity: number; readonly direction: { readonly x: number; readonly y: number; readonly z: number }; readonly from: 'window' | 'default' } | null;
  readonly points: readonly PointLightSpec[];
  readonly exposure: number;
  /** Ombres portées (palier 0 seulement). */
  readonly shadows: boolean;
}

/** Libellés partagés avec le dossier (une seule table, `@kitchenos/materials`). */
export const MOOD_LABELS: Readonly<Record<LightMood, string>> = LIGHT_LABELS;

/** H-48 : sans fenêtre connue, lumière venant du quadrant (−x, −y) de la pièce. */
export const DEFAULT_SUN_AZIMUTH = { x: -0.6, y: -0.8 } as const;

const unit = (x: number, y: number, z: number) => {
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
};

/** Direction horizontale d'où vient la lumière : extérieur de la première fenêtre (vers l'extérieur de la pièce). */
export function sunAzimuth(scene: Scene): { x: number; y: number; from: 'window' | 'default' } {
  const win = scene.openings.find((o) => o.type === 'window' || o.type === 'french_window');
  const wall = win ? scene.walls.find((w) => w.id === win.wallId) : undefined;
  if (!win || !wall || scene.walls.length < 3) return { ...DEFAULT_SUN_AZIMUTH, from: 'default' };
  // Centre de la pièce (moyenne des sommets) : la normale sortante du mur s'en éloigne.
  const c = scene.walls.reduce((s, w) => ({ x: s.x + w.a.x / scene.walls.length, y: s.y + w.a.y / scene.walls.length }), { x: 0, y: 0 });
  const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y;
  const l = Math.hypot(dx, dy) || 1;
  let nx = dy / l, ny = -dx / l;
  const mx = (win.a.x + win.b.x) / 2, my = (win.a.y + win.b.y) / 2;
  if ((mx - c.x) * nx + (my - c.y) * ny < 0) { nx = -nx; ny = -ny; }
  return { x: nx, y: ny, from: 'window' };
}

/** Hauteur sous plafond connue (la plus grande hauteur de mur renseignée), sinon null : aucun plafonnier supposé. */
export function knownCeiling(scene: Scene): number | null {
  const hs = scene.walls.map((w) => w.heightMm).filter((h): h is number => h !== null && h > 0);
  return hs.length ? Math.max(...hs) : null;
}

export function moodLighting(scene: Scene, mood: LightMood): MoodLighting {
  const az = sunAzimuth(scene);
  if (mood === 'day') {
    return { mood, label: MOOD_LABELS.day, background: 0xf6f1e8, environment: 0.9, hemisphere: { sky: 0xffffff, ground: 0xded3c2, intensity: 0.6 },
      sun: { color: 0xfff6ea, intensity: 2.2, direction: unit(az.x, az.y, 1.4), from: az.from }, points: [], exposure: 1, shadows: true };
  }
  if (mood === 'golden') {
    return { mood, label: MOOD_LABELS.golden, background: 0xefe2cf, environment: 0.6, hemisphere: { sky: 0xffe7c4, ground: 0xb67555, intensity: 0.45 },
      sun: { color: 0xffb46b, intensity: 2.6, direction: unit(az.x, az.y, 0.35), from: az.from }, points: [], exposure: 1, shadows: true };
  }
  const ceiling = knownCeiling(scene);
  const pts: PointLightSpec[] = [];
  if (ceiling !== null && scene.walls.length >= 3) {
    const xs = scene.walls.map((w) => w.a.x), ys = scene.walls.map((w) => w.a.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const long = x1 - x0 >= y1 - y0;
    for (const k of [1 / 3, 2 / 3]) {
      pts.push({ position: long ? { x: x0 + (x1 - x0) * k, y: (y0 + y1) / 2, z: ceiling - 150 } : { x: (x0 + x1) / 2, y: y0 + (y1 - y0) * k, z: ceiling - 150 },
        color: 0xffc98a, intensity: 6, distanceMm: Math.max(4000, Math.hypot(x1 - x0, y1 - y0)) });
    }
  }
  return { mood, label: MOOD_LABELS.evening, background: 0x2f3438, environment: 0.25, hemisphere: { sky: 0xffd9a8, ground: 0x25352d, intensity: pts.length ? 0.35 : 0.8 },
    sun: null, points: pts, exposure: 1.1, shadows: false };
}
