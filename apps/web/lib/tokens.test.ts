/**
 * [L6-UX-06] Contraste des jetons « Maison vivante » (WCAG 2.1 AA) : chaque couple texte/fond réellement utilisé
 * dans l'interface atteint 4,5:1 (texte courant) ou 3:1 (texte ≥ 24 px, icônes, bordures d'état, focus).
 * Source unique : apps/web/lib/tokens.json (aucune couleur recopiée ici).
 */
import { describe, expect, it } from 'vitest';
import tokens from './tokens.json';

type Color = keyof typeof tokens.color;

/** Luminance relative WCAG 2.1 d'une couleur #RRGGBB. */
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const c = (k: Color): string => tokens.color[k];

/** Couples texte courant (≥ 4,5:1). */
const TEXT: ReadonlyArray<readonly [Color, Color]> = [
  ['ink', 'paper'], ['ink', 'surface'], ['ink', 'sand-soft'], ['ink', 'sand'], ['ink', 'sage-soft'],
  ['muted', 'paper'], ['muted', 'surface'], ['muted', 'sand-soft'],
  ['clay-text', 'paper'], ['clay-text', 'surface'],
  ['danger', 'surface'], ['danger', 'danger-soft'],
  ['warning', 'surface'], ['warning', 'warning-soft'],
  ['focus', 'surface'], ['focus', 'focus-soft'],
  ['surface', 'ink'], // bouton primaire forêt
];

/** Couples non textuels ou grand texte (≥ 3:1) : bordures d'état, contour de focus, icônes. */
const NON_TEXT: ReadonlyArray<readonly [Color, Color]> = [
  ['line', 'surface'], ['line', 'paper'], ['focus', 'paper'], ['danger', 'danger-soft'], ['clay', 'paper'],
];

describe('contraste des jetons « Maison vivante »', () => {
  it('[L6-UX-06] formule WCAG de référence : noir/blanc = 21:1', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
  it.each(TEXT)('[L6-UX-06][PRD-UX-02][V11-UX06] texte %s sur %s ≥ 4,5:1', (fg, bg) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT)('[L6-UX-06][PRD-UX-02][V11-UX06] élément %s sur %s ≥ 3:1', (fg, bg) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(3);
  });
  it("[L6-UX-06] argile #B67555 brute n'est jamais un texte courant : elle échoue 4,5:1 sur lin (d'où clay-text)", () => {
    expect(contrast(c('clay'), c('paper'))).toBeLessThan(4.5);
    expect(contrast(c('clay-text'), c('paper'))).toBeGreaterThanOrEqual(4.5);
  });
});
