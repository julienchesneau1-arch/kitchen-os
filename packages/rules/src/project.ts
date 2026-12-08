/**
 * Évaluation d'un projet complet : pièce (L1) + implantation (L3). Toujours sans verdict global (PRD S07).
 */
import type { ProjectContent } from '@kitchenos/domain';
import type { Catalog } from '@kitchenos/catalog';
import { GENERIC_CATALOG } from '@kitchenos/catalog';
import type { RoomAnalysis, RuleParams } from './analyze';
import { DEFAULT_PARAMS } from './analyze';
import { evaluateLayout, LAYOUT_RULESET } from './layout-rules';
import type { RuleResult } from './rules';
import { evaluateRoom, RULESET } from './rules';

export const PROJECT_RULESET = Object.freeze({ id: 'kitchenos', version: '0.2.0-L3' });

export interface ProjectEvaluation {
  readonly rulesetId: string;
  readonly rulesetVersion: string;
  readonly rulesets: readonly { readonly id: string; readonly version: string }[];
  readonly catalog: { readonly id: string; readonly version: string };
  readonly params: RuleParams;
  readonly analysis: RoomAnalysis;
  readonly results: readonly RuleResult[];
}

export function evaluateProject(
  content: Pick<ProjectContent, 'room' | 'layout'>,
  params: RuleParams = DEFAULT_PARAMS,
  catalog: Catalog = GENERIC_CATALOG,
): ProjectEvaluation {
  const room = evaluateRoom(content.room, params);
  return {
    rulesetId: PROJECT_RULESET.id,
    rulesetVersion: PROJECT_RULESET.version,
    rulesets: [{ id: RULESET.id, version: RULESET.version }, { id: LAYOUT_RULESET.id, version: LAYOUT_RULESET.version }],
    catalog: { id: catalog.catalogId, version: catalog.version },
    params,
    analysis: room.analysis,
    results: [...room.results, ...evaluateLayout(content, room.analysis, params, catalog)],
  };
}
