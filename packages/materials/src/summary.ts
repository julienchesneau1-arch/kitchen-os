/**
 * Résumé lisible d'une présentation pour le dossier (PDF « Intentions de matières (indicatives) ») et l'interface :
 * mêmes libellés et même résolution que la 3D. Pur, O(affectations × log affectations) pour le tri.
 * Un choix illisible est cité comme ignoré, jamais corrigé en silence.
 */
import type { LightMood, Presentation, PresentationAssignment, PresentationSurface } from '@kitchenos/domain';
import { PRESENTATION_GROUPS, PRESENTATION_SURFACES } from '@kitchenos/domain';
import { aspectById } from './aspects';
import { describeAppearance, GROUP_LABELS, indexScheme, SURFACE_LABELS } from './resolve';
import { appearanceKey, defaultGrain } from './resolve';

export const LIGHT_LABELS: Readonly<Record<LightMood, string>> = { day: 'Jour', golden: 'Fin de journée', evening: 'Soir' };
export const INDICATIVE_NOTE = 'Couleurs et aspects indicatifs : intentions esthétiques, ni matière réelle, ni produit, ni épaisseur ; la finition réelle se choisit avec votre concepteur. Aucun effet sur les cotes, la nomenclature ni les contrôles.';

const REASON_FR = { unknown_appearance: 'aspect inconnu', surface_not_allowed: 'aspect non prévu pour cette surface', finish_not_allowed: 'finition non prévue' } as const;

function scopeRank(scope: string): number {
  if (scope === 'all') return 0;
  const g = PRESENTATION_GROUPS.indexOf(scope.slice(6) as (typeof PRESENTATION_GROUPS)[number]);
  return scope.startsWith('group:') && g >= 0 ? 1 + g : 10;
}
function scopeFr(scope: string): string {
  if (scope === 'all') return 'toute la cuisine';
  if (scope.startsWith('group:')) return `groupe ${GROUP_LABELS[scope.slice(6) as keyof typeof GROUP_LABELS] ?? scope.slice(6)}`;
  return `meuble ${scope.slice(7)}`;
}

export interface SchemeSummary {
  readonly name: string;
  readonly active: boolean;
  readonly lines: readonly string[];
}

export function presentationSummary(p: Presentation): { readonly light: string; readonly schemes: readonly SchemeSummary[] } {
  const order = (a: PresentationAssignment) => PRESENTATION_SURFACES.indexOf(a.surface as PresentationSurface) * 100 + scopeRank(a.scope);
  const schemes = p.schemes.map((s, i) => {
    const ix = indexScheme(s);
    const ignored = new Map(ix.notes.map((n) => [`${n.surface}|${n.scope}`, n.reason] as const));
    const sorted = [...s.assign].sort((a, b) => order(a) - order(b) || a.scope.localeCompare(b.scope));
    const lines = sorted.map((x) => {
      const where = `${SURFACE_LABELS[x.surface]} — ${scopeFr(x.scope)}`;
      const why = ignored.get(`${x.surface}|${x.scope}`);
      if (why) return `${where} : choix ignoré (${REASON_FR[why]}), rendu neutre.`;
      const aspect = aspectById(x.choice.appearance)!;
      const finish = x.choice.finish ?? aspect.defaultFinish;
      const grain = x.choice.grain ?? defaultGrain(x.surface);
      const note = aspect.note?.[x.surface];
      return `${where} : ${describeAppearance({ aspect, finish, grain, from: 'all', key: appearanceKey(aspect, finish, grain) }, x.surface)}${note ? ` (${note.charAt(0).toLowerCase()}${note.slice(1)})` : ''}.`;
    });
    return { name: s.name, active: i === p.active, lines: lines.length ? lines : ['Aucun aspect choisi : rendu neutre.'] };
  });
  return { light: LIGHT_LABELS[p.light], schemes };
}
