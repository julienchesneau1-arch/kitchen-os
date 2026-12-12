/**
 * Points de départ (préréglages) : des affectations d'aspects prêtes à l'emploi, remplaçant celles de la variante
 * active (explicite, annulable). Ils ne touchent ni la lumière ni la géométrie.
 */
import type { AppearanceChoice, AssignmentScope, PresentationAssignment, PresentationSurface } from '@kitchenos/domain';

export interface Preset {
  readonly id: string;
  readonly label: string;
  readonly assign: readonly PresentationAssignment[];
}

const a = (surface: PresentationSurface, scope: AssignmentScope, choice: AppearanceChoice): PresentationAssignment => ({ surface, scope, choice });

export const PRESETS: readonly Preset[] = [
  { id: 'naturelle', label: 'Naturelle', assign: [
    a('fronts', 'all', { appearance: 'chene-clair', finish: 'matt', grain: 'vertical' }),
    a('worktop', 'all', { appearance: 'marbre-blanc', finish: 'satin' }),
    a('splashback', 'all', { appearance: 'peinture-craie', finish: 'matt' }),
    a('handles', 'all', { appearance: 'noir-mat', finish: 'matt' }),
    a('floor', 'all', { appearance: 'parquet-chene', finish: 'matt' }),
    a('walls', 'all', { appearance: 'enduit-clair', finish: 'matt' }),
  ] },
  { id: 'contemporaine', label: 'Contemporaine', assign: [
    a('fronts', 'all', { appearance: 'uni-encre', finish: 'matt' }),
    a('worktop', 'all', { appearance: 'beton', finish: 'matt' }),
    a('splashback', 'all', { appearance: 'beton', finish: 'matt' }),
    a('handles', 'all', { appearance: 'inox-brosse', finish: 'satin' }),
    a('floor', 'all', { appearance: 'pierre-claire', finish: 'matt' }),
    a('walls', 'all', { appearance: 'peinture-craie', finish: 'matt' }),
  ] },
  { id: 'bicolore', label: 'Bicolore', assign: [
    a('fronts', 'group:base', { appearance: 'uni-sauge', finish: 'satin' }),
    a('fronts', 'group:island', { appearance: 'uni-sauge', finish: 'satin' }),
    a('fronts', 'all', { appearance: 'uni-craie', finish: 'satin' }),
    a('worktop', 'all', { appearance: 'chene-naturel', finish: 'matt', grain: 'horizontal' }),
    a('splashback', 'all', { appearance: 'peinture-craie', finish: 'matt' }),
    a('handles', 'all', { appearance: 'laiton-brosse', finish: 'satin' }),
    a('floor', 'all', { appearance: 'parquet-chene', finish: 'matt' }),
    a('walls', 'all', { appearance: 'peinture-craie', finish: 'matt' }),
  ] },
  { id: 'ilot-contraste', label: 'Îlot contrasté', assign: [
    a('fronts', 'all', { appearance: 'uni-craie', finish: 'matt' }),
    a('fronts', 'group:island', { appearance: 'noyer', finish: 'matt', grain: 'vertical' }),
    a('worktop', 'all', { appearance: 'marbre-blanc', finish: 'satin' }),
    a('splashback', 'all', { appearance: 'marbre-blanc', finish: 'satin' }),
    a('handles', 'all', { appearance: 'noir-mat', finish: 'matt' }),
    a('floor', 'all', { appearance: 'pierre-claire', finish: 'matt' }),
    a('walls', 'all', { appearance: 'peinture-craie', finish: 'matt' }),
  ] },
  { id: 'mediterraneenne', label: 'Méditerranéenne', assign: [
    a('fronts', 'all', { appearance: 'uni-sable', finish: 'matt' }),
    a('worktop', 'all', { appearance: 'chene-clair', finish: 'satin', grain: 'horizontal' }),
    a('splashback', 'all', { appearance: 'terre-cuite', finish: 'matt' }),
    a('handles', 'all', { appearance: 'laiton-brosse', finish: 'satin' }),
    a('floor', 'all', { appearance: 'terre-cuite', finish: 'matt' }),
    a('walls', 'all', { appearance: 'enduit-clair', finish: 'matt' }),
  ] },
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
